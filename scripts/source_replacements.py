"""Source 12 replacements for STRATUM_MISMATCH cases (A2 B3 C5 G2).

C: bug reports missing reporter info (version/repro/traceback), NOT ENH.
A: clear fast-exit (missing info immediately visible).
B: genuine usage questions (docs-sufficient), NOT bug/feature.
G: strong same-topic hard negative (related issue same component/symptom).
"""

from __future__ import annotations

import asyncio
import json
import re
from datetime import datetime
from pathlib import Path

import httpx

from issuegate.evidence_snapshot import fetch_case_evidence
from issuegate.github import GitHubClient
from issuegate.secrets import github_token

SOURCE = Path("issuegate/resources/eval_real_world.jsonl")
OUT = Path("artifacts/v5-6-benchmark-v2")
CUTOFF = "2026-02-01T00:00:00Z"


def search(token: str, repos: list[str], q: str, limit: int) -> list[dict]:
    headers = {"Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}"}
    found, seen = [], set()
    for repo in repos:
        query = f"repo:{repo} {q}"
        try:
            r = httpx.get("https://api.github.com/search/issues", params={"q": query, "per_page": min(limit, 50)}, headers=headers, timeout=20)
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
                              "title": it.get("title", ""), "body": (it.get("body") or "")[:2500],
                              "url": it.get("html_url", "")})
        except httpx.HTTPError:
            continue
    return found[:limit]


def is_enh(title: str) -> bool:
    return title.strip().upper().startswith(("ENH", "FEAT", "RFC", "DOC"))


def is_question(title: str, body: str) -> bool:
    return "?" in title or "how" in title.lower() or "how to" in body.lower()[:400] or "is there a way" in body.lower()[:400]


def has_repro(body: str) -> bool:
    return "```" in body or "reproduc" in body.lower() or "repro" in body.lower()


def has_version(body: str) -> bool:
    return bool(re.search(r"(?:version|v)\s*\d+\.\d+|\d+\.\d+\.\d+", body, re.I))


def has_traceback(body: str) -> bool:
    return "Traceback" in body or "Error:" in body or "error" in body.lower()


def c_case(cand: dict, idx: int) -> dict:
    o, r = cand["repository"].split("/")
    return {"case_id": f"v56-c-repl{idx}", "repository": cand["repository"], "issue_number": cand["issue_number"],
            "title": cand["title"], "body": cand["body"], "url": cand["url"],
            "owner": o, "repo": r}


async def main() -> None:
    token = github_token()
    repos = ["pandas-dev/pandas", "scikit-learn/scikit-learn", "pydantic/pydantic", "huggingface/transformers"]

    # C: bug reports missing info
    c_cands = search(token, repos, 'is:issue label:bug "please provide" OR "needs more information" OR "environment"', 25)
    # B: usage questions
    b_cands = search(token, repos, 'is:issue "how do i" OR "how to" OR "is there a way"', 20)
    # A: bugs (reuse C pool; pick clearest fast-exit)
    a_cands = search(token, repos, 'is:issue label:bug "version" OR "traceback"', 15)

    print(f"C candidates: {len(c_cands)}, B: {len(b_cands)}, A: {len(a_cands)}")

    # validate C (bug + missing info + not ENH)
    c_pass = []
    for cand in c_cands:
        if is_enh(cand["title"]):
            continue
        missing = []
        if not has_version(cand["body"]):
            missing.append("version")
        if not has_repro(cand["body"]) and not has_traceback(cand["body"]):
            missing.append("reproduction")
        if missing:
            c_pass.append(cand)
        if len(c_pass) >= 8:
            break

    # validate B (usage question, not ENH, not clearly bug)
    b_pass = []
    for cand in b_cands:
        if is_enh(cand["title"]):
            continue
        if is_question(cand["title"], cand["body"]) and not ("bug" in cand["title"].lower() and has_traceback(cand["body"])):
            b_pass.append(cand)
        if len(b_pass) >= 8:
            break

    # A: pick clear bug-missing-info (fast exit)
    a_pass = []
    for cand in a_cands:
        if is_enh(cand["title"]):
            continue
        if not has_version(cand["body"]):
            a_pass.append(cand)
        if len(a_pass) >= 8:
            break

    # write candidates for review
    out_data = {"C": c_pass, "B": b_pass, "A": a_pass}
    (OUT / "replacement_candidates.json").write_text(json.dumps(out_data, ensure_ascii=False, indent=2), encoding="utf-8")

    print("C pass:", len(c_pass), "B pass:", len(b_pass), "A pass:", len(a_pass))
    for k in ("A", "B", "C"):
        print(f"--- {k} ---")
        for cand in out_data[k][:6]:
            print(f"  {cand['repository']}#{cand['issue_number']}: {cand['title'][:65]}")


if __name__ == "__main__":
    asyncio.run(main())
