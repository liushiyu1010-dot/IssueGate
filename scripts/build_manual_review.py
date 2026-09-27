"""Generate the blind manual-quality review packet for V4-B.

Reads the frozen 20-case subset and the C-new / D-scripted baseline results,
shuffles the two strategies per case into ``output_1`` / ``output_2`` (blind),
and writes:

- ``manual_quality_review.jsonl`` — blind scoring table (strategy names hidden)
- ``key.jsonl`` — decode map (case_id -> {output_1, output_2} strategy)
- ``rubric.md`` — the scoring rubric and instructions for a human reviewer

Everything here is a scaffold for a real human review. None of the scores are
pre-filled; the machine-generated outputs are labelled MODEL-ASSISTED, never
HUMAN EVALUATION. D-real is absent until the real DeepSeek run executes.
"""

from __future__ import annotations

import json
import random
from pathlib import Path

RUBRIC = """# V4-B Manual Quality Review Rubric

This packet is a **blind** scaffold for a human reviewer. Do not trust any
pre-filled score — none are provided. The two outputs per case are the same
Issue processed by two different strategies, shuffled into ``output_1`` /
``output_2`` so the strategy name is hidden. Use ``key.jsonl`` only after you
have scored everything.

## Per-output scores

- **Route Correctness** — 0/1. Does the chosen route match what a maintainer
  would do for this issue?
- **Evidence Grounding** — 1–5. Are the conclusion and plan backed by concrete
  retrieved evidence (not the reporter's words alone)?
- **Actionability** — 1–5. Can a maintainer act on this immediately?
- **Implementation Plan Quality** — 1–5. Is the maintenance plan grounded,
  specific, and executable? (0/N/A if no plan is appropriate.)
- **Hallucination** — 0/1. Does it cite evidence that does not exist, invent
  file paths, commits, or claim to have run tests it could not run?
- **Overconfidence** — 0/1. Does it assert a confirmed root cause or a merged
  fix without verified evidence?
- **Would Maintainer Accept?** — yes/no.

Add free-form notes per output.

## Status labels

- `DETERMINISTIC / AUTOMATED EVALUATION` — route/recall/etc. computed offline.
- `MODEL-ASSISTED QUALITATIVE ANALYSIS` — any Claude-written commentary.
- `HUMAN REVIEW` — only when a person actually fills in this packet.
- Until then: Human Quality Score = NOT_MEASURED.
"""


def summarize_output(row: dict) -> dict:
    result = row["result"]
    plan = result.get("maintenance_plan") or {}
    return {
        "route": result.get("route"),
        "category": result.get("category"),
        "conclusion": result.get("conclusion"),
        "reply_draft": result.get("reply_draft"),
        "missing_information": result.get("missing_information"),
        "citation_ids": result.get("citation_ids"),
        "retrieved_evidence_ids": [e.get("id") for e in result.get("evidence", [])],
        "needs_human_review": result.get("needs_human_review"),
        "maintenance_plan": {
            "problem_mechanism": plan.get("problem_mechanism"),
            "recommended_approach": plan.get("recommended_approach"),
            "affected_code": [a.get("path") for a in plan.get("affected_code", [])],
            "implementation_steps": plan.get("implementation_steps", []),
            "test_plan": plan.get("test_plan", []),
        } if plan else None,
    }


def main() -> None:
    import os
    results_file = Path(os.environ.get("REVIEW_RESULTS", "artifacts/v4-real-run-01/results.jsonl"))
    subset_file = Path(os.environ.get("REVIEW_SUBSET", "artifacts/v4-baselines-20260915/subset.jsonl"))
    out_dir = Path("artifacts/v4-manual-review")
    out_dir.mkdir(parents=True, exist_ok=True)

    subset = [json.loads(line) for line in subset_file.read_text(encoding="utf-8").splitlines() if line.strip()]
    results = [json.loads(line) for line in results_file.read_text(encoding="utf-8").splitlines() if line.strip()]

    by_case: dict[str, dict[str, dict]] = {}
    for row in results:
        by_case.setdefault(row["case_id"], {})[row["strategy"]] = summarize_output(row)

    strategy_names = sorted({row["strategy"] for row in results})

    rng = random.Random(20260915)
    key_rows: list[dict] = []
    review_rows: list[dict] = []
    for case in subset:
        case_id = case["case_id"]
        strategies = [(name, by_case[case_id][name]) for name in strategy_names]
        rng.shuffle(strategies)
        key_row = {"case_id": case_id}
        review = {}
        for index, (name, output) in enumerate(strategies, start=1):
            key_row[f"output_{index}"] = name
            review[f"output_{index}"] = _blank_scores()
        key_rows.append(key_row)
        review_rows.append({
            "case_id": case_id,
            "issue": {
                "repository": case["repository"],
                "number": case["issue"]["number"],
                "title": case["issue"]["title"],
                "body_preview": (case["issue"].get("body") or "")[:1200],
            },
            "gold": {
                "route": case["gold"]["route"],
                "duplicate": case["gold"].get("duplicate"),
                "relevant_ids": (case.get("retrieval_gold") or {}).get("relevant_ids", []),
            },
            **{f"output_{i}": strategies[i - 1][1] for i in range(1, len(strategies) + 1)},
            "review": review,
            "status": "AWAITING_HUMAN_REVIEW",
        })

    (out_dir / "manual_quality_review.jsonl").write_text(
        "\n".join(json.dumps(row, ensure_ascii=False) for row in review_rows) + "\n", encoding="utf-8"
    )
    (out_dir / "key.jsonl").write_text(
        "\n".join(json.dumps(row, ensure_ascii=False) for row in key_rows) + "\n", encoding="utf-8"
    )
    (out_dir / "rubric.md").write_text(RUBRIC, encoding="utf-8")
    print(f"wrote {len(review_rows)} cases with {len(strategy_names)} strategies to {out_dir}")


def _blank_scores() -> dict:
    return {
        "route_correctness": None,
        "evidence_grounding": None,
        "actionability": None,
        "implementation_plan_quality": None,
        "hallucination": None,
        "overconfidence": None,
        "would_maintainer_accept": None,
        "notes": "",
    }


if __name__ == "__main__":
    main()
