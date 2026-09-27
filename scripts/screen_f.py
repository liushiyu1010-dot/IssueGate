"""V5.6.2 F (Genuine Ready for Coding) expanded screening.

Deterministic readiness check: real code evidence + def/class in excerpt +
repro/expected-actual in body. No Agent/DeepSeek in selection.
"""

from __future__ import annotations

import asyncio
import json
import re
from datetime import datetime
from pathlib import Path

import httpx

from issuegate.evidence_snapshot import fetch_case_evidence
from issuegate.github import GitHubClient
from issuegate.secrets import github_token

OUT = Path("artifacts/v5-6-benchmark-v2")
CUTOFF = "2026-02-01T00:00:00Z"


def search(token: str, repos: list[str], limit: int) -> list[dict]:
    headers = {"Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}"}
    found, seen = [], set()
    for repo in repos:
        q = f'repo:{repo} is:issue label:bug ("reproducer" OR "traceback" OR "expected")'
        try:
            r = httpx.get("https://api.github.com/search/issues", params={"q": q, "per_page": min(limit, 50)}, headers=headers, timeout=20)
            if r.status_code != 200:
                continue
            for item in r.json().get("items", []):
                if "pull_request" in item:
                    continue
                key = (repo, item["number"])
                if key in seen:
                    continue
                seen.add(key)
                created = item.get("created_at", "")
                try:
                    dt = datetime.fromisoformat(created.replace("Z", "+00:00"))
                except (ValueError, AttributeError):
                    dt = None
                if dt and dt > datetime.fromisoformat(CUTOFF.replace("Z", "+00:00")):
                    continue
                found.append({"repository": repo, "issue_number": item["number"],
                              "title": item.get("title", ""), "body": (item.get("body") or "")[:3000],
                              "url": item.get("html_url", ""), "created_at": created})
        except httpx.HTTPError:
            continue
    return found[:limit]


def readiness_check(rec: dict) -> tuple[str, str | None]:
    code = rec.get("code_excerpts") or []
    # real code with a def/class symbol
    has_symbol = any(("def " in c or "class " in c) for c in code)
    body = rec.get("body", "")
    has_repro = bool(re.search(r"```", body)) or "reproduc" in body.lower()
    has_expected = "expected" in body.lower() or "actual" in body.lower() or "expect" in body.lower()
    if not rec.get("code_paths"):
        return "FAIL", "no code evidence (not F)"
    if not has_symbol:
        return "FAIL", "no def/class symbol in code excerpt (not clearly F)"
    if not has_repro:
        return "FAIL", "no reproduction in body"
    if not has_expected:
        return "QUESTIONABLE", "code+symbol+repro but expected/actual unclear"
    return "PASS", None


async def main() -> None:
    repos = ["pandas-dev/pandas", "scikit-learn/scikit-learn", "pydantic/pydantic", "huggingface/transformers"]
    token = github_token()
    cands = search(token, repos, 15)
    print(f"found {len(cands)} F candidates")
    async with GitHubClient(token=token, raw_concurrency=5) as client:
        for cand in cands:
            owner, repo = cand["repository"].split("/")
            case = {"case_id": f"exp-f-{repo}-{cand['issue_number']}", "cutoff": CUTOFF, "historical_issues": [],
                    "issue": {"owner": owner, "repo": repo, "number": cand["issue_number"], "title": cand["title"],
                              "body": cand["body"], "url": cand["url"], "created_at": cand["created_at"]}}
            try:
                ev = await fetch_case_evidence(client, case)
                code = ev["evidence"]["code_snapshots"]
                rec = {"candidate_id": case["case_id"], "repository": cand["repository"],
                       "issue_number": cand["issue_number"], "title": cand["title"], "body": cand["body"],
                       "cutoff": CUTOFF, "source_pool": "expanded_real_github", "candidate_stratum": "F",
                       "code_paths": [c.get("path") for c in code],
                       "code_excerpts": [c.get("excerpt", "") for c in code],
                       "code_evidence_ids": [c.get("id") for c in code],
                       "commit_sha": [c.get("commit_sha") for c in code],
                       "evidence_count": sum(len(v) for v in ev["evidence"].values()),
                       "comments_count": len(ev["evidence"]["comments"]),
                       "future_leakage": 0}
            except Exception as exc:
                rec = {"candidate_id": case["case_id"], "candidate_stratum": "F", "source_pool": "expanded_real_github",
                       "code_paths": [], "code_excerpts": [], "screening_result": "FAIL",
                       "failure_reason": f"fetch failed {type(exc).__name__}", "selected": False}
                rec.update(cand)
            result, reason = readiness_check(rec)
            rec["screening_result"] = result
            rec["failure_reason"] = reason
            rec["selected"] = result == "PASS"
            with (OUT / "f_screening.jsonl").open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            print(f"{rec['candidate_id']}: {result} ({reason or ''}) code={len(rec.get('code_paths',[]))}")


if __name__ == "__main__":
    asyncio.run(main())
