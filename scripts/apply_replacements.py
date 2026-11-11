"""Apply the 12 human-confirmed replacements and rebuild case_list + gold + evidence snapshot."""

from __future__ import annotations

import asyncio
import hashlib
import json
from collections import Counter
from pathlib import Path

import httpx

from issuegate.evidence_snapshot import build_snapshot
from issuegate.github import GitHubClient
from issuegate.secrets import github_token

SOURCE = Path("issuegate/resources/eval_real_world.jsonl")
OUT = Path("artifacts/v5-6-benchmark-v2")
MAIN = OUT / "main"
CUTOFF = "2026-02-01T00:00:00Z"

# 12 replacements: (stratum, repository, issue_number, case_id_suffix)
REPLACEMENTS = [
    ("A", "pandas-dev/pandas", 46509, "a-46509"),
    ("A", "pandas-dev/pandas", 38534, "a-38534"),
    ("B", "pandas-dev/pandas", 32330, "b-32330"),
    ("B", "pydantic/pydantic", 7507, "b-pydantic-7507"),
    ("B", "pandas-dev/pandas", 60305, "b-60305"),
    ("B", "pandas-dev/pandas", 20324, "b-20324"),
    ("C", "pandas-dev/pandas", 53701, "c-53701"),
    ("C", "pandas-dev/pandas", 46392, "c-46392"),
    ("C", "pandas-dev/pandas", 61425, "c-61425"),
    ("C", "pandas-dev/pandas", 63572, "c-63572"),
    ("C", "scikit-learn/scikit-learn", 32753, "c-32753"),
    ("G", "scikit-learn/scikit-learn", 31373, "g-31373"),
    ("G", "scikit-learn/scikit-learn", 34675, "g-34675"),
]

# rejected (STRATUM_MISMATCH) case_ids to remove
REJECTED = {
    "v56-a-61991", "v56-a-61076",
    "v56-b-pydantic-8907", "v56-b-pydantic-10170", "v56-b-pydantic-11154",
    "v56-c-62287", "v56-c-61124", "v56-c-65249", "v56-c-61110", "v56-c-61888",
    "v56-g-33901", "v56-g-35795",
}


async def fetch_expanded(client: GitHubClient, repo: str, num: int) -> dict:
    owner, rname = repo.split("/")
    data = await client._get(f"/repos/{repo}/issues/{num}")
    return {"owner": owner, "repo": rname, "number": num, "title": data.get("title", ""),
            "body": data.get("body") or "", "url": f"https://github.com/{repo}/issues/{num}"}


async def main() -> None:
    token = github_token()
    frozen = {c["case_id"]: c for c in [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]}
    frozen_by_num = {(c["repository"], c["issue"]["number"]): c for c in frozen.values()}
    cl = [json.loads(l) for l in (MAIN / "case_list.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]

    # keep non-rejected cases
    kept = [c for c in cl if c["case_id"] not in REJECTED]

    # build replacement case dicts
    replacements = []
    async with GitHubClient(token=token, raw_concurrency=5) as client:
        for stratum, repo, num, suffix in REPLACEMENTS:
            if stratum == "G":
                # use frozen pool
                fc = next(f for f in frozen.values() if f["repository"] == repo and f["issue"]["number"] == num)
                replacements.append({"case_id": f"v56-{suffix}", "repository": repo, "issue_number": num,
                                     "stratum": stratum, "source": "phase10-real-world",
                                     "issue": fc["issue"], "cutoff": CUTOFF,
                                     "historical_issues": fc.get("historical_issues", [])})
            else:
                issue = await fetch_expanded(client, repo, num)
                replacements.append({"case_id": f"v56-{suffix}", "repository": repo, "issue_number": num,
                                     "stratum": stratum, "source": "expanded_real_github",
                                     "issue": issue, "cutoff": CUTOFF, "historical_issues": []})

    # combined case dicts (kept + replacements), keeping full dicts for snapshot
    final = []
    for c in kept:
        # reconstruct full case dict for kept cases
        if c["source"] == "expanded_real_github":
            issue = None
            for r in replacements:
                if r["case_id"] == c["case_id"]:
                    issue = r["issue"]
                    break
            if issue is None:
                # F/H kept: fetch from existing screening files
                fh = [json.loads(l) for l in (OUT / "f_screening.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
                hh = [json.loads(l) for l in (OUT / "h_screening.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
                rec = next((r for r in fh if r["candidate_id"] == c["case_id"]), None) or next((r for r in hh if r["candidate_id"] == c["case_id"]), None)
                issue = {"owner": rec["repository"].split("/")[0], "repo": rec["repository"].split("/")[1],
                         "number": rec["issue_number"], "title": rec.get("title", ""), "body": rec.get("body", ""),
                         "url": f"https://github.com/{rec['repository']}/issues/{rec['issue_number']}"}
            final.append({"case_id": c["case_id"], "repository": c["repository"], "issue_number": c["issue_number"],
                          "stratum": c["stratum"], "issue": issue, "cutoff": CUTOFF, "historical_issues": []})
        else:
            fc = frozen_by_num.get((c["repository"], c["issue_number"]))
            if fc is None:
                print("WARN: no frozen case for", c["case_id"], c["repository"], c["issue_number"])
                continue
            final.append({"case_id": c["case_id"], "repository": c["repository"], "issue_number": c["issue_number"],
                          "stratum": c["stratum"], "issue": fc["issue"], "cutoff": CUTOFF,
                          "historical_issues": fc.get("historical_issues", [])})

    final.extend(replacements)

    # write case_list
    case_list = [{"case_id": c["case_id"], "repository": c["repository"], "issue_number": c["issue_number"],
                  "stratum": c["stratum"], "source": "expanded_real_github" if c["case_id"] in {r["case_id"] for r in replacements} and c["stratum"] in "ABC" else ("phase10-real-world" if c["stratum"] not in "FH" else "expanded_real_github"),
                  "cutoff": c["cutoff"]} for c in final]
    (MAIN / "case_list.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in case_list) + "\n", encoding="utf-8")
    gold_prop = [{"case_id": c["case_id"], "repository": c["repository"], "issue_number": c["issue_number"],
                  "stratum": c["stratum"], "cutoff": c["cutoff"], "gold_status": "PROVISIONAL"} for c in final]
    (MAIN / "gold_proposal.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in gold_prop) + "\n", encoding="utf-8")

    print("final cases:", len(final), Counter(c["stratum"] for c in final))
    print("case_list hash:", hashlib.sha256((MAIN / "case_list.jsonl").read_text(encoding="utf-8").encode()).hexdigest()[:16])
    # persist full case dicts for the snapshot step
    (OUT / "_final_cases.json").write_text(json.dumps(final, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    asyncio.run(main())
    # build snapshot outside the running loop (build_snapshot uses its own asyncio.run)
    import shutil
    final = json.loads((OUT / "_final_cases.json").read_text(encoding="utf-8"))
    shutil.rmtree(MAIN / "evidence-snapshot", ignore_errors=True)
    manifest = build_snapshot(final, MAIN / "evidence-snapshot", github_token())
    print("evidence snapshot hash:", manifest["whole_snapshot_sha256"][:16])
