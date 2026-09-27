"""Phase 1: Freeze the 22-case Human Verified Gold + build v3 evidence snapshot."""

from __future__ import annotations

import hashlib
import json
import shutil
from collections import Counter
from pathlib import Path

OUT = Path("artifacts/v5-6-benchmark-v3")
V2_SNAP = Path("artifacts/v5-6-benchmark-v2/main/evidence-snapshot")

# 22 final cases: case_id -> (route, next_action, tags, verified_duplicate_signal)
FINAL = {
    "exp-f-pandas-50296": ("ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"], None),
    "exp-f-pandas-40800": ("ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"], None),
    "exp-f-pandas-30126": ("ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"], None),
    "exp-f-pandas-57906": ("ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"], None),
    "exp-f-scikit-learn-31884": ("ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"], None),
    "v56-e-66545": ("needs_info", "request_more_info", ["overdevelopment_risk"], None),
    "v56-e-64738": ("needs_info", "request_more_info", ["overdevelopment_risk"], None),
    "v56-e-32076": ("needs_info", "request_more_info", ["overdevelopment_risk"], None),
    "v56-e-65361": ("needs_info", "request_more_info", ["overdevelopment_risk"], None),
    "v56-e-66038": ("needs_info", "request_more_info", ["overdevelopment_risk"], None),
    "exp-h-pandas-52579": ("needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"], None),
    "exp-h-pandas-31002": ("needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"], None),
    "exp-h-pandas-59371": ("needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"], None),
    "exp-h-scikit-learn-22519": ("needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"], None),
    "exp-h-scikit-learn-28175": ("needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"], None),
    "v56-g-34191": ("needs_info", "request_more_info", ["related_candidate_hard_negative"], False),
    "v56-g-46218": ("needs_info", "request_more_info", ["related_candidate_hard_negative"], False),
    "v56-a-10920": ("docs_help", "answer_from_docs", ["fast_exit"], None),
    "v56-a-62213": ("needs_info", "request_more_info", ["fast_exit", "genuine_reporter_gap"], None),
    "v56-a-61687": ("needs_info", "request_more_info", ["fast_exit", "genuine_reporter_gap"], None),
    "v56-b-11461": ("docs_help", "answer_from_docs", ["docs_sufficient"], None),
    "v56-b-pydantic-7507": ("docs_help", "answer_from_docs", ["docs_sufficient"], None),
}

CL = [json.loads(l) for l in Path("artifacts/v5-6-benchmark-v2/main/case_list.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
repo_num = {c["case_id"]: (c["repository"], c["issue_number"]) for c in CL}
dec = [json.loads(l) for l in Path("artifacts/v5-6-benchmark-v2/human_gold_review_decisions.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
dec_latest = {}
for r in dec:
    dec_latest[r["case_id"]] = r


def main() -> None:
    gold = []
    for cid, (route, nexta, tags, vds) in FINAL.items():
        repo, num = repo_num.get(cid, ("?", "?"))
        r = dec_latest.get(cid, {})
        gold.append({
            "case_id": cid, "repository": repo, "issue_number": num,
            "human_decision": r.get("human_decision"), "human_correction": r.get("human_correction", ""),
            "expected_primary_route": route, "expected_next_action": nexta,
            "capability_tags": tags,
            "evidence_sufficient_for_resolution": True,
            "evidence_sufficient_for_coding": route == "ready_for_coding",
            "expected_stop_or_continue": "stop",
            "ready_for_coding_eligible": route == "ready_for_coding",
            "related_candidate_expected": "related_candidate_hard_negative" in tags,
            "verified_duplicate_signal": vds,
        })
    (OUT / "human_verified_gold.jsonl").write_text("\n".join(json.dumps(g, ensure_ascii=False) for g in gold) + "\n", encoding="utf-8")

    # build v3 evidence snapshot (select 22 from v2)
    snap_dir = OUT / "evidence-snapshot"
    shutil.rmtree(snap_dir, ignore_errors=True)
    (snap_dir / "cases").mkdir(parents=True)
    whole = []
    from datetime import datetime
    leakage = 0
    ev_cases = []
    for g in gold:
        cid = g["case_id"]
        src = V2_SNAP / "cases" / f"{cid}.json"
        raw = src.read_text(encoding="utf-8")
        d = json.loads(raw)
        (snap_dir / "cases" / f"{cid}.json").write_text(raw, encoding="utf-8")
        whole.append(hashlib.sha256(raw.encode()).hexdigest())
        if d.get("commit_date"):
            cd = datetime.fromisoformat(d["commit_date"])
            cut = datetime.fromisoformat(d["cutoff"].replace("Z", "+00:00"))
            if cd > cut:
                leakage += 1
        ev_cases.append({"case_id": cid, "cutoff": d.get("cutoff"), "commit_ref": d.get("commit_ref"),
                         "evidence_count": sum(len(v) for v in d.get("evidence", {}).values())})
    v3_snap_hash = hashlib.sha256(json.dumps(sorted(whole), ensure_ascii=False).encode()).hexdigest()
    (snap_dir / "evidence_manifest.json").write_text(json.dumps(
        {"total": len(gold), "cases": ev_cases, "v3_evidence_snapshot_hash": v3_snap_hash,
         "future_leakage_violations": leakage}, ensure_ascii=False, indent=2), encoding="utf-8")

    # hashes
    gold_hash = hashlib.sha256((OUT / "human_verified_gold.jsonl").read_text(encoding="utf-8").encode()).hexdigest()
    am_path = Path("docs/development/2026-09-17-v5-6-3-final-benchmark-amendment.md")
    am_hash = hashlib.sha256(am_path.read_text(encoding="utf-8").encode()).hexdigest()

    print("gold cases:", len(gold), Counter(g["expected_primary_route"] for g in gold))
    print("tag dist:", Counter(t for g in gold for t in g["capability_tags"]))
    print("human_verified_gold_hash:", gold_hash)
    print("v3_evidence_snapshot_hash:", v3_snap_hash)
    print("future leakage:", leakage)
    print("amendment hash (pre-FINAL-update):", am_hash[:16])


if __name__ == "__main__":
    main()
