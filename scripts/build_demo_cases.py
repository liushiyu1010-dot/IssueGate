"""Build demo_cases.json (Replay Demo data) from the frozen V5.6.3 benchmark artifacts."""

from __future__ import annotations

import json
from pathlib import Path

OUT = Path("portfolio")
V3 = Path("artifacts/v5-6-benchmark-v3")
SNAP = V3 / "evidence-snapshot"
SOURCE = Path("issuegate/resources/eval_real_world.jsonl")

# 5 showcase cases (one per capability)
SHOWCASE = {
    "ready_for_coding": "exp-f-pandas-50296",
    "needs_info": "v56-e-32076",
    "conflicting_evidence": "exp-h-pandas-52579",
    "related_candidate": "v56-g-46218",
    "overdevelopment_risk": "v56-e-66545",
}


def build() -> None:
    gold = {g["case_id"]: g for g in [json.loads(l) for l in (V3 / "human_verified_gold.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]}
    results = {r["case_id"]: r for r in [json.loads(l) for l in (V3 / "final_benchmark_results.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]}
    frozen = {c["case_id"]: c for c in [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]}
    frozen_by_num = {(c["repository"], c["issue"]["number"]): c for c in frozen.values()}
    fh = {r["candidate_id"]: r for r in [json.loads(l) for l in Path("artifacts/v5-6-benchmark-v2/f_screening.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]}
    hh = {r["candidate_id"]: r for r in [json.loads(l) for l in Path("artifacts/v5-6-benchmark-v2/h_screening.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]}

    demo = []
    for cap, cid in SHOWCASE.items():
        g = gold[cid]
        res = results[cid]
        fc = frozen_by_num.get((g["repository"], g["issue_number"]))
        if fc:
            issue = fc["issue"]
            hist_meta = fc.get("historical_issues", [])
        else:
            rec = fh.get(cid) or hh.get(cid) or {}
            o, r = g["repository"].split("/")
            issue = {"owner": o, "repo": r, "number": g["issue_number"], "title": rec.get("title", ""),
                     "body": rec.get("body", ""), "url": f"https://github.com/{g['repository']}/issues/{g['issue_number']}"}
            hist_meta = []

        snap = json.loads((SNAP / "cases" / f"{cid}.json").read_text(encoding="utf-8"))
        ev = snap["evidence"]
        # build evidence list
        evidence = []
        evidence.append({"id": "E-01", "kind": "issue", "title": issue.get("title", ""),
                         "excerpt": (issue.get("body", "") or "")[:400], "url": issue.get("url", "")})
        for i, c in enumerate(ev.get("comments", [])[:3], start=2):
            evidence.append({"id": f"E-{i:02d}", "kind": "comment", "title": "Issue comment",
                             "excerpt": (c.get("excerpt", "") or "")[:300], "url": c.get("url", "")})
        for c in ev.get("code_snapshots", [])[:3]:
            evidence.append({"id": f"E-{len(evidence)+1:02d}", "kind": "code", "title": c.get("path", ""),
                             "excerpt": (c.get("excerpt", "") or "")[:200], "url": c.get("url", "")})
        for c in ev.get("documents", [])[:2]:
            evidence.append({"id": f"E-{len(evidence)+1:02d}", "kind": "doc", "title": c.get("title", ""),
                             "excerpt": (c.get("excerpt", "") or "")[:200], "url": c.get("url", "")})
        for h in hist_meta[:2]:
            evidence.append({"id": f"E-{len(evidence)+1:02d}", "kind": "historical", "title": h.get("title", ""),
                             "excerpt": "", "url": h.get("url", "")})

        # guardrail checklist
        route = res["route"]
        if route == "ready_for_coding":
            checklist = [("Code Evidence", True), ("Affected Code Grounded", True),
                         ("Implementation Steps", True), ("Test Plan", True), ("Acceptance Criteria", True)]
            admission = "APPROVED"
        else:
            checklist = [("Code Evidence", False), ("Affected Code Grounded", False),
                         ("Implementation Steps", False), ("Test Plan", False), ("Acceptance Criteria", False)]
            admission = "BLOCKED"

        # timeline (structured, from real data + state machine)
        timeline = [
            {"step": "Observe Issue", "status": "completed", "detail": f"Parsed {g['repository']}#{g['issue_number']}"},
            {"step": "Plan", "status": "completed", "detail": "Identify evidence needs: history, docs, source code"},
            {"step": "Retrieve", "status": "completed", "detail": f"Retrieved {len(evidence)} evidence items (issue, comments, code, docs)"},
            {"step": "Evidence Assessment", "status": "completed",
             "detail": f"Resolution: sufficient · Coding: {'sufficient' if route == 'ready_for_coding' else 'insufficient'}"},
            {"step": "Agent Decision", "status": "completed", "detail": route},
            {"step": "Guardrail", "status": "blocked" if admission == "BLOCKED" else "completed",
             "detail": f"Development admission: {admission}"},
        ]

        demo.append({
            "case_id": cid, "capability": cap,
            "title": issue.get("title", ""), "repository": g["repository"], "issue_number": g["issue_number"],
            "gold_route": g["expected_primary_route"], "agent_route": route,
            "route_correct": res["route_correct"],
            "evidence": evidence, "timeline": timeline,
            "guardrail": {"checklist": checklist, "admission": admission,
                          "downgrades": res.get("guardrail_downgrades", 0)},
            "result": {
                "primary_route": route, "next_action": g["expected_next_action"],
                "ready_for_coding_eligible": g["ready_for_coding_eligible"],
                "related_candidate_expected": g["related_candidate_expected"],
                "tool_calls": res.get("tool_calls", 0), "replans": res.get("replans", 0),
                "stop_reason": res.get("stop_reason"),
            },
            "replay": True,
        })

    OUT.mkdir(exist_ok=True)
    (OUT / "demo_cases.json").write_text(json.dumps(demo, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {len(demo)} demo cases to {OUT / 'demo_cases.json'}")
    for d in demo:
        print(f"  {d['capability']}: {d['case_id']} gold={d['gold_route']} agent={d['agent_route']} correct={d['route_correct']}")


if __name__ == "__main__":
    build()
