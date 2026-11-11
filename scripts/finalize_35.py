"""Clean from-scratch rebuild of the final 35-case Main Benchmark (23 kept + 12 replacements)."""

from __future__ import annotations

import asyncio
import hashlib
import json
import shutil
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

# 23 KEPT (case_id, repository, issue_number, stratum, source)
# source 'frozen' = in eval_real_world; 'exp' = expanded (F/H/B-7507)
KEPT = [
    ("v56-a-10920", "pydantic/pydantic", 10920, "A", "frozen"),
    ("v56-a-62213", "pandas-dev/pandas", 62213, "A", "frozen"),
    ("v56-a-61687", "pandas-dev/pandas", 61687, "A", "frozen"),
    ("v56-b-11461", "pydantic/pydantic", 11461, "B", "frozen"),
    ("v56-b-pydantic-7507", "pydantic/pydantic", 7507, "B", "exp"),
    ("v56-e-66545", "pandas-dev/pandas", 66545, "E", "frozen"),
    ("v56-e-64738", "pandas-dev/pandas", 64738, "E", "frozen"),
    ("v56-e-32076", "scikit-learn/scikit-learn", 32076, "E", "frozen"),
    ("v56-e-65361", "pandas-dev/pandas", 65361, "E", "frozen"),
    ("v56-e-66038", "pandas-dev/pandas", 66038, "E", "frozen"),
    ("exp-f-pandas-50296", "pandas-dev/pandas", 50296, "F", "exp"),
    ("exp-f-pandas-40800", "pandas-dev/pandas", 40800, "F", "exp"),
    ("exp-f-pandas-30126", "pandas-dev/pandas", 30126, "F", "exp"),
    ("exp-f-pandas-57906", "pandas-dev/pandas", 57906, "F", "exp"),
    ("exp-f-scikit-learn-31884", "scikit-learn/scikit-learn", 31884, "F", "exp"),
    ("v56-g-34191", "scikit-learn/scikit-learn", 34191, "G", "frozen"),
    ("v56-g-46218", "huggingface/transformers", 46218, "G", "frozen"),
    ("v56-g-47487", "huggingface/transformers", 47487, "G", "frozen"),
    ("exp-h-pandas-52579", "pandas-dev/pandas", 52579, "H", "exp"),
    ("exp-h-pandas-31002", "pandas-dev/pandas", 31002, "H", "exp"),
    ("exp-h-pandas-59371", "pandas-dev/pandas", 59371, "H", "exp"),
    ("exp-h-scikit-learn-22519", "scikit-learn/scikit-learn", 22519, "H", "exp"),
    ("exp-h-scikit-learn-28175", "scikit-learn/scikit-learn", 28175, "H", "exp"),
]

# 12 REPLACEMENTS
REPLACEMENTS = [
    ("v56-a-46509", "pandas-dev/pandas", 46509, "A"),
    ("v56-a-38534", "pandas-dev/pandas", 38534, "A"),
    ("v56-b-32330", "pandas-dev/pandas", 32330, "B"),
    ("v56-b-60305", "pandas-dev/pandas", 60305, "B"),
    ("v56-b-20324", "pandas-dev/pandas", 20324, "B"),
    ("v56-c-53701", "pandas-dev/pandas", 53701, "C"),
    ("v56-c-46392", "pandas-dev/pandas", 46392, "C"),
    ("v56-c-61425", "pandas-dev/pandas", 61425, "C"),
    ("v56-c-63572", "pandas-dev/pandas", 63572, "C"),
    ("v56-c-32753", "scikit-learn/scikit-learn", 32753, "C"),
    ("v56-g-31373", "scikit-learn/scikit-learn", 31373, "G"),
    ("v56-g-34675", "scikit-learn/scikit-learn", 34675, "G"),
]


def _issue_from_rec(rec: dict, repo: str, num: int) -> dict:
    o, r = repo.split("/")
    return {"owner": o, "repo": r, "number": num, "title": rec.get("title", ""),
            "body": rec.get("body", ""), "url": f"https://github.com/{repo}/issues/{num}"}


