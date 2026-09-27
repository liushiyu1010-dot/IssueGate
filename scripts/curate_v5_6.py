"""V5.6.1 expanded real-GitHub candidate discovery + screening.

Searches public GitHub for candidate issues, fetches cutoff/commit-aware evidence,
and runs the deterministic stratum screen (D first). Read-only. Logs every candidate.

Usage:
  python scripts/curate_v5_6.py --stratum D --repos pandas-dev/pandas,scikit-learn/scikit-learn,pydantic/pydantic --max 15
"""

from __future__ import annotations

import argparse
import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path

import httpx

from issuegate.evidence_snapshot import fetch_case_evidence
from issuegate.github import GitHubClient, parse_issue_url
from issuegate.secrets import github_token

OUT = Path("artifacts/v5-6-benchmark-v2")
CUTOFF = "2026-02-01T00:00:00Z"

STRATUM_QUERIES = {
    "D": 'is:issue is:open label:bug "AttributeError" OR "TypeError" OR "KeyError"',
    "F": 'is:issue label:bug "reproducer" OR "traceback" OR "expected"',
    "H": 'is:issue "documentation" "actually" OR "but" OR "inconsistent"',
}


def search_issues(token: str, repos: list[str], query: str, limit: int) -> list[dict]:
    """Search public GitHub issues across repos (read-only)."""
    headers = {"Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}"}
    found: list[dict] = []
    for repo in repos:
        q = f"repo:{repo} {query}"
        url = "https://api.github.com/search/issues"
        try:
            r = httpx.get(url, params={"q": q, "per_page": min(limit, 50)}, headers=headers, timeout=20)
            if r.status_code != 200:
                continue
            for item in r.json().get("items", []):
                if "pull_request" in item:
                    continue
                created = item.get("created_at", "")
                try:
                    dt = datetime.fromisoformat(created.replace("Z", "+00:00"))
                except (ValueError, AttributeError):
                    dt = None
                if dt and dt > datetime.fromisoformat(CUTOFF.replace("Z", "+00:00")):
                    continue
                found.append({
                    "repository": repo,
                    "issue_number": item["number"],
                    "title": item.get("title", ""),
                    "body": (item.get("body") or "")[:2000],
                    "url": item.get("html_url", ""),
                    "created_at": created,
                })
        except httpx.HTTPError:
            continue
    # dedupe by repo#number
    seen = set()
    uniq = []
    for item in found:
        key = (item["repository"], item["issue_number"])
        if key in seen:
            continue
        seen.add(key)
        uniq.append(item)
    return uniq[:limit]


async def screen_candidate(client: GitHubClient, cand: dict, stratum: str) -> dict:
    owner, repo = cand["repository"].split("/")
    case = {
        "case_id": f"exp-{stratum.lower()}-{repo}-{cand['issue_number']}",
        "issue": {
            "owner": owner, "repo": repo, "number": cand["issue_number"],
            "title": cand["title"], "body": cand["body"], "url": cand["url"],
            "created_at": cand["created_at"],
        },
        "cutoff": CUTOFF,
        "historical_issues": [],
    }
    try:
        fetched = await fetch_case_evidence(client, case)
    except Exception as exc:
        return {**cand, "candidate_id": case["case_id"], "candidate_stratum": stratum,
                "source_pool": "expanded_real_github", "screening_result": "FAIL",
                "failure_reason": f"evidence fetch failed: {type(exc).__name__}", "selected": False,
                "code_paths": [], "code_symbols": [], "comments_excerpts": [],
                "first_pass_evidence_types": [], "new_evidence_ids": []}
    code = fetched["evidence"]["code_snapshots"]
    comments = fetched["evidence"]["comments"]
    rec = {
        "candidate_id": case["case_id"], "repository": cand["repository"], "issue_number": cand["issue_number"],
        "cutoff": CUTOFF, "source_pool": "expanded_real_github", "candidate_stratum": stratum,
        "title": cand["title"], "evidence_count": sum(len(v) for v in fetched["evidence"].values()),
        "docs_count": len(fetched["evidence"]["documents"]), "code_count": len(code),
        "comments_count": len(comments), "historical_issue_count": len(fetched["evidence"]["historical_issues"]),
        "code_paths": [c.get("path") for c in code], "code_symbols": [c.get("symbol") for c in code],
        "comments_excerpts": [c.get("excerpt", "")[:120] for c in comments],
        "screening_result": None, "failure_reason": None, "selected": False,
    }
    return rec


def judge(rec: dict, stratum: str) -> None:
    if stratum == "D":
        # rough first-pass filter without full BGE-M3: relevant code path in evidence means first-pass likely sufficient
        if rec.get("code_paths"):
            rec.update(screening_result="QUESTIONABLE", failure_reason="has code evidence; needs full retrieval sim to confirm D")
        else:
            rec.update(screening_result="FAIL", failure_reason="no code evidence; not a retrieval-relevant bug")
    elif stratum == "F":
        nonnone = [s for s in rec.get("code_symbols", []) if s]
        if rec.get("code_paths") and nonnone:
            rec.update(screening_result="QUESTIONABLE", failure_reason="code+symbol present; needs readiness guardrail check")
        else:
            rec.update(screening_result="FAIL", failure_reason="no verified code symbol; not clearly F")
    elif stratum == "H":
        markers = [c for c in rec.get("comments_excerpts", []) if any(k in c.lower() for k in ("duplicate of", "inconsistent", "contradict", "conflict", "differs", "but"))]
        if markers:
            rec.update(screening_result="QUESTIONABLE", failure_reason="possible conflict markers; needs evidence-level inspection")
        else:
            rec.update(screening_result="FAIL", failure_reason="no conflict signal")


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--stratum", required=True)
    parser.add_argument("--repos", default="pandas-dev/pandas,scikit-learn/scikit-learn,pydantic/pydantic,huggingface/transformers")
    parser.add_argument("--max", type=int, default=15)
    args = parser.parse_args()

    token = github_token()
    if not token:
        raise SystemExit("CREDENTIAL REQUIRED")

    repos = args.repos.split(",")
    cands = search_issues(token, repos, STRATUM_QUERIES[args.stratum], args.max)
    print(f"found {len(cands)} candidates for {args.stratum}")

    async with GitHubClient(token=token, raw_concurrency=5) as client:
        for cand in cands:
            rec = await screen_candidate(client, cand, args.stratum)
            judge(rec, args.stratum)
            with (OUT / "candidate_screening.jsonl").open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            print(f"{rec['candidate_id']}: {rec['screening_result']} ({rec['failure_reason'] or ''})")


if __name__ == "__main__":
    asyncio.run(main())
