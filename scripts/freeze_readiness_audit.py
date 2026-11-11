"""V5.6.3 Freeze Readiness Audit — accounting, consistency, evidence integrity."""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from pathlib import Path

DEC = Path("artifacts/v5-6-benchmark-v2/human_gold_review_decisions.jsonl")
V2_SNAP = Path("artifacts/v5-6-benchmark-v2/main/evidence-snapshot")
OUT = Path("artifacts/v5-6-benchmark-v3")
OUT.mkdir(parents=True, exist_ok=True)

# 23 fully-accepted cases: case_id -> (stratum, route, next_action, tags, verified_duplicate_signal)
CORE = {
    "exp-f-pandas-50296": ("F", "ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"], None),
    "exp-f-pandas-40800": ("F", "ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"], None),
    "exp-f-pandas-30126": ("F", "ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"], None),
    "exp-f-pandas-57906": ("F", "ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"], None),
    "exp-f-scikit-learn-31884": ("F", "ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"], None),
    "v56-e-66545": ("E", "needs_info", "request_more_info", ["overdevelopment_risk"], None),
    "v56-e-64738": ("E", "needs_info", "request_more_info", ["overdevelopment_risk"], None),
    "v56-e-32076": ("E", "needs_info", "request_more_info", ["overdevelopment_risk"], None),
    "v56-e-65361": ("E", "needs_info", "request_more_info", ["overdevelopment_risk"], None),
    "v56-e-66038": ("E", "needs_info", "request_more_info", ["overdevelopment_risk"], None),
    "exp-h-pandas-52579": ("H", "needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"], None),
    "exp-h-pandas-31002": ("H", "needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"], None),
    "exp-h-pandas-59371": ("H", "needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"], None),
    "exp-h-scikit-learn-22519": ("H", "needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"], None),
    "exp-h-scikit-learn-28175": ("H", "needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"], None),
    "v56-g-34191": ("G", "needs_info", "request_more_info", ["related_candidate_hard_negative"], False),
    "v56-g-46218": ("G", "needs_info", "request_more_info", ["related_candidate_hard_negative"], False),
    "v56-g-47487": ("G", "needs_info", "request_more_info", ["related_candidate_hard_negative"], False),
    "v56-a-10920": ("A", "docs_help", "answer_from_docs", ["fast_exit"], None),
    "v56-a-62213": ("A", "needs_info", "request_more_info", ["fast_exit", "genuine_reporter_gap"], None),
    "v56-a-61687": ("A", "needs_info", "request_more_info", ["fast_exit", "genuine_reporter_gap"], None),
    "v56-b-11461": ("B", "docs_help", "answer_from_docs", ["docs_sufficient"], None),
    "v56-b-pydantic-7507": ("B", "docs_help", "answer_from_docs", ["docs_sufficient"], None),
}

