import pytest

from issuegate.real_evaluation import select_subset, summarize, failure_category


def test_sampling_is_order_independent_and_stratified():
    cases = [{"case_id":f"{kind}-{i}", "case_type":kind} for kind in ("dup", "needsinfo", "question", "feature", "hardneg") for i in range(8)]
    assert select_subset(cases) == select_subset(list(reversed(cases)))
    assert len(select_subset(cases)) == 20


def test_summary_keeps_unmeasured_human_quality_and_missing_usage_unknown():
    rows = [dict(strategy="D-real", ok=True, latency_ms=100, route_correct=True, tool_calls=3, replans=1, early_stop=False, input_tokens=None, output_tokens=None, guardrail_downgrades=0, citation_ids_valid=True),
            dict(strategy="D-real", ok=False, latency_ms=200, route_correct=False, tool_calls=0, replans=0, early_stop=False, input_tokens=10, output_tokens=5, guardrail_downgrades=0, citation_ids_valid=None)]
    result = summarize(rows)["D-real"]
    assert result["route_accuracy"] == .5
    assert result["task_success_rate"] == "NOT_MEASURED"
    assert result["evidence_support_rate"] == "NOT_MEASURED"
    assert result["cost_per_issue"] == "NOT_MEASURED"
    assert result["input_tokens"] == "NOT_MEASURED"
    assert result["p95_latency_ms"] == 200


@pytest.mark.parametrize("message,expected", [
    ("DeepSeek HTTP 401", "Provider/API Failure"),
    ("DeepSeek retrieval JSON schema invalid", "Planning Failure"),
    ("DeepSeek synthesis JSON schema invalid", "Synthesis Failure"),
    ("requested_tools invalid", "Tool Selection Failure"),
])
def test_failure_taxonomy(message, expected):
    assert failure_category(message) == expected


@pytest.mark.asyncio
async def test_real_arm_uses_deepseek_http_planner_and_synthesizer(tmp_path, monkeypatch):
    import json
    import httpx
    from issuegate import real_evaluation as module
    from issuegate.deepseek import DeepSeekClient
    from issuegate.embedding import HashEmbeddingProvider
    sent = []
    def respond(request):
        body = json.loads(request.content)
        sent.append(body)
        if "requested_tools" in body["messages"][0]["content"]:
            payload = {"category":"bug", "needs_retrieval":True, "requested_tools":["history"], "queries":["crash"]}
        else:
            payload = {"decision":{"summary":"需要源码", "category":"bug", "disposition":"needs_info", "priority":"P2", "evidence_sufficiency":"insufficient"}, "reply_draft":"请补充复现信息"}
        return httpx.Response(200, json={"model":"test-provider", "choices":[{"finish_reason":"stop", "message":{"content":json.dumps(payload)}}], "usage":{"prompt_tokens":10,"completion_tokens":5}})
    monkeypatch.setattr(module, "BgeM3EmbeddingProvider", HashEmbeddingProvider)
    monkeypatch.setattr(module.tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(module, "DeepSeekClient", lambda key, **kw: DeepSeekClient(key, transport=httpx.MockTransport(respond), **kw))
    case = {"case_id":"test", "case_type":"needsinfo", "issue":{"owner":"a","repo":"b","number":1,"title":"crash","url":"https://github.com/a/b/issues/1"}, "cutoff":"2026-01-01T00:00:00Z", "gold":{"route":"needs_info"}}
    rows = await module.run([case], tmp_path, "test-only", "test-provider", "https://api.deepseek.com")
    real = next(r for r in rows if r["strategy"] == "D-real")
    assert real["ok"]
    assert len(sent) == 2
    assert real["input_tokens"] == 20
    assert real["output_tokens"] == 10
    assert real["result"]["model_used"] == "test-provider"
    assert real["result"]["tool_calls"] >= 2
