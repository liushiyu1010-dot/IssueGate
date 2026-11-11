"""Phase 3: minimal repeatability sentinel (5 cases x 2 additional runs)."""

from __future__ import annotations

import asyncio
import json
import time
from pathlib import Path

from issuegate.agent import IssueGateAgent
from issuegate.deepseek import DeepSeekClient
from issuegate.embedding import BgeM3EmbeddingProvider
from issuegate.evaluation import FixtureContext, HybridEvaluationTools
from issuegate.evidence_snapshot import merge_case
from issuegate.secrets import deepseek_api_key

OUT = Path("artifacts/v5-6-benchmark-v3")
GOLD = OUT / "human_verified_gold.jsonl"
SNAP = OUT / "evidence-snapshot"
SOURCE = Path("issuegate/resources/eval_real_world.jsonl")
CUTOFF = "2026-02-01T00:00:00Z"

# deterministic sentinel selection: lexicographically smallest per capability
SENTINEL = ["exp-f-pandas-30126", "v56-e-32076", "exp-h-pandas-31002", "v56-a-10920", "v56-g-34191"]


def build_case(cid: str) -> dict:
    gold = [g for g in [json.loads(l) for l in GOLD.read_text(encoding="utf-8").splitlines() if l.strip()] if g["case_id"] == cid][0]
    frozen = {c["case_id"]: c for c in [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]}
    frozen_by_num = {(c["repository"], c["issue"]["number"]): c for c in frozen.values()}
    fc = frozen_by_num.get((gold["repository"], gold["issue_number"]))
    if fc:
        issue = fc["issue"]
        hist = fc.get("historical_issues", [])
    else:
        o, r = gold["repository"].split("/")
        issue = {"owner": o, "repo": r, "number": gold["issue_number"], "title": "", "body": "",
                 "url": f"https://github.com/{gold['repository']}/issues/{gold['issue_number']}"}
        hist = []
    return {"case_id": cid, "issue": issue, "cutoff": CUTOFF, "historical_issues": hist,
            "gold_route": gold["expected_primary_route"]}


async def run_once(case, snapshot, provider, embedder):
    merged = merge_case(case, snapshot[case["case_id"]])
    ctx = FixtureContext(merged, embedder=embedder)
    try:
        await ctx.index()
        result = await IssueGateAgent(HybridEvaluationTools(ctx), deepseek=provider).analyze(str(case["issue"]["url"]))
        return {"route": result.route.value, "stop_reason": result.stop_reason}
    finally:
        ctx.close()


async def main() -> None:
    api_key = deepseek_api_key()
    manifest = json.loads((SNAP / "evidence_manifest.json").read_text(encoding="utf-8"))
    snapshot = {c["case_id"]: json.loads((SNAP / "cases" / f"{c['case_id']}.json").read_text(encoding="utf-8")) for c in manifest["cases"]}
    embedder = BgeM3EmbeddingProvider()
    provider = DeepSeekClient(api_key, model="deepseek-flash", base_url="https://api.deepseek.com")

    base = [json.loads(l) for l in (OUT / "final_benchmark_results.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    base_by_id = {r["case_id"]: r for r in base}
    out = []
    for cid in SENTINEL:
        case = build_case(cid)
        runs = [{"run": 0, "route": base_by_id[cid]["route"], "stop_reason": base_by_id[cid]["stop_reason"]}]
        for i in (1, 2):
            provider.call_records.clear()
            r = await run_once(case, snapshot, provider, embedder)
            runs.append({"run": i, **r})
            print(f"{cid} run{i}: {r['route']}", flush=True)
        routes = [r["route"] for r in runs]
        stops = [r.get("stop_reason") for r in runs]
        out.append({
            "case_id": cid, "gold_route": case["gold_route"],
            "runs": runs,
            "route_agreement": len(set(routes)) == 1,
            "route_votes": routes,
            "stop_reason_agreement": len(set(s for s in stops if s)) <= 1,
        })
    (OUT / "repeatability_sentinel.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    agree = sum(1 for o in out if o["route_agreement"])
    print(f"route agreement: {agree}/{len(out)}")
    for o in out:
        print(f"  {o['case_id']}: {o['route_votes']} (gold={o['gold_route']})")


if __name__ == "__main__":
    asyncio.run(main())
