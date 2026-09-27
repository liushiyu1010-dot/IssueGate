import json
from pathlib import Path

DECISIONS = [
    ("exp-f-pandas-50296", "APPROVE", "", ""),
    ("exp-f-pandas-40800", "APPROVE", "", ""),
    ("exp-f-pandas-30126", "APPROVE", "", ""),
    ("exp-f-pandas-57906", "APPROVE", "", ""),
    ("exp-f-scikit-learn-31884", "APPROVE", "", ""),
    ("v56-e-66545", "MODIFY",
     "blocker = underspecified limit_distance API semantics, distance definition, edge behavior, acceptance criteria, insufficient grounded implementation target",
     "keep needs_info/coding=false/ready_eligible=false"),
    ("v56-e-64738", "MODIFY",
     "blocker = underspecified coerce-errors API contract, exception semantics, return behavior, compatibility requirements",
     "keep needs_info/coding=false/ready_eligible=false"),
    ("v56-e-32076", "MODIFY",
     "blocker = unresolved groups semantics in TargetEncoder, interaction with splitting/cross-fitting, API compatibility, expected behavior",
     "keep needs_info/coding=false/ready_eligible=false"),
    ("v56-e-65361", "MODIFY",
     "blocker = underspecified SECURITY.md policy contents, contact channel, supported versions, disclosure requirements",
     "re-checked: body only links GitHub docs, does not specify policy/contact/versions/disclosure → keep needs_info"),
    ("v56-e-66038", "MODIFY",
     "blocker = unresolved public API design for NAType: namespace/name/stability/expected usage, acceptance criteria",
     "keep needs_info/coding=false/ready_eligible=false"),
]

out = Path("artifacts/v5-6-benchmark-v2/human_gold_review_decisions.jsonl")
with out.open("a", encoding="utf-8") as f:
    for cid, decision, correction, notes in DECISIONS:
        f.write(json.dumps({
            "case_id": cid, "human_decision": decision,
            "human_correction": correction, "human_notes": notes,
            "reviewed_at": "2026-09-17",
        }, ensure_ascii=False) + "\n")
print(f"recorded {len(DECISIONS)} decisions")
