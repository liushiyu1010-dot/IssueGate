"""Build the V5.6 benchmark Evidence Snapshot from the frozen 40-case list.

Maps gold_proposal.jsonl (v56-* ids) back to the frozen source issues and fetches
cutoff/commit-aware evidence via GitHubClient (read-only). Supports a targeted
smoke (--cases) and the full 40 (--all).

Usage:
  python scripts/build_v5_6_evidence.py --cases v56-d-61068,v56-f-33887,v56-h-48424 --output artifacts/v5-6-benchmark/evidence-snapshot-smoke
  python scripts/build_v5_6_evidence.py --all --output artifacts/v5-6-benchmark/evidence-snapshot
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from issuegate.evidence_snapshot import build_snapshot
from issuegate.secrets import github_token

GOLD = Path("artifacts/v5-6-benchmark/gold_proposal.jsonl")
SOURCE = Path("issuegate/resources/eval_real_world.jsonl")


def load_cases() -> list[dict]:
    gold = [json.loads(l) for l in GOLD.read_text(encoding="utf-8").splitlines() if l.strip()]
    srcmap = {c["case_id"]: c for c in [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]}
    cases = []
    for g in gold:
        src = srcmap[g["source_case_id"]]
        cases.append({
            "case_id": g["case_id"],
            "issue": src["issue"],
            "cutoff": src["cutoff"],
            "historical_issues": src.get("historical_issues", []),
        })
    return cases


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--cases", default=None, help="comma-separated case_ids (smoke)")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    token = github_token()
    if not token:
        print("CREDENTIAL REQUIRED: GITHUB_TOKEN")
        raise SystemExit(2)

    cases = load_cases()
    if args.cases:
        wanted = set(args.cases.split(","))
        cases = [c for c in cases if c["case_id"] in wanted]
    elif not args.all:
        raise SystemExit("pass --cases or --all")

    manifest = build_snapshot(cases, args.output, token)
    print("whole_snapshot_sha256:", manifest["whole_snapshot_sha256"])
    for entry in manifest["cases"]:
        print(entry["case_id"], entry["evidence_count"], "commit", entry["commit_ref"][:8] if entry["commit_ref"] else None)


if __name__ == "__main__":
    main()
