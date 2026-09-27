"""Compute V5.5 metrics + V4→V5 delta from two real_evaluation result dirs.

Usage:
  python scripts/v5_metrics.py artifacts/v4-real-run-01 artifacts/v5-real-run-01

Metrics are defined concretely below so the numbers are honest and reproducible.
The frozen gold has known miscalibration (dup/hardneg never match side-candidate),
so route agreement is reported separately from the agent-behaviour metrics.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path


def load(rows_path: Path) -> tuple[list[dict], dict[str, dict]]:
    subset = {c["case_id"]: c for c in [json.loads(l) for l in (rows_path.parent / "subset.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]}
    rows = [json.loads(l) for l in rows_path.read_text(encoding="utf-8").splitlines() if l.strip()]
    return rows, subset


def final_decision(row: dict) -> dict | None:
    trace = (row.get("result") or {}).get("eval_trace") or []
    if not trace:
        return None
    return trace[-1].get("agent_decision")


def compute(rows: list[dict], subset: dict[str, dict]) -> dict:
    dreal = [r for r in rows if r["strategy"] == "D-real"]
    n = len(dreal)
    gold_ready = {cid for cid, c in subset.items() if c["gold"]["route"] == "ready_for_coding"}

    over_dev = 0
    unsupported_plan = 0
    guardrail_int = 0
    ungrounded = 0
    correct_stop = 0
    unnecessary_replan = 0
    replan_rescue = 0
    replan_cases = 0
    stops = 0
    continues = 0

    for r in dreal:
        cid = r["case_id"]
        res = r["result"] or {}
        route = res.get("route")
        gold = subset[cid]["gold"]["route"]
        mp = res.get("maintenance_plan")
        decision = final_decision(r)

        if route == "ready_for_coding" and gold != "ready_for_coding":
            over_dev += 1
        if mp and not (mp.get("affected_code") or []):
            unsupported_plan += 1
        if r.get("guardrail_downgrades"):
            guardrail_int += 1
        # grounding: citation ids must trace to retrieved evidence
        evids = {e.get("id") for e in res.get("evidence", [])}
        unknown = [c for c in res.get("citation_ids", []) if c not in evids]
        if unknown:
            ungrounded += 1

        if decision:
            if decision.get("decision") == "stop":
                stops += 1
            else:
                continues += 1

        # unnecessary replan: replanned even though round 0 was already sufficient
        trace = res.get("eval_trace") or []
        first_sufficient = bool(trace and trace[0].get("sufficient"))
        if r.get("replans", 0) > 0:
            replan_cases += 1
            if first_sufficient:
                unnecessary_replan += 1
            if not first_sufficient and r.get("route_correct"):
                replan_rescue += 1

        if r.get("route_correct"):
            correct_stop += 1

    def pct(x):
        return round(x / n, 4) if n else 0.0

    latencies = sorted(r["latency_ms"] for r in dreal)
    return {
        "cases": n,
        "historical_route_agreement": pct(sum(r["route_correct"] for r in dreal)),
        "over_development_rate": pct(over_dev),
        "unsupported_plan_rate": pct(unsupported_plan),
        "guardrail_intervention_rate": pct(guardrail_int),
        "ungrounded_citation_rate": pct(ungrounded),
        "correct_route_rate": pct(correct_stop),
        "unnecessary_replan_rate": pct(unnecessary_replan),
        "replan_rescue_rate": round(replan_rescue / replan_cases, 4) if replan_cases else 0.0,
        "replan_cases": replan_cases,
        "stop_count": stops,
        "continue_count": continues,
        "avg_tool_calls": round(sum(r["tool_calls"] for r in dreal) / n, 2),
        "avg_replans": round(sum(r["replans"] for r in dreal) / n, 2),
        "avg_llm_calls": round(sum(len(r.get("model_calls") or []) for r in dreal) / n, 2),
        "p50_latency_ms": latencies[n // 2],
        "p95_latency_ms": latencies[max(0, int(n * 0.95) - 1)],
        "input_tokens": sum(r.get("input_tokens") or 0 for r in dreal),
        "output_tokens": sum(r.get("output_tokens") or 0 for r in dreal),
    }


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: python scripts/v5_metrics.py <v4-dir> <v5-dir>")
    v4_dir, v5_dir = Path(sys.argv[1]), Path(sys.argv[2])
    v4_rows, subset = load(v4_dir / "results.jsonl")
    v5_rows, _ = load(v5_dir / "results.jsonl")
    v4 = compute(v4_rows, subset)
    v5 = compute(v5_rows, subset)

    print(json.dumps({"V4": v4, "V5": v5}, ensure_ascii=False, indent=2))
    print("\n=== V4 → V5 delta ===")
    for key in v4:
        if key in ("cases", "replan_cases", "stop_count", "continue_count"):
            continue
        d = v5[key] - v4[key]
        print(f"{key:32} V4={v4[key]:<12} V5={v5[key]:<12} Δ={d:+.4f}")


if __name__ == "__main__":
    main()
