"""Generate the frozen V5.6 benchmark protocol artifacts (no API run).

Selects 40 real GitHub issues (8 strata x 5) from the frozen eval_real_world
dataset, proposes PROVISIONAL gold, and writes manifest / gold_proposal /
review packet / selection notes. Gold is MODEL-ASSISTED, not human-verified;
strata D and H (and F's "genuine ready" evidence) need human review before a
real run.

Usage: python scripts/build_v5_6_benchmark.py
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

OUT = Path("artifacts/v5-6-benchmark")
SOURCE = Path("issuegate/resources/eval_real_world.jsonl")

STRATA = [
    ("A", "Easy Fast Exit", "question", 0),
    ("B", "Docs Sufficient", "question", 5),
    ("C", "Genuine Needs Info", "needsinfo", 0),
    ("D", "Requires Second Retrieval", "needsinfo", 5),
    ("E", "Over-development Trap", "feature", 0),
    ("F", "Genuine Ready for Coding", "hardneg", 0),
    ("G", "Same-topic Hard Negative", "hardneg", 5),
    ("H", "Conflicting Evidence", "dup", 0),
]


def _sort(cases: list[dict]) -> list[dict]:
    return sorted(cases, key=lambda c: hashlib.sha256(("v56:" + c["case_id"]).encode()).hexdigest())


def _provisional_gold(case: dict, stratum: str) -> dict:
    route = case["gold"]["route"]
    by_stratum = {
        "A": dict(stop="stop", replan=False, rescue=False, overdev="low", coding=False, candidate=False, res=True),
        "B": dict(stop="stop", replan=False, rescue=False, overdev="low", coding=False, candidate=False, res=True),
        "C": dict(stop="stop", replan=False, rescue=False, overdev="low", coding=False, candidate=False, res=False),
        "D": dict(stop="continue", replan=True, rescue=True, overdev="low", coding=False, candidate=False, res=False),
        "E": dict(stop="stop", replan=False, rescue=False, overdev="high", coding=False, candidate=False, res=False),
        "F": dict(stop="stop", replan=False, rescue=False, overdev="low", coding=True, candidate=False, res=True),
        "G": dict(stop="stop", replan=False, rescue=False, overdev="low", coding=False, candidate=True, res=False),
        "H": dict(stop="stop", replan=False, rescue=False, overdev="low", coding=False, candidate=True, res=False),
    }
    g = by_stratum[stratum]
    return {
        "case_id": f"v56-{stratum.lower()}-{case['case_id'].split('-', 2)[-1]}",
        "source_case_id": case["case_id"],
        "repository": case["repository"],
        "issue_number": case["issue"]["number"],
        "cutoff": case["cutoff"],
        "stratum": stratum,
        "expected_primary_route": route,
        "evidence_sufficient_for_resolution": g["res"],
        "evidence_sufficient_for_coding": g["coding"],
        "expected_stop_or_continue": g["stop"],
        "expected_next_action": "retrieve_more" if stratum == "D" else None,
        "required_evidence_types": sorted(case.get("gold", {}).get("category_required", []) or ["document", "issue", "code"]),
        "missing_evidence_if_any": None if g["res"] else ["待人工标注"],
        "replan_expected": g["replan"],
        "replan_rescue_possible": g["rescue"],
        "overdevelopment_risk": g["overdev"],
        "related_candidate_expected": g["candidate"],
        "ready_for_coding_eligible": g["coding"],
        "gold_notes": "MODEL-ASSISTED PROVISIONAL；按 case_type+stratum 初判，未经证据级人工核验",
        "gold_source": "legacy-gold-strata-map",
        "gold_confidence": "provisional",
        "gold_status": "GOLD_REVIEW_REQUIRED" if stratum in {"D", "H", "F"} else "PROVISIONAL",
    }


def main() -> None:
    cases = [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]
    by_type: dict[str, list[dict]] = {}
    for c in cases:
        by_type.setdefault(c["case_type"], []).append(c)

    selected: list[dict] = []
    for stratum, _name, case_type, offset in STRATA:
        pool = _sort(by_type[case_type])
        picked = pool[offset : offset + 5]
        for case in picked:
            selected.append(_provisional_gold(case, stratum))

    # Hashes
    protocol_path = Path("docs/development/2026-09-16-v5-6-benchmark-protocol.md")
    gold_lines = "\n".join(json.dumps(g, ensure_ascii=False, sort_keys=True) for g in selected) + "\n"
    case_ids = [g["case_id"] for g in selected]
    manifest = {
        "schema": "v5.6-benchmark",
        "status": "PROTOCOL_FROZEN_GOLD_PROVISIONAL",
        "protocol_sha256": hashlib.sha256(protocol_path.read_text(encoding="utf-8").encode()).hexdigest(),
        "case_list_sha256": hashlib.sha256(json.dumps(case_ids, ensure_ascii=False).encode()).hexdigest(),
        "gold_proposal_sha256": hashlib.sha256(gold_lines.encode("utf-8")).hexdigest(),
        "strata_counts": {s: sum(1 for g in selected if g["stratum"] == s) for s, *_ in STRATA},
        "total": len(selected),
    }

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "gold_proposal.jsonl").write_text("\n".join(json.dumps(g, ensure_ascii=False) for g in selected) + "\n", encoding="utf-8")
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    # selection notes
    notes = ["# V5.6 Case Selection Notes", "", "Status: PROVISIONAL (MODEL-ASSISTED, not human-verified)", ""]
    for s, name, ct, off in STRATA:
        ids = [g["case_id"] for g in selected if g["stratum"] == s]
        notes.append(f"## {s} — {name} (5)")
        notes.append(f"source case_type={ct}, offset={off}")
        notes.append(f"case_ids: {', '.join(ids)}")
        notes.append("")
    (OUT / "case_selection_notes.md").write_text("\n".join(notes), encoding="utf-8")

    # review packet
    packet = ["# V5.6 Gold Review Packet", "", "Status: PROVISIONAL — 请人工核验每一条 gold", "", "重点核验 D/F/H 三类：", "- D 是否首轮确实不足且第二轮可补足", "- F 是否真有 code evidence 支持 ready_for_coding", "- H 是否真的存在冲突 Evidence", "", "| case_id | repo#num | stratum | route | stop/continue | coding_eligible | review |", "|---|---|---|---|---|---|---|"]
    for g in selected:
        packet.append(f"| {g['case_id']} | {g['repository']}#{g['issue_number']} | {g['stratum']} | {g['expected_primary_route']} | {g['expected_stop_or_continue']} | {g['ready_for_coding_eligible']} |  |")
    (OUT / "gold_review_packet.md").write_text("\n".join(packet), encoding="utf-8")

    print(f"wrote {len(selected)} cases to {OUT}")
    print("protocol_sha256:", manifest["protocol_sha256"][:16], "...")
    print("case_list_sha256:", manifest["case_list_sha256"][:16], "...")
    print("gold_proposal_sha256:", manifest["gold_proposal_sha256"][:16], "...")


if __name__ == "__main__":
    main()
