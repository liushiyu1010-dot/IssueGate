"""Phase 2: run the final D-real benchmark on the 22 Human-Verified cases.

Uses the frozen V3 evidence snapshot + the production V5 Agent (no live retrieval).
Records route, tool calls, replans, tokens, latency, guardrail, grounding.
"""

from __future__ import annotations

import asyncio
import json
import time
from pathlib import Path

from issuegate.agent import IssueGateAgent
from issuegate.deepseek import DeepSeekClient
from issuegate.embedding import BgeM3EmbeddingProvider
from issuegate.evaluation import FixtureContext, HybridEvaluationTools
from issuegate.evidence_snapshot import load_snapshot, merge_case
from issuegate.secrets import deepseek_api_key

OUT = Path("artifacts/v5-6-benchmark-v3")
GOLD = OUT / "human_verified_gold.jsonl"
SNAP = OUT / "evidence-snapshot"
SOURCE = Path("issuegate/resources/eval_real_world.jsonl")

CUTOFF = "2026-02-01T00:00:00Z"


def build_cases() -> list[dict]:
    gold = [json.loads(l) for l in GOLD.read_text(encoding="utf-8").splitlines() if l.strip()]
    frozen = {c["case_id"]: c for c in [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]}
    frozen_by_num = {(c["repository"], c["issue"]["number"]): c for c in frozen.values()}
    fh = {r["candidate_id"]: r for r in [json.loads(l) for l in Path("artifacts/v5-6-benchmark-v2/f_screening.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]}
    hh = {r["candidate_id"]: r for r in [json.loads(l) for l in Path("artifacts/v5-6-benchmark-v2/h_screening.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]}
    cases = []
    for g in gold:
        repo, num = g["repository"], g["issue_number"]
        fc = frozen_by_num.get((repo, num))
        if fc:
            issue = fc["issue"]
            hist = fc.get("historical_issues", [])
        else:
            rec = fh.get(g["case_id"]) or hh.get(g["case_id"]) or {}
            o, r = repo.split("/")
            issue = {"owner": o, "repo": r, "number": num, "title": rec.get("title", ""),
                     "body": rec.get("body", ""), "url": f"https://github.com/{repo}/issues/{num}"}
            hist = []
        cases.append({
            "case_id": g["case_id"], "issue": issue, "cutoff": CUTOFF,
            "historical_issues": hist, "gold_route": g["expected_primary_route"],
            "capability_tags": g["capability_tags"],
        })
    return cases


async def main() -> None:
    api_key = deepseek_api_key()
    if not api_key:
        raise SystemExit("CREDENTIAL REQUIRED: DEEPSEEK_API_KEY")
    cases = build_cases()
    snapshot_manifest = json.loads((SNAP / "evidence_manifest.json").read_text(encoding="utf-8"))
    snapshot = {c["case_id"]: json.loads((SNAP / "cases" / f"{c['case_id']}.json").read_text(encoding="utf-8")) for c in snapshot_manifest["cases"]}
    embedder = BgeM3EmbeddingProvider()
    provider = DeepSeekClient(api_key, model="deepseek-flash", base_url="https://api.deepseek.com")

    print(f"running final benchmark on {len(cases)} cases")
    print(f"evidence snapshot hash: {snapshot_manifest['v3_evidence_snapshot_hash'][:16]}")
    print(f"requested model: deepseek-flash")

    rows = []
    for case in cases:
        merged = merge_case(case, snapshot[case["case_id"]])
        ctx = FixtureContext(merged, embedder=embedder)
        started = time.perf_counter()
        error = None
        result = None
        try:
            await ctx.index()
            result = await IssueGateAgent(HybridEvaluationTools(ctx), deepseek=provider).analyze(str(case["issue"]["url"]))
        except Exception as exc:
            error = exc
        finally:
            ctx.close()
        elapsed = round((time.perf_counter() - started) * 1000)
        route = result.route.value if result else None
        evids = {e.id for e in result.evidence} if result else set()
        unknown = [c for c in (result.citation_ids if result else []) if c not in evids]
        row = {
            "case_id": case["case_id"], "gold_route": case["gold_route"], "route": route,
            "route_correct": route == case["gold_route"],
            "capability_tags": case["capability_tags"],
            "tool_calls": result.tool_calls if result else 0,
            "replans": result.replan_count if result else 0,
            "stop_reason": result.stop_reason if result else None,
            "guardrail_downgrades": int(bool(result and any("降级" in w or "取消" in w for w in result.warnings))),
            "warnings": result.warnings if result else [],
            "unknown_citations": unknown,
            "maintenance_plan_present": bool(result and result.maintenance_plan),
            "latency_ms": elapsed,
            "ok": error is None, "error": type(error).__name__ if error else None,
        }
        # token accounting from provider call_records
        calls = list(provider.call_records)
        row["input_tokens"] = sum(c.get("prompt_tokens") or 0 for c in calls)
        row["output_tokens"] = sum(c.get("completion_tokens") or 0 for c in calls)
        rows.append(row)
        with (OUT / "final_benchmark_results.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
        print(f"{case['case_id']}: route={route} gold={case['gold_route']} correct={row['route_correct']} tools={row['tool_calls']} replans={row['replans']} latency={elapsed}ms", flush=True)

    # summary
    n = len(rows)
    correct = sum(r["route_correct"] for r in rows)
    itok = sum(r["input_tokens"] for r in rows)
    otok = sum(r["output_tokens"] for r in rows)
    tools = sum(r["tool_calls"] for r in rows)
    replans = sum(r["replans"] for r in rows)
    guard = sum(r["guardrail_downgrades"] for r in rows)
    ungrounded = sum(1 for r in rows if r["unknown_citations"])
    overdev = sum(1 for r in rows if r["route"] == "ready_for_coding" and r["gold_route"] != "ready_for_coding")
    unsupported_plan = sum(1 for r in rows if r["maintenance_plan_present"] and r["route"] != "ready_for_coding")
    lat = sorted(r["latency_ms"] for r in rows)
    summary = {
        "cases": n, "route_accuracy": f"{correct}/{n}",
        "tool_calls_total": tools, "replans_total": replans,
        "guardrail_downgrades": guard, "ungrounded_citation_cases": ungrounded,
        "overdevelopment_cases": overdev, "unsupported_plan_cases": unsupported_plan,
        "p50_latency_ms": lat[n // 2], "p95_latency_ms": lat[max(0, int(n * 0.95) - 1)],
        "input_tokens": itok, "output_tokens": otok,
        "cost": "NOT_MEASURED",
    }
    (OUT / "final_benchmark_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print("SUMMARY:", json.dumps(summary, ensure_ascii=False))


if __name__ == "__main__":
    asyncio.run(main())