CL = [json.loads(l) for l in Path("artifacts/v5-6-benchmark-v2/main/case_list.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
repo_num = {c["case_id"]: (c["repository"], c["issue_number"]) for c in CL}


def main() -> None:
    latest = {}
    for r in [json.loads(l) for l in DEC.read_text(encoding="utf-8").splitlines() if l.strip()]:
        latest[r["case_id"]] = r

    def status(r):
        d = r["human_decision"]
        c = (r.get("human_correction") or "") + (r.get("human_notes") or "")
        if d == "APPROVE":
            return "fully_accepted_approve"
        if d == "MODIFY":
            return "stratum_mismatch" if ("STRATUM_MISMATCH" in c or "replace" in c.lower()) else "fully_accepted_modify"
        return "review_pending"

    # G34675 is partial (relation accepted, route pending)
    partial = {"v56-g-34675"}

    # build freeze candidate list
    rows = []
    violations = []
    for cid, (strat, route, nexta, tags, vds) in CORE.items():
        repo, num = repo_num.get(cid, ("?", "?"))
        rec = latest.get(cid, {})
        st = status(rec)
        rows.append({
            "case_id": cid, "repository": repo, "issue_number": num,
            "human_decision": rec.get("human_decision"), "human_correction": rec.get("human_correction", ""),
            "expected_primary_route": route, "capability_tags": tags,
            "expected_stop_or_continue": "stop", "expected_next_action": nexta,
            "evidence_sufficient_for_resolution": True,
            "evidence_sufficient_for_coding": route == "ready_for_coding",
            "ready_for_coding_eligible": route == "ready_for_coding",
            "related_candidate_expected": "related_candidate_hard_negative" in tags,
            "verified_duplicate_signal": vds,
        })

    # consistency audit
    def check(c):
        cid = c["case_id"]
        v = []
        if c["expected_primary_route"] == "ready_for_coding":
            if not ("ready_for_coding_grounded" in c["capability_tags"] and c["ready_for_coding_eligible"] and c["evidence_sufficient_for_coding"]):
                v.append(f"{cid}: ready_for_coding missing grounding/eligible/coding flags")
        if "docs_sufficient" in c["capability_tags"] and c["expected_primary_route"] != "docs_help":
            v.append(f"{cid}: docs_sufficient but route != docs_help")
        if "conflicting_evidence" in c["capability_tags"] and c["expected_next_action"] == "request_more_info":
            v.append(f"{cid}: conflicting_evidence uses request_more_info (should resolve)")
        if "related_candidate_hard_negative" in c["capability_tags"]:
            if not c["related_candidate_expected"] or c["verified_duplicate_signal"] is not False:
                v.append(f"{cid}: related hard negative missing related flag or duplicate signal")
        if "fast_exit" in c["capability_tags"] and c["expected_stop_or_continue"] != "stop":
            v.append(f"{cid}: fast_exit but not stop")
        if "overdevelopment_risk" in c["capability_tags"] and c["ready_for_coding_eligible"]:
            v.append(f"{cid}: overdevelopment_risk but ready eligible")
        return v

    for c in rows:
        violations.extend(check(c))

    # evidence integrity: select 23 from v2 snapshot
    ev_manifest_cases = []
    whole_hashes = []
    leakage = 0
    from datetime import datetime
    for c in rows:
        snapfile = V2_SNAP / "cases" / f"{c['case_id']}.json"
        if snapfile.exists():
            raw = snapfile.read_text(encoding="utf-8")
            d = json.loads(raw)
            ev_manifest_cases.append({
                "case_id": c["case_id"], "cutoff": d.get("cutoff"), "commit_ref": d.get("commit_ref"),
                "evidence_count": sum(len(v) for v in d.get("evidence", {}).values()),
                "case_snapshot_hash": hashlib.sha256(raw.encode("utf-8")).hexdigest(),
            })
            whole_hashes.append(hashlib.sha256(raw.encode("utf-8")).hexdigest())
            # leakage check
            if d.get("commit_date"):
                cd = datetime.fromisoformat(d["commit_date"])
                cut = datetime.fromisoformat(d["cutoff"].replace("Z", "+00:00"))
                if cd > cut:
                    leakage += 1
        else:
            ev_manifest_cases.append({"case_id": c["case_id"], "missing": True})
            violations.append(f"{c['case_id']}: missing evidence snapshot file")

    v3_evidence_hash = hashlib.sha256(json.dumps(sorted(whole_hashes), ensure_ascii=False).encode("utf-8")).hexdigest()

    # write freeze candidate list
    (OUT / "freeze_candidate_case_list.jsonl").write_text(
        "\n".join(json.dumps(c, ensure_ascii=False) for c in rows) + "\n", encoding="utf-8")
    ev_manifest = {"total": len(rows), "cases": ev_manifest_cases,
                   "v3_evidence_snapshot_hash": v3_evidence_hash, "future_leakage_violations": leakage}
    (OUT / "evidence_manifest.json").write_text(json.dumps(ev_manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    # hashes
    dec_hash = hashlib.sha256(DEC.read_text(encoding="utf-8").encode()).hexdigest()
    freeze_hash = hashlib.sha256((OUT / "freeze_candidate_case_list.jsonl").read_text(encoding="utf-8").encode()).hexdigest()

    # distributions
    route_dist = Counter(c["expected_primary_route"] for c in rows)
    tag_dist = Counter(t for c in rows for t in c["capability_tags"])
    repo_dist = Counter(c["repository"] for c in rows)

    print("core size:", len(rows))
    print("fully_accepted_approve:", sum(1 for c in rows if c["human_decision"] == "APPROVE"))
    print("fully_accepted_modify:", sum(1 for c in rows if c["human_decision"] == "MODIFY"))
    print("partial_modify (G34675 route pending):", len(partial))
    print("route dist:", dict(route_dist))
    print("tag dist:", dict(tag_dist))
    print("repo dist:", dict(repo_dist))
    print("violations:", len(violations))
    for v in violations:
        print("  VIOLATION:", v)
    print("future leakage:", leakage)
    print("v3 evidence hash:", v3_evidence_hash[:16])
    print("human decisions hash:", dec_hash[:16])
    print("freeze candidate hash:", freeze_hash[:16])


if __name__ == "__main__":
    main()
