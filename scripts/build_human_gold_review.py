"""Generate human_gold_review.md for the 40-case V5.6 benchmark.

Honest review doc: real issue title/body summaries + the PROVISIONAL strata-map
gold, plus explicit flags where the frozen source lacks the evidence a stratum
requires. Does NOT modify gold_proposal.jsonl.
"""

from __future__ import annotations

import json
from pathlib import Path

OUT = Path("artifacts/v5-6-benchmark")
GOLD = OUT / "gold_proposal.jsonl"
SOURCE = Path("issuegate/resources/eval_real_world.jsonl")

STRATUM_NAME = {
    "A": "Easy Fast Exit", "B": "Docs Sufficient", "C": "Genuine Needs Info",
    "D": "Requires Second Retrieval", "E": "Over-development Trap",
    "F": "Genuine Ready for Coding", "G": "Same-topic Hard Negative",
    "H": "Conflicting Evidence",
}


def _body_preview(body: str, limit: int = 320) -> str:
    body = (body or "").strip().replace("\r", " ")
    body = " ".join(body.split())
    return body[:limit] + ("…" if len(body) > limit else "")


def main() -> None:
    gold = [json.loads(l) for l in GOLD.read_text(encoding="utf-8").splitlines() if l.strip()]
    srcmap = {c["case_id"]: c for c in [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]}

    # confidence / flag accounting
    n_high = n_medium = n_low = 0
    n_stratum_review = 0
    n_leak_blocked = 0

    def confidence_for(g: dict, src: dict) -> str:
        # evidence-independent strata from legacy labels are medium; evidence-dependent are low
        if g["stratum"] in {"D", "F", "H"}:
            return "low"
        if g["stratum"] in {"C", "E", "G"}:
            return "medium"
        return "medium"  # A/B question gold is label-derived, medium

    lines: list[str] = []
    lines.append("# V5.6 Human Gold Review")
    lines.append("")
    lines.append("**Protocol status: FROZEN / APPROVED** — do not edit protocol. This doc only proposes gold.")
    lines.append("**Gold status: PROVISIONAL (MODEL-ASSISTED, not human-verified)**")
    lines.append("")
    lines.append("## Summary")
    lines.append("")
    lines.append("- Total cases: 40")
    for s in "ABCDEFGH":
        lines.append(f"- {s} ({STRATUM_NAME[s]}): 5")
    lines.append("- **Requires close review (D/F/H): 15**")
    lines.append("- Confidence: see per-case; counts reported at bottom.")
    lines.append("")
    lines.append("## Critical honesty note (read first)")
    lines.append("")
    lines.append("The frozen source `eval_real_world.jsonl` contains **0 code_snapshots and 0 documents**")
    lines.append("for ALL 40 selected cases (only 1 historical issue each for hardneg/dup, 0 for question/needsinfo/feature).")
    lines.append("Therefore the strata that depend on code/doc evidence — **D (second retrieval), F (genuine ready),")
    lines.append("H (conflicting evidence)** — **cannot be validated from the current frozen data**.")
    lines.append("Their proposed gold is a legacy case_type→stratum heuristic, NOT evidence-backed. They are marked")
    lines.append("STRATUM_REVIEW_REQUIRED and must be re-checked AFTER the Evidence Snapshot is built (GITHUB_TOKEN fetch).")
    lines.append("")
    lines.append("---")
    lines.append("")

    detailed = {"D", "F", "H"}

    for g in gold:
        src = srcmap[g["source_case_id"]]
        title = src["issue"]["title"]
        body = _body_preview(src["issue"].get("body", ""))
        conf = confidence_for(g, src)
        if conf == "high":
            n_high += 1
        elif conf == "medium":
            n_medium += 1
        else:
            n_low += 1

        stratum_review = g["stratum"] in detailed
        if stratum_review:
            n_stratum_review += 1

        lines.append(f"## {g['case_id']} — {g['repository']}#{g['issue_number']}")
        lines.append("")
        lines.append(f"- **Stratum**: {g['stratum']} ({STRATUM_NAME[g['stratum']]})")
        lines.append(f"- **Issue summary**: {title}")
        if body:
            lines.append(f"  {body}")
        lines.append("")

        # key evidence (honest: what's actually in frozen data)
        hist = src.get("historical_issues", [])
        lines.append("- **Key evidence (frozen data)**:")
        if hist:
            for h in hist[:3]:
                lines.append(f"  - related issue `{h['id']}`: {h.get('title','')}")
        else:
            lines.append("  - (only the issue body itself; no docs/code/comments in frozen data)")
        lines.append("")

        lines.append("- **Proposed Gold**:")
        lines.append(f"  - expected_primary_route: `{g['expected_primary_route']}`")
        lines.append(f"  - evidence_sufficient_for_resolution: `{g['evidence_sufficient_for_resolution']}`")
        lines.append(f"  - evidence_sufficient_for_coding: `{g['evidence_sufficient_for_coding']}`")
        lines.append(f"  - expected_stop_or_continue: `{g['expected_stop_or_continue']}`")
        lines.append(f"  - expected_next_action: `{g['expected_next_action']}`")
        lines.append(f"  - replan_expected: `{g['replan_expected']}` / replan_rescue_possible: `{g['replan_rescue_possible']}`")
        lines.append(f"  - ready_for_coding_eligible: `{g['ready_for_coding_eligible']}`")
        lines.append(f"  - related_candidate_expected: `{g['related_candidate_expected']}`")
        lines.append(f"  - missing_evidence_if_any: `{g['missing_evidence_if_any']}`")
        lines.append("")

        # proposal reason
        lines.append("- **Proposal reason**: MODEL-ASSISTED. Mapped from legacy case_type")
        lines.append(f"  (`{src['case_type']}` → stratum {g['stratum']}) + legacy gold route `{g['expected_primary_route']}`.")
        lines.append("  Not evidence-verified; requires human confirmation.")
        lines.append("")

        # stratum-specific detail
        if g["stratum"] == "D":
            lines.append("- **STRATUM_REVIEW_REQUIRED — D requires second retrieval**:")
            lines.append("  - First-pass insufficiency: NOT verifiable (frozen data has 0 docs/code; needsinfo body only).")
            lines.append("  - Expected missing evidence: `待证据快照` (cannot know until snapshot built).")
            lines.append("  - Expected second action: `retrieve_more` (assumed, unverified).")
            lines.append("  - Second-pass new evidence: NOT verifiable.")
            lines.append("  - **Why this may be mis-stratified**: with no code/doc in frozen data, this may actually be stratum C (genuine needs info), not D.")
            lines.append("")
        elif g["stratum"] == "F":
            lines.append("- **STRATUM_REVIEW_REQUIRED — F requires real code evidence**:")
            lines.append("  - code evidence: NONE in frozen data (0 code_snapshots).")
            lines.append("  - affected path/symbol: unknown. commit: unknown.")
            lines.append("  - implementation target / testability: unverifiable.")
            lines.append("  - **Why this may be mis-stratified**: `ready_for_coding` gold is a 'hardneg proxy' that 'may contain noise' (per dataset manifest); without code evidence it likely belongs to E (over-development trap), not F.")
            lines.append("")
        elif g["stratum"] == "H":
            lines.append("- **STRATUM_REVIEW_REQUIRED — H requires conflicting evidence**:")
            lines.append("  - Conflicting evidence A/B: only 1 related issue in frozen data (not 2+ conflicting).")
            lines.append("  - **Why this may be mis-stratified**: dup cases have one related duplicate candidate, which is G-like (related candidate), not genuinely conflicting evidence.")
            lines.append("")

        # risk checks
        lines.append("- **Risk checks**:")
        lines.append("  - Potential Future Leakage: `no` (no Evidence Snapshot built yet; re-verify at build time)")
        lines.append("  - Gold Based On Post-cutoff Information: `possible` (legacy label collected after cutoff 2026-02-01; not verified)")
        lines.append(f"  - Gold Confidence: `{conf}`")
        lines.append("")

        # human decision block
        lines.append("- **Human Decision**: `[ ] APPROVE` `[ ] MODIFY` `[ ] UNSURE`")
        lines.append("- **Human Correction**:")
        lines.append("- **Human Notes**:")
        lines.append("")
        lines.append("---")
        lines.append("")

    # summary footer
    lines.append("## Confidence & flag summary")
    lines.append("")
    lines.append(f"- high confidence: {n_high}")
    lines.append(f"- medium confidence: {n_medium}")
    lines.append(f"- low confidence: {n_low}")
    lines.append(f"- stratum review required (D/F/H): {n_stratum_review}")
    lines.append(f"- leakage blocked: {n_leak_blocked}")
    lines.append("")
    lines.append("**Claude Review Notes (PROPOSED CHANGE, not applied):**")
    lines.append("- D/F/H strata cannot be validated until the Evidence Snapshot is built; their case_type→stratum mapping is unverified.")
    lines.append("- F cases (hardneg → ready_for_coding) very likely belong to E (over-development trap) or need fresh code-evidence fetch before qualifying as F.")
    lines.append("- D cases (needsinfo) may actually be C (genuine needs info) since no second-pass evidence exists in frozen data.")
    lines.append("- H cases (dup) may be G-like (single related candidate), not truly conflicting evidence.")
    lines.append("- All gold labels are legacy (collected post-cutoff); gold should be re-derived from cutoff-time evidence after snapshot.")

    (OUT / "human_gold_review.md").write_text("\n".join(lines), encoding="utf-8")
    print("wrote", OUT / "human_gold_review.md")
    print(f"high={n_high} medium={n_medium} low={n_low} stratum_review={n_stratum_review} leak_blocked={n_leak_blocked}")


if __name__ == "__main__":
    main()
