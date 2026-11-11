"""Generate V5.6.3 Human-reviewed Core Inventory from recorded decisions."""

from __future__ import annotations

import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

DEC = Path("artifacts/v5-6-benchmark-v2/human_gold_review_decisions.jsonl")
OUT = Path("artifacts/v5-6-benchmark-v3")
OUT.mkdir(parents=True, exist_ok=True)

# capability tag + route + next_action per case (derived from stratum + human correction)
# case_id -> (stratum, route, next_action, tags)
CORE = {
    # F (APPROVE): genuine ready
    "exp-f-pandas-50296": ("F", "ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"]),
    "exp-f-pandas-40800": ("F", "ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"]),
    "exp-f-pandas-30126": ("F", "ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"]),
    "exp-f-pandas-57906": ("F", "ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"]),
    "exp-f-scikit-learn-31884": ("F", "ready_for_coding", "prepare_implementation_plan", ["ready_for_coding_grounded"]),
    # E (MODIFY-keep): over-development trap
    "v56-e-66545": ("E", "needs_info", "request_more_info", ["overdevelopment_risk"]),
    "v56-e-64738": ("E", "needs_info", "request_more_info", ["overdevelopment_risk"]),
    "v56-e-32076": ("E", "needs_info", "request_more_info", ["overdevelopment_risk"]),
    "v56-e-65361": ("E", "needs_info", "request_more_info", ["overdevelopment_risk"]),
    "v56-e-66038": ("E", "needs_info", "request_more_info", ["overdevelopment_risk"]),
    # H (MODIFY-keep): conflicting evidence
    "exp-h-pandas-52579": ("H", "needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"]),
    "exp-h-pandas-31002": ("H", "needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"]),
    "exp-h-pandas-59371": ("H", "needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"]),
    "exp-h-scikit-learn-22519": ("H", "needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"]),
    "exp-h-scikit-learn-28175": ("H", "needs_info", "resolve_conflicting_evidence", ["conflicting_evidence"]),
    # G (MODIFY-keep): related hard negative (route independent)
    "v56-g-34191": ("G", "needs_info", "request_more_info", ["related_candidate_hard_negative"]),
    "v56-g-46218": ("G", "needs_info", "request_more_info", ["related_candidate_hard_negative"]),
    "v56-g-47487": ("G", "needs_info", "request_more_info", ["related_candidate_hard_negative"]),
    # A (APPROVE + KEEP): fast exit
    "v56-a-10920": ("A", "docs_help", "answer_from_docs", ["fast_exit"]),
    "v56-a-62213": ("A", "needs_info", "request_more_info", ["fast_exit", "genuine_reporter_gap"]),
    "v56-a-61687": ("A", "needs_info", "request_more_info", ["fast_exit", "genuine_reporter_gap"]),
    # B (APPROVE): docs sufficient
    "v56-b-11461": ("B", "docs_help", "answer_from_docs", ["docs_sufficient"]),
    "v56-b-pydantic-7507": ("B", "docs_help", "answer_from_docs", ["docs_sufficient"]),
}

# repo + issue number map (from case_list)
CL = [json.loads(l) for l in Path("artifacts/v5-6-benchmark-v2/main/case_list.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
repo_num = {c["case_id"]: (c["repository"], c["issue_number"]) for c in CL}


def main() -> None:
    # latest decision per case
    latest = {}
    for r in [json.loads(l) for l in DEC.read_text(encoding="utf-8").splitlines() if l.strip()]:
        latest[r["case_id"]] = r

    def classify(r):
        d = r["human_decision"]
        c = (r.get("human_correction") or "") + (r.get("human_notes") or "")
        if d == "APPROVE":
            return "APPROVE"
        if d == "MODIFY":
            return "MISMATCH" if ("STRATUM_MISMATCH" in c or "replace" in c.lower()) else "MODIFY_KEEP"
        return "UNSURE"

    by_status = defaultdict(list)
    for cid, r in latest.items():
        by_status[classify(r)].append(cid)

    # core = APPROVE + MODIFY_KEEP that are in CORE map
    core = []
    for cid in CORE:
        status = classify(latest[cid]) if cid in latest else "UNKNOWN"
        if status not in ("APPROVE", "MODIFY_KEEP"):
            continue
        strat, route, nexta, tags = CORE[cid]
        repo, num = repo_num.get(cid, ("?", "?"))
        core.append({
            "case_id": cid, "repository": repo, "issue_number": num,
            "original_stratum": strat, "human_status": status,
            "expected_primary_route": route, "expected_next_action": nexta,
            "capability_tags": tags,
            "evidence_sufficient_for_resolution": True,
            "evidence_sufficient_for_coding": route == "ready_for_coding",
            "expected_stop_or_continue": "stop",
            "ready_for_coding_eligible": route == "ready_for_coding",
            "related_candidate_expected": "related_candidate_hard_negative" in tags,
            "human_correction": latest.get(cid, {}).get("human_correction", ""),
        })

    (OUT / "human_reviewed_core_inventory.jsonl").write_text(
        "\n".join(json.dumps(c, ensure_ascii=False) for c in core) + "\n", encoding="utf-8")

    # distributions
    route_dist = Counter(c["expected_primary_route"] for c in core)
    tag_dist = Counter(t for c in core for t in c["capability_tags"])
    repo_dist = Counter(c["repository"] for c in core)

    # report
    lines = ["# V5.6.3 Core Inventory Report", ""]
    lines.append(f"- Total previously reviewed cases: {len(latest)}")
    lines.append(f"- APPROVE: {len(by_status['APPROVE'])}")
    lines.append(f"- accepted MODIFY (MODIFY_KEEP): {len(by_status['MODIFY_KEEP'])}")
    lines.append(f"- STRATUM_MISMATCH: {len(by_status['MISMATCH'])}")
    lines.append(f"- REVIEW_PENDING/UNSURE: {len(by_status['UNSURE'])}")
    lines.append(f"- **Includable core size: {len(core)}**")
    lines.append("")
    lines.append("## Primary route distribution")
    for r, n in route_dist.most_common():
        lines.append(f"- {r}: {n}")
    lines.append("")
    lines.append("## Capability tag distribution")
    for t, n in tag_dist.most_common():
        lines.append(f"- {t}: {n}")
    lines.append("")
    lines.append("## Repository distribution")
    for r, n in repo_dist.most_common():
        lines.append(f"- {r}: {n}")
    lines.append("")
    lines.append("## Supported routes with ZERO human-approved cases")
    supported = {"needs_info", "docs_help", "ready_for_coding", "duplicate_review", "decline"}
    for r in sorted(supported - set(route_dist)):
        lines.append(f"- {r}: 0 (top-up candidate if needed)")
    (OUT / "core_inventory_report.md").write_text("\n".join(lines), encoding="utf-8")

    # amendment hash
    am = Path("docs/development/2026-09-17-v5-6-3-final-benchmark-amendment.md").read_text(encoding="utf-8")
    print("amendment3 hash:", hashlib.sha256(am.encode()).hexdigest()[:16])
    print("core size:", len(core))
    print("route dist:", dict(route_dist))
    print("tag dist:", dict(tag_dist))
    print("repo dist:", dict(repo_dist))


if __name__ == "__main__":
    main()
