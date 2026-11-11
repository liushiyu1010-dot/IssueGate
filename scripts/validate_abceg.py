"""V5.6.2 A/B/C/E/G evidence-level validation (v1 candidates first).

Deterministic stratum-fit checks + body/evidence inspection. No Agent/DeepSeek.
"""

from __future__ import annotations

import asyncio
import json
import re
from pathlib import Path

from issuegate.evidence_snapshot import fetch_case_evidence
from issuegate.github import GitHubClient
from issuegate.secrets import github_token

GOLD = Path("artifacts/v5-6-benchmark/gold_proposal.jsonl")
SOURCE = Path("issuegate/resources/eval_real_world.jsonl")
OUT = Path("artifacts/v5-6-benchmark-v2")


def has_question(text: str) -> bool:
    return "?" in text or "how" in text.lower() or "is there" in text.lower() or "what" in text.lower()


def has_version(text: str) -> bool:
    return bool(re.search(r"\d+\.\d+", text))


def has_repro(text: str) -> bool:
    return "```" in text or "reproduc" in text.lower()


def validate(case: dict, ev: dict, stratum: str) -> tuple[str, str]:
    title = case["issue"]["title"]
    body = case["issue"].get("body", "")
    docs = ev["evidence"]["documents"]
    code = ev["evidence"]["code_snapshots"]
    comments = ev["evidence"]["comments"]
    hist = ev["evidence"]["historical_issues"]

    if stratum == "A":
        if has_question(title + body[:300]) and (docs or not code):
            return "VALID", "clear self-contained question; docs available or code not needed"
        return "QUESTIONABLE", "question marker unclear"
    if stratum == "B":
        if docs and has_question(title + body[:300]):
            return "VALID", "real docs evidence available for the question"
        return "QUESTIONABLE", "docs evidence unclear (may need re-check)"
    if stratum == "C":
        missing = []
        if not has_version(body):
            missing.append("version")
        if not has_repro(body):
            missing.append("reproduction")
        if len(body) < 400:
            missing.append("input/output")
        if missing:
            return "VALID", f"missing reporter info: {missing}"
        return "QUESTIONABLE", "body may already have enough info"
    if stratum == "E":
        if not has_repro(body) or not has_version(body) or not code:
            return "VALID", f"blocking missing evidence (repro={has_repro(body)}, version={has_version(body)}, code={bool(code)})"
        return "QUESTIONABLE", "may actually be ready (has repro+version+code)"
    if stratum == "G":
        if hist and not any("duplicate of" in (c.get("excerpt", "") or "").lower() for c in comments):
            return "VALID", "related candidate present, no verified duplicate relation"
        return "QUESTIONABLE", "related candidate unclear"
    return "QUESTIONABLE", "unknown"


async def main() -> None:
    gold = [json.loads(l) for l in GOLD.read_text(encoding="utf-8").splitlines() if l.strip()]
    srcmap = {c["case_id"]: c for c in [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]}
    token = github_token()
    recs = []
    async with GitHubClient(token=token, raw_concurrency=5) as client:
        for g in gold:
            if g["stratum"] not in "ABCEG":
                continue
            src = srcmap[g["source_case_id"]]
            case = {"case_id": g["case_id"], "issue": src["issue"], "cutoff": src["cutoff"],
                    "historical_issues": src.get("historical_issues", [])}
            try:
                ev = await fetch_case_evidence(client, case)
                result, reason = validate(case, ev, g["stratum"])
            except Exception as exc:
                result, reason = "FAIL_FETCH", f"{type(exc).__name__}"
                ev = {"evidence": {"documents": [], "code_snapshots": [], "comments": [], "historical_issues": []}}
            rec = {
                "candidate_id": g["case_id"], "source_case_id": g["source_case_id"],
                "repository": g["repository"], "issue_number": g["issue_number"], "stratum": g["stratum"],
                "docs_count": len(ev["evidence"]["documents"]), "code_count": len(ev["evidence"]["code_snapshots"]),
                "comments_count": len(ev["evidence"]["comments"]), "hist_count": len(ev["evidence"]["historical_issues"]),
                "screening_result": result, "reason": reason, "selected": result == "VALID",
            }
            recs.append(rec)
            print(f"{g['case_id']} ({g['stratum']}): {result} — {reason}")

    with (OUT / "abceg_validation.jsonl").open("w", encoding="utf-8") as f:
        for r in recs:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    from collections import Counter
    print("---")
    print("total:", len(recs), Counter(r["screening_result"] for r in recs))


if __name__ == "__main__":
    asyncio.run(main())
