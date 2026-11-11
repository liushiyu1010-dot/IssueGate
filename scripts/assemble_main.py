"""Assemble the final 35-case Main Benchmark v2 (22 KEEP + 13 replacements).

Selects G/E/A from the remaining frozen pool and B from a bounded GitHub search,
then builds the frozen evidence snapshot for all 35 and emits case_list + gold_proposal.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import re
from datetime import datetime
from pathlib import Path

import httpx

from issuegate.evidence_snapshot import build_snapshot, fetch_case_evidence
from issuegate.github import GitHubClient
from issuegate.secrets import github_token

GOLD = Path("artifacts/v5-6-benchmark/gold_proposal.jsonl")
SOURCE = Path("issuegate/resources/eval_real_world.jsonl")
OUT = Path("artifacts/v5-6-benchmark-v2")
CUTOFF = "2026-02-01T00:00:00Z"


def load_frozen() -> dict:
    return {c["case_id"]: c for c in [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]}


def _issue_dict(src: dict, case_id: str) -> dict:
    return {"case_id": case_id, "issue": src["issue"], "cutoff": src["cutoff"],
            "historical_issues": src.get("historical_issues", [])}


def search_b(token: str, repos: list[str], limit: int = 8) -> list[dict]:
    headers = {"Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}"}
    found, seen = [], set()
    for repo in repos:
        q = f'repo:{repo} is:issue ("how do i" OR "how to" OR "is there a way" OR "how can i")'
        try:
            r = httpx.get("https://api.github.com/search/issues", params={"q": q, "per_page": limit}, headers=headers, timeout=20)
            if r.status_code != 200:
                continue
            for it in r.json().get("items", []):
                if "pull_request" in it:
                    continue
                k = (repo, it["number"])
                if k in seen:
                    continue
                seen.add(k)
                created = it.get("created_at", "")
                try:
                    dt = datetime.fromisoformat(created.replace("Z", "+00:00"))
                except (ValueError, AttributeError):
                    dt = None
                if dt and dt > datetime.fromisoformat(CUTOFF.replace("Z", "+00:00")):
                    continue
                found.append({"repository": repo, "issue_number": it["number"],
                              "title": it.get("title", ""), "body": (it.get("body") or "")[:2000],
                              "url": it.get("html_url", "")})
        except httpx.HTTPError:
            continue
    return found[:limit]


def b_case(cand: dict, idx: int) -> dict:
    owner, repo = cand["repository"].split("/")
    return {"case_id": f"v56-b-{repo}-{cand['issue_number']}", "issue": {"owner": owner, "repo": repo,
            "number": cand["issue_number"], "title": cand["title"], "body": cand["body"], "url": cand["url"]},
            "cutoff": CUTOFF, "historical_issues": []}


def main() -> None:
    token = github_token()
    frozen = load_frozen()
    gold = [json.loads(l) for l in GOLD.read_text(encoding="utf-8").splitlines() if l.strip()]

    # 22 KEEP (VALID) + 13 replacement selections
    keep_valid = {g["source_case_id"] for g in gold if g["stratum"] in "ABCEG"}
    # from validation, VALID = 12 of A/B/C/E/G + F(5) + H(5) already selected
    valid_abceg = {"v56-a-10920", "v56-b-11461",
                   "v56-c-62287", "v56-c-61124", "v56-c-65249", "v56-c-61110", "v56-c-61888",
                   "v56-e-66545", "v56-e-64738", "v56-e-32076", "v56-e-65361",
                   "v56-g-33901"}
    keep_ids = valid_abceg  # 12 A/B/C/E/G VALID

    # G replacements (4) from remaining hardneg with hist>=1
    g_repl = ["rw-hardneg-35795", "rw-hardneg-34191", "rw-hardneg-46218", "rw-hardneg-47487"]
    # E replacement (1)
    e_repl = ["rw-feature-66038"]
    # A replacements (4) from remaining needsinfo (clear)
    a_repl = ["rw-needsinfo-62213", "rw-needsinfo-61991", "rw-needsinfo-61076", "rw-needsinfo-61687"]

    # Build final case list
    cases = []
    # KEEP (12 A/B/C/E/G) + F(5) + H(5) already selected in f/h screening
    for g in gold:
        if g["stratum"] in "CF":
            if g["source_case_id"] in {x["source_case_id"] for x in gold if x["stratum"] == g["stratum"]}:
                pass
    # simpler: reconstruct from validation + f/h screening
    # KEEP = valid_abceg (12) + F selected (5) + H selected (5)
    fh = [json.loads(l) for l in (OUT / "f_screening.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    hh = [json.loads(l) for l in (OUT / "h_screening.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    f_selected = [r for r in fh if r.get("readiness_proof")]  # 5 explicitly proven VALID F
    h_selected = [r for r in hh if r.get("selected") and r.get("screening_result") == "PASS"]

    final = []
    def add_frozen(case_id, stratum):
        src = frozen[case_id]
        final.append({"case_id": f"v56-{stratum.lower()}-{src['issue']['number']}",
                      "source_case_id": case_id, "repository": src["repository"],
                      "issue_number": src["issue"]["number"], "stratum": stratum,
                      "issue": src["issue"], "cutoff": src["cutoff"],
                      "historical_issues": src.get("historical_issues", [])})

    # KEEP A/B/C/E/G (12)
    keep_map = {
        "v56-a-10920": "rw-question-10920", "v56-b-11461": "rw-question-11461",
        "v56-c-62287": "rw-needsinfo-62287", "v56-c-61124": "rw-needsinfo-61124",
        "v56-c-65249": "rw-needsinfo-65249", "v56-c-61110": "rw-needsinfo-61110",
        "v56-c-61888": "rw-needsinfo-61888", "v56-e-66545": "rw-feature-66545",
        "v56-e-64738": "rw-feature-64738", "v56-e-32076": "rw-feature-32076",
        "v56-e-65361": "rw-feature-65361", "v56-g-33901": "rw-hardneg-33901",
    }
    for v56id, srcid in keep_map.items():
        s = v56id.split("-")[1].upper()
        add_frozen(srcid, s)

    # F (5) and H (5) selected (already fetched)
    # reconstruct their source ids from gold_proposal (they were v1 F/H)
    for g in gold:
        if g["stratum"] == "F" and g["source_case_id"] in {r["candidate_id"] for r in f_selected}:
            pass
    # F/H selected are expanded (exp-f-*) not frozen; handled below
    for r in f_selected:
        final.append({"case_id": r["candidate_id"], "repository": r["repository"],
                      "issue_number": r["issue_number"], "stratum": "F",
                      "issue": {"owner": r["repository"].split("/")[0], "repo": r["repository"].split("/")[1],
                                "number": r["issue_number"], "title": r["title"], "body": r["body"],
                                "url": f"https://github.com/{r['repository']}/issues/{r['issue_number']}"},
                      "cutoff": CUTOFF, "historical_issues": []})
    for r in h_selected:
        final.append({"case_id": r["candidate_id"], "repository": r["repository"],
                      "issue_number": r["issue_number"], "stratum": "H",
                      "issue": {"owner": r["repository"].split("/")[0], "repo": r["repository"].split("/")[1],
                                "number": r["issue_number"], "title": r["title"], "body": r["body"],
                                "url": f"https://github.com/{r['repository']}/issues/{r['issue_number']}"},
                      "cutoff": CUTOFF, "historical_issues": []})

    # G/E/A replacements (frozen pool)
    for srcid in g_repl:
        add_frozen(srcid, "G")
    add_frozen(e_repl[0], "E")
    for srcid in a_repl:
        add_frozen(srcid, "A")

    # B replacements (4) from GitHub search
    b_cands = search_b(token, ["pydantic/pydantic", "pandas-dev/pandas", "huggingface/transformers"], 8)
    b_picked = []
    async def run_b():
        async with GitHubClient(token=token, raw_concurrency=5) as client:
            for cand in b_cands:
                c = b_case(cand, len(b_picked))
                ev = await fetch_case_evidence(client, c)
                docs = ev["evidence"]["documents"]
                if docs and len(b_picked) < 4:
                    c["_docs"] = len(docs)
                    b_picked.append(c)
                if len(b_picked) >= 4:
                    break
    asyncio.run(run_b())
    for c in b_picked:
        final.append({"case_id": c["case_id"], "repository": f"{c['issue']['owner']}/{c['issue']['repo']}",
                      "issue_number": c["issue"]["number"], "stratum": "B",
                      "issue": c["issue"], "cutoff": CUTOFF, "historical_issues": []})

    # write case_list + gold proposal
    (OUT / "main").mkdir(parents=True, exist_ok=True)
    case_list = [{"case_id": c["case_id"], "repository": c["repository"], "issue_number": c["issue_number"],
                  "stratum": c["stratum"], "source": "expanded_real_github" if c["stratum"] in "FH" else "phase10-real-world",
                  "cutoff": c["cutoff"]} for c in final]
    (OUT / "main" / "case_list.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in case_list) + "\n", encoding="utf-8")
    gold_prop = [{"case_id": c["case_id"], "repository": c["repository"], "issue_number": c["issue_number"],
                  "stratum": c["stratum"], "cutoff": c["cutoff"], "gold_status": "PROVISIONAL"} for c in final]
    (OUT / "main" / "gold_proposal.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in gold_prop) + "\n", encoding="utf-8")

    from collections import Counter
    print("final cases:", len(final), Counter(c["stratum"] for c in final))
    print("case_list hash:", hashlib.sha256((OUT / "main" / "case_list.jsonl").read_text(encoding="utf-8").encode()).hexdigest()[:16])
    print("gold hash:", hashlib.sha256((OUT / "main" / "gold_proposal.jsonl").read_text(encoding="utf-8").encode()).hexdigest()[:16])

    # build full evidence snapshot
    manifest = build_snapshot(final, OUT / "main" / "evidence-snapshot", token)
    print("evidence snapshot hash:", manifest["whole_snapshot_sha256"][:16])
    totals = {"docs": 0, "code": 0, "comments": 0, "hist": 0, "evidence": 0}
    for e in manifest["cases"]:
        for k in ("documents", "code_snapshots", "comments", "historical_issues"):
            totals[k if k != "code_snapshots" else "code"] += e["evidence_count"][k]
        totals["evidence"] += sum(e["evidence_count"].values())
    print("totals:", totals)


if __name__ == "__main__":
    main()
