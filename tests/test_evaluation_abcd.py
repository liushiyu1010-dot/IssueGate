import math

import pytest

from issuegate.evaluation import aggregate_abcd, retrieval_metrics, run_abcd_evaluation


CASE = {
    "case_id": "dup-bug-semantic",
    "cutoff": "2026-02-01T00:00:00Z",
    "issue": {
        "owner": "acme", "repo": "demo", "number": 8,
        "title": "CSV export crashes with TypeError",
        "body": "Version: 1.2\nOS: Windows\nSteps: click CSV\nExpected: download\nActual: TypeError",
        "url": "https://github.com/acme/demo/issues/8",
        "created_at": "2026-02-01T00:00:00Z",
    },
    "historical_issues": [
        {"id": "issue-3", "kind": "issue", "repository": "acme/demo", "title": "CSV export crashes with TypeError", "excerpt": "Version 1.2 Windows TypeError stack trace", "url": "https://github.com/acme/demo/issues/3", "created_at": "2026-01-01T00:00:00Z", "verified_duplicate": True},
        {"id": "issue-5", "kind": "issue", "repository": "acme/demo", "title": "PDF export is slow", "excerpt": "PDF generation takes over one minute", "url": "https://github.com/acme/demo/issues/5", "created_at": "2026-01-03T00:00:00Z"},
    ],
    "documents": [],
    "code_snapshots": [
        {"id": "code-export", "kind": "code", "repository": "acme/demo", "title": "src/export.py", "excerpt": "def export_csv(rows): return rows", "url": "https://github.com/acme/demo/blob/abc/src/export.py", "path": "src/export.py", "commit_sha": "abc", "created_at": "2026-01-01T00:00:00Z"},
    ],
    "retrieval_gold": {"relevant_ids": ["issue-3"], "expected_paths": ["src/export.py"]},
    "gold": {"category": "bug", "route": "duplicate_review", "duplicate": True},
}


def test_retrieval_metrics_recall_mrr_hit():
    metrics = retrieval_metrics(["a", "b", "c"], {"b", "z"})
    assert metrics["recall_at_k"] == 0.5
    assert metrics["mrr"] == 0.5
    assert metrics["hit"] == 1.0


def test_retrieval_metrics_empty_relevant_is_nan():
    metrics = retrieval_metrics(["a"], set())
    assert math.isnan(metrics["recall_at_k"])


@pytest.mark.asyncio
async def test_abcd_runs_four_strategies():
    records = await run_abcd_evaluation([CASE])
    assert {record["strategy"] for record in records} == {"A", "B", "C", "D"}
    by = {record["strategy"]: record for record in records}

    # Hybrid (C) should surface the semantically-relevant duplicate issue.
    assert "issue-3" in by["C"]["retrieved_ids"]
    assert by["C"]["hit"] == 1.0

    # Direct (A) has no retrieval, so no retrieval metrics.
    assert by["A"]["retrieved_ids"] == []


@pytest.mark.asyncio
async def test_aggregate_abcd_reports_metrics():
    records = await run_abcd_evaluation([CASE])
    report = aggregate_abcd(records)
    assert set(report) == {"A", "B", "C", "D"}
    c = report["C"]
    assert c["hit_rate"] == 1.0
    assert c["route_accuracy"] == 1.0
    assert c["duplicate_f1"] == 1.0
    assert "average_replans" in report["D"]
