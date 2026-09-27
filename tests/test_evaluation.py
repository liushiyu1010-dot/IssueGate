import json

import pytest

from issuegate.evaluation import evaluate_records, load_jsonl, run_strategy_evaluation


def test_evaluation_computes_product_and_duplicate_metrics():
    records = [
        {"strategy": "agent", "adoption_score": 2, "citations_supported": 3, "citations_total": 3, "predicted_duplicate": True, "actual_duplicate": True, "latency_ms": 2000, "tool_calls": 3},
        {"strategy": "agent", "adoption_score": 1, "citations_supported": 1, "citations_total": 2, "predicted_duplicate": True, "actual_duplicate": False, "latency_ms": 4000, "tool_calls": 2},
        {"strategy": "agent", "adoption_score": 0, "citations_supported": 0, "citations_total": 0, "predicted_duplicate": False, "actual_duplicate": True, "latency_ms": 3000, "tool_calls": 1},
    ]
    metrics = evaluate_records(records)["agent"]
    assert metrics["adoption_rate"] == 2 / 3
    assert metrics["citation_support_rate"] == 0.8
    assert metrics["duplicate_precision"] == 0.5
    assert metrics["duplicate_recall"] == 0.5
    assert metrics["duplicate_f1"] == 0.5
    assert metrics["average_latency_ms"] == 3000
    assert metrics["average_tool_calls"] == 2


def test_load_jsonl_reads_non_empty_lines(tmp_path):
    path = tmp_path / "cases.jsonl"
    path.write_text(json.dumps({"strategy": "direct", "adoption_score": 1}) + "\n\n", encoding="utf-8")
    assert load_jsonl(path) == [{"strategy": "direct", "adoption_score": 1}]


@pytest.mark.asyncio
async def test_strategy_evaluation_runs_direct_fixed_and_dynamic_with_cutoff():
    case = {
        "case_id": "duplicate-bug",
        "cutoff": "2026-02-01T00:00:00Z",
        "issue": {
            "owner": "acme", "repo": "demo", "number": 8,
            "title": "CSV export crashes with TypeError",
            "body": "Version: 1.2\nOS: Windows\nSteps: click CSV\nExpected: download\nActual: TypeError",
            "url": "https://github.com/acme/demo/issues/8",
            "created_at": "2026-02-01T00:00:00Z"
        },
        "historical_issues": [
            {"id": "issue-3", "kind": "issue", "repository": "acme/demo", "title": "CSV export crashes with TypeError", "excerpt": "Version 1.2 Windows TypeError", "url": "https://github.com/acme/demo/issues/3", "created_at": "2026-01-01T00:00:00Z", "verified_duplicate": True},
            {"id": "issue-9", "kind": "issue", "repository": "acme/demo", "title": "CSV export crashes with TypeError", "excerpt": "Version 1.2 Windows TypeError", "url": "https://github.com/acme/demo/issues/9", "created_at": "2026-03-01T00:00:00Z"}
        ],
        "documents": [],
        "gold": {"category": "bug", "route": "duplicate_review", "duplicate": True}
    }

    records = await run_strategy_evaluation([case])

    assert {record["strategy"] for record in records} == {"direct", "fixed", "agent"}
    by_strategy = {record["strategy"]: record for record in records}
    assert by_strategy["direct"]["predicted_duplicate"] is False
    assert by_strategy["fixed"]["predicted_duplicate"] is True
    assert by_strategy["agent"]["predicted_duplicate"] is True
    assert by_strategy["direct"]["tool_calls"] == 1
    assert by_strategy["fixed"]["tool_calls"] == 3
    assert by_strategy["agent"]["tool_calls"] == 2
    assert all("issue-9" not in record["citation_ids"] for record in records)


@pytest.mark.asyncio
async def test_strategy_evaluation_requires_timezone_aware_cutoff():
    case = {"case_id": "bad-time", "cutoff": "2026-02-01T00:00:00", "issue": {"owner": "a", "repo": "b", "number": 1, "title": "Question", "url": "https://github.com/a/b/issues/1"}, "gold": {"category": "unknown", "route": "needs_info", "duplicate": False}}
    with pytest.raises(ValueError, match="UTC offset"):
        await run_strategy_evaluation([case])
