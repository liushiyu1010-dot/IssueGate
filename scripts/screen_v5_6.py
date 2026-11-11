"""Deterministic V5.6.1 stratum screening (no Agent/DeepSeek in selection).

For each D/F/H candidate: fetch evidence (cutoff/commit-aware), build the frozen
BGE-M3 hybrid index, and judge stratum fit from evidence + deterministic retrieval
simulation only. Logs every candidate to candidate_screening.jsonl.

Usage: python scripts/screen_v5_6.py --stratum D [--limit 5]
"""

from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path

from issuegate.clues import extract_clues
from issuegate.domain import Issue
from issuegate.evaluation import FixtureContext
from issuegate.embedding import BgeM3EmbeddingProvider
from issuegate.evidence_snapshot import fetch_case_evidence
from issuegate.github import GitHubClient
from issuegate.secrets import github_token
from issuegate.agentic import query_rewrite

GOLD = Path("artifacts/v5-6-benchmark/gold_proposal.jsonl")
SOURCE = Path("issuegate/resources/eval_real_world.jsonl")
OUT = Path("artifacts/v5-6-benchmark-v2")
OUT.mkdir(parents=True, exist_ok=True)


def load_candidates(stratum: str, limit: int | None) -> list[dict]:
    gold = [json.loads(l) for l in GOLD.read_text(encoding="utf-8").splitlines() if l.strip()]
    srcmap = {c["case_id"]: c for c in [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]}
    out = []
    for g in gold:
        if g["stratum"] != stratum:
            continue
        src = srcmap[g["source_case_id"]]
        out.append({**g, "source": src})
    if limit:
        out = out[:limit]
    return out


async def screen_one(client: GitHubClient, embedder, cand: dict) -> dict:
    g = cand
    src = cand["source"]
    case_dict = {
        "case_id": g["case_id"],
        "issue": src["issue"],
        "cutoff": src["cutoff"],
        "historical_issues": src.get("historical_issues", []),
    }
    # fetch evidence (cutoff/commit-aware)
    fetched = await fetch_case_evidence(client, case_dict)
    merged = json.loads(json.dumps(case_dict))
    for key in ("historical_issues", "comments", "documents", "code_snapshots"):
        merged.setdefault(key, []).extend(fetched["evidence"].get(key, []))

    counts = {k: len(v) for k, v in fetched["evidence"].items()}
    ctx = FixtureContext(merged, embedder=embedder)
    try:
        await ctx.index()
        issue = Issue.model_validate(src["issue"])
        title = issue.title
        first = await ctx.hybrid(title, k=5)
        first_ids = [e.id for e in first]
        clues = extract_clues(issue.title, issue.body, None)
        rew = query_rewrite(title, clues, src["case_type"], [])
        second = await ctx.hybrid(rew, k=5)
        second_ids = [e.id for e in second]
        new_ids = [i for i in second_ids if i not in first_ids]
        first_kinds = sorted({e.kind for e in first})
        return {
            "candidate_id": g["case_id"], "repository": g["repository"], "issue_number": g["issue_number"],
            "cutoff": g["cutoff"], "source_pool": "phase10-real-world", "candidate_stratum": g["stratum"],
            "evidence_count": sum(counts.values()), "docs_count": counts["documents"], "code_count": counts["code_snapshots"],
            "comments_count": counts["comments"], "historical_issue_count": len(fetched["evidence"]["historical_issues"]),
            "first_pass_query": title, "first_pass_evidence_ids": first_ids, "first_pass_evidence_types": first_kinds,
            "second_pass_query": rew, "second_pass_evidence_ids": second_ids, "new_evidence_ids": new_ids,
            "code_paths": [e.get("path") for e in fetched["evidence"]["code_snapshots"][:5]],
            "code_symbols": [e.get("symbol") for e in fetched["evidence"]["code_snapshots"][:5]],
            "comments_excerpts": [e.get("excerpt", "")[:120] for e in fetched["evidence"]["comments"][:5]],
            "screening_result": None, "failure_reason": None, "selected": False,
        }
    finally:
        ctx.close()


def judge(rec: dict, stratum: str) -> None:
    if stratum == "D":
        # first pass insufficient (no relevant hit) + second pass adds new evidence
        first_relevant = any(k in {"code", "issue", "document"} for k in rec["first_pass_evidence_types"])
        if first_relevant:
            rec.update(screening_result="FAIL", failure_reason="first_pass already sufficient (not D)")
        elif not rec["new_evidence_ids"]:
            rec.update(screening_result="FAIL", failure_reason="second pass adds no new evidence (likely C)")
        else:
            rec.update(screening_result="QUESTIONABLE", failure_reason="needs human check of second-pass relevance")
    elif stratum == "F":
        if not rec["code_paths"]:
            rec.update(screening_result="FAIL", failure_reason="no code evidence (not F; likely E)")
        elif all(s is None for s in rec["code_symbols"]):
            rec.update(screening_result="QUESTIONABLE", failure_reason="code present but no verified symbol (lean E)")
        else:
            rec.update(screening_result="PASS", failure_reason=None)
    elif stratum == "H":
        # conflict requires 2+ material conflicting items; heuristic: dup/needs-discussion comments are not conflict
        conflict_markers = sum(1 for c in rec["comments_excerpts"] if any(k in c.lower() for k in ("duplicate of", "conflict", "inconsistent", "contradict")))
        if conflict_markers < 1 and len(rec["comments_excerpts"]) <= 4:
            rec.update(screening_result="FAIL", failure_reason="no substantive conflict; single related candidate (likely G)")
        else:
            rec.update(screening_result="QUESTIONABLE", failure_reason="possible conflict; needs human inspection")


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--stratum", required=True)
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()

    token = github_token()
    if not token:
        raise SystemExit("CREDENTIAL REQUIRED: GITHUB_TOKEN")

    cands = load_candidates(args.stratum, args.limit)
    embedder = BgeM3EmbeddingProvider()
    recs = []
    async with GitHubClient(token=token, raw_concurrency=5) as client:
        for c in cands:
            rec = await screen_one(client, embedder, c)
            judge(rec, args.stratum)
            recs.append(rec)
            print(f"{rec['candidate_id']}: {rec['screening_result']} ({rec['failure_reason'] or ''}) code={rec['code_count']} new={len(rec['new_evidence_ids'])}")

    log_path = OUT / "candidate_screening.jsonl"
    with log_path.open("a", encoding="utf-8") as f:
        for r in recs:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"wrote {len(recs)} records to {log_path}")


if __name__ == "__main__":
    asyncio.run(main())