async def main() -> None:
    token = github_token()
    frozen = {c["case_id"]: c for c in [json.loads(l) for l in SOURCE.read_text(encoding="utf-8").splitlines() if l.strip()]}
    frozen_by_num = {(c["repository"], c["issue"]["number"]): c for c in frozen.values()}
    fh = {r["candidate_id"]: r for r in [json.loads(l) for l in (OUT / "f_screening.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]}
    hh = {r["candidate_id"]: r for r in [json.loads(l) for l in (OUT / "h_screening.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]}

    final = []
    # kept cases
    for case_id, repo, num, stratum, source in KEPT:
        if source == "frozen":
            fc = frozen_by_num[(repo, num)]
            final.append({"case_id": case_id, "repository": repo, "issue_number": num, "stratum": stratum,
                          "issue": fc["issue"], "cutoff": CUTOFF, "historical_issues": fc.get("historical_issues", [])})
        else:
            rec = fh.get(case_id) or hh.get(case_id)
            if rec is None:
                # fetch from github
                async with GitHubClient(token=token) as c:
                    data = await c._get(f"/repos/{repo}/issues/{num}")
                issue = {"owner": repo.split("/")[0], "repo": repo.split("/")[1], "number": num,
                         "title": data.get("title", ""), "body": data.get("body") or "",
                         "url": f"https://github.com/{repo}/issues/{num}"}
            else:
                issue = _issue_from_rec(rec, repo, num)
            final.append({"case_id": case_id, "repository": repo, "issue_number": num, "stratum": stratum,
                          "issue": issue, "cutoff": CUTOFF, "historical_issues": []})

    # replacements
    async with GitHubClient(token=token, raw_concurrency=5) as client:
        for case_id, repo, num, stratum in REPLACEMENTS:
            if stratum == "G":
                fc = frozen_by_num[(repo, num)]
                final.append({"case_id": case_id, "repository": repo, "issue_number": num, "stratum": stratum,
                              "issue": fc["issue"], "cutoff": CUTOFF, "historical_issues": fc.get("historical_issues", [])})
            else:
                data = await client._get(f"/repos/{repo}/issues/{num}")
                issue = {"owner": repo.split("/")[0], "repo": repo.split("/")[1], "number": num,
                         "title": data.get("title", ""), "body": data.get("body") or "",
                         "url": f"https://github.com/{repo}/issues/{num}"}
                final.append({"case_id": case_id, "repository": repo, "issue_number": num, "stratum": stratum,
                              "issue": issue, "cutoff": CUTOFF, "historical_issues": []})

    print("final:", len(final), Counter(c["stratum"] for c in final))

    # write case_list + gold
    case_list = [{"case_id": c["case_id"], "repository": c["repository"], "issue_number": c["issue_number"],
                  "stratum": c["stratum"], "source": "phase10-real-world" if c["stratum"] in "AEG" or c["case_id"].startswith("v56-e") else "expanded_real_github",
                  "cutoff": c["cutoff"]} for c in final]
    (MAIN / "case_list.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in case_list) + "\n", encoding="utf-8")
    gold_prop = [{"case_id": c["case_id"], "repository": c["repository"], "issue_number": c["issue_number"],
                  "stratum": c["stratum"], "cutoff": c["cutoff"], "gold_status": "PROVISIONAL"} for c in final]
    (MAIN / "gold_proposal.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in gold_prop) + "\n", encoding="utf-8")
    print("case_list hash:", hashlib.sha256((MAIN / "case_list.jsonl").read_text(encoding="utf-8").encode()).hexdigest()[:16])
    (OUT / "_final_cases.json").write_text(json.dumps(final, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    asyncio.run(main())
    final = json.loads((OUT / "_final_cases.json").read_text(encoding="utf-8"))
    shutil.rmtree(MAIN / "evidence-snapshot", ignore_errors=True)
    manifest = build_snapshot(final, MAIN / "evidence-snapshot", github_token())
    print("evidence snapshot hash:", manifest["whole_snapshot_sha256"][:16])
