import asyncio
import json

import httpx
import pytest

from issuegate.clues import TechnicalClues
from issuegate.deepseek import DeepSeekClient, ModelResponseError
from issuegate.domain import Evidence, Issue


@pytest.mark.asyncio
async def test_retrieval_call_returns_typed_plan_and_selected_model():
    seen = {}
    content = {"category": "performance", "clues": {"paths": ["src/run.py"], "benchmarks": ["O(n^2)"]}, "evidence_gaps": ["源码实现"], "requested_tools": ["history", "code"], "queries": ["runner performance"]}

    def handler(request):
        seen.update(json.loads(request.content))
        return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(content)}}]})

    issue = Issue(owner="a", repo="b", number=1, title="Slow runner", body="O(n^2)", url="https://github.com/a/b/issues/1")
    plan = await DeepSeekClient("key", model="deepseek-v4-pro", transport=httpx.MockTransport(handler)).plan_retrieval(issue, TechnicalClues())

    assert plan.category == "performance"
    assert plan.requested_tools == ["history", "code"]
    assert seen["model"] == "deepseek-v4-pro"


@pytest.mark.asyncio
@pytest.mark.parametrize("summary", ["修复慢查询", "分页偏移量需要修复。" * 30, "The offset must be applied after deduplication. " * 20], ids=["short", "long-chinese", "long-english"])
async def test_synthesis_is_typed_and_evidence_is_passed(summary):
    content = {
        "decision": {"summary": "修复慢查询", "category": "performance", "disposition": "needs_info", "priority": "P2", "impact_scope": ["大任务"], "evidence_sufficiency": "partial", "evidence_gaps": ["profile"], "rationale": [{"text": "已有基准", "evidence_ids": ["current-1"]}], "maintainer_actions": ["补充 profile"]},
        "maintenance_plan": None,
        "reply_draft": "请补充 profile 数据。",
    }
    seen_text = ""
    content["decision"]["summary"] = summary

    def handler(request):
        nonlocal seen_text
        seen_text = request.content.decode()
        return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(content, ensure_ascii=False)}}]})

    issue = Issue(owner="a", repo="b", number=1, title="Slow", url="https://github.com/a/b/issues/1")
    evidence = [Evidence(id="current-1", kind="current_issue", title="Slow", excerpt="benchmark", url=issue.url)]
    draft = await DeepSeekClient("key", transport=httpx.MockTransport(handler)).synthesize(issue, evidence, [])

    assert draft.decision.priority == "P2"
    assert draft.decision.summary == summary
    assert draft.reply_draft == content["reply_draft"]
    assert "current-1" in seen_text


@pytest.mark.asyncio
async def test_invalid_response_is_controlled_and_does_not_leak_key():
    transport = httpx.MockTransport(lambda request: httpx.Response(200, json={"choices": []}))
    issue = Issue(owner="a", repo="b", number=1, title="Slow", url="https://github.com/a/b/issues/1")
    with pytest.raises(ModelResponseError, match="choices") as caught:
        await DeepSeekClient("super-secret-key", transport=transport).plan_retrieval(issue, TechnicalClues())
    assert "super-secret-key" not in str(caught.value)


def test_model_stage_deadlines_leave_room_for_transient_retries():
    client = DeepSeekClient("key")

    assert client.stage_timeouts["retrieval"] == 90.0
    assert client.stage_timeouts["synthesis"] == 180.0


@pytest.mark.asyncio
async def test_json_stage_timeout_is_recorded_when_outer_deadline_cancels_call():
    class SlowCall(DeepSeekClient):
        async def _call(self, *args, **kwargs):
            await asyncio.sleep(0.03)
            return "{}"

    client = SlowCall("key")
    client.stage_timeouts = {"retrieval": 0.02, "synthesis": 0.02}

    with pytest.raises(ModelResponseError, match="总时限"):
        await client._json_response("system", "user", "synthesis")

    assert client.call_records[-1]["stage"] == "synthesis"
    assert client.call_records[-1]["status"] == "deadline_exceeded"
    assert client.call_records[-1]["deadline_seconds"] == 0.02


@pytest.mark.asyncio
async def test_read_timeout_retries_are_bounded_by_three_attempts():
    calls = []
    def handler(request):
        calls.append(request.extensions["timeout"])
        raise httpx.ReadTimeout("slow", request=request)
    client = DeepSeekClient("key", transport=httpx.MockTransport(handler))
    with pytest.raises(ModelResponseError, match="超时"):
        await client._call("system", "user")
    assert len(calls) == 3
    assert all(call["read"] == 60 for call in calls)
    assert all(call["connect"] == 10 for call in calls)
    assert client.call_records[-1]["attempts"] == 3


@pytest.mark.asyncio
async def test_rate_limit_retry_waits_for_retry_after(monkeypatch):
    delays = []
    calls = 0

    async def record_sleep(delay):
        delays.append(delay)

    def handler(request):
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(429, headers={"Retry-After": "2"})
        return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": "{}"}}]})

    monkeypatch.setattr(asyncio, "sleep", record_sleep)
    client = DeepSeekClient("key", transport=httpx.MockTransport(handler))

    assert await client._call("system", "user", stage="retrieval") == "{}"
    assert calls == 2
    assert delays == [2.0]


@pytest.mark.asyncio
async def test_retrieval_normalizes_common_json_shape_variations():
    content = {
        "category": "performance_issue",
        "clues": {"paths": "src/run.py", "symbols": None},
        "evidence_gaps": "缺少基准",
        "requested_tools": "issues, source_code",
        "queries": {"history": "runner regression", "code": "src/run.py"},
    }
    transport = httpx.MockTransport(lambda request: httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(content)}}]}))
    issue = Issue(owner="a", repo="b", number=2, title="Slow runner", url="https://github.com/a/b/issues/2")

    plan = await DeepSeekClient("key", transport=transport).plan_retrieval(issue, TechnicalClues())

    assert plan.category == "performance"
    assert plan.clues.paths == ["src/run.py"]
    assert plan.clues.symbols == []
    assert plan.evidence_gaps == ["缺少基准"]
    assert plan.requested_tools == ["history", "code"]
    assert plan.queries == ["runner regression", "src/run.py"]


@pytest.mark.asyncio
async def test_retrieval_prompt_contains_exact_json_schema():
    seen = {}
    content = {"category": "question", "clues": {}, "evidence_gaps": [], "requested_tools": ["docs"], "queries": ["SSO"]}
    def handler(request):
        seen.update(json.loads(request.content))
        return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(content)}}]})
    issue = Issue(owner="a", repo="b", number=3, title="SSO?", url="https://github.com/a/b/issues/3")
    await DeepSeekClient("key", transport=httpx.MockTransport(handler)).plan_retrieval(issue, TechnicalClues())
    assert '"requested_tools"' in seen["messages"][0]["content"]
    assert '"missing_bug_fields"' in seen["messages"][0]["content"]


@pytest.mark.asyncio
@pytest.mark.parametrize("model", ["deepseek-flash", "deepseek-v4-pro"])
async def test_model_diagnostics_record_budget_usage_retry_and_response_identity(model):
    requests = []
    def handler(request):
        requests.append(json.loads(request.content))
        if len(requests) == 1:
            return httpx.Response(503)
        return httpx.Response(200, json={
            "model": model, "choices": [{"finish_reason": "stop", "message": {"content": '{"ok":true}', "reasoning_content": "PRIVATE reasoning"}}],
            "usage": {
                "prompt_tokens": 30, "completion_tokens": 80,
                "prompt_cache_hit_tokens": 12, "prompt_cache_miss_tokens": 18,
                "completion_tokens_details": {"reasoning_tokens": 60},
            },
        })
    client = DeepSeekClient("secret-key", model=model, transport=httpx.MockTransport(handler))
    await client._call("system", "user", stage="synthesis")
    assert requests[0]["reasoning_effort"] == "low"
    assert requests[0]["max_tokens"] == 16384
    record = client.call_records[0]
    assert record["attempts"] == 2
    assert record["requested_model"] == record["returned_model"] == model
    assert record["reasoning_tokens"] == 60
    assert record["prompt_cache_hit_tokens"] == 12
    assert record["prompt_cache_miss_tokens"] == 18
    assert record["requested_at"].endswith("+00:00")
    assert record["finish_reason"] == "stop"
    assert len(record["input_sha256"]) == 64
    assert "secret-key" not in json.dumps(record)
    assert "PRIVATE" not in json.dumps(record)


@pytest.mark.asyncio
async def test_http_error_records_only_safe_provider_metadata():
    response_body = {
        "error": {
            "type": "invalid_request_error",
            "code": "unsupported_parameter",
            "message": "PRIVATE issue text and secret-key",
        },
    }
    client = DeepSeekClient(
        "secret-key",
        model="deepseek-v4-pro",
        transport=httpx.MockTransport(lambda request: httpx.Response(400, json=response_body)),
    )

    with pytest.raises(ModelResponseError, match="HTTP 400"):
        await client._call("private system prompt", "PRIVATE issue text", stage="synthesis")

    assert client.call_records[-1]["status"] == "http_error"
    assert client.call_records[-1]["http_status"] == 400
    assert client.call_records[-1]["api_error_type"] == "invalid_request_error"
    assert client.call_records[-1]["api_error_code"] == "unsupported_parameter"
    serialized = json.dumps(client.call_records)
    assert "secret-key" not in serialized
    assert "PRIVATE issue text" not in serialized
    assert "private system prompt" not in serialized


@pytest.mark.asyncio
async def test_failed_call_does_not_overwrite_previous_success_record():
    responses = iter([
        httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": "{}"}}]}),
        httpx.Response(200, json={"choices": []}),
    ])
    client = DeepSeekClient("key", transport=httpx.MockTransport(lambda request: next(responses)))

    await client._call("system", "first request", stage="retrieval")
    with pytest.raises(ModelResponseError, match="choices"):
        await client._call("system", "second request", stage="retrieval")

    assert len(client.call_records) == 2
    assert client.call_records[0]["output_chars"] == 2
    assert "status" not in client.call_records[0]
    assert client.call_records[1]["status"] == "invalid_response"


@pytest.mark.asyncio
async def test_failed_call_does_not_overwrite_previous_success_record():
    calls = 0

    def handler(request):
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(503)
        if calls == 2:
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": "{}"}}]})
        return httpx.Response(200, json={"choices": []})

    client = DeepSeekClient("key", transport=httpx.MockTransport(handler))

    await client._call("system", "first request", stage="retrieval")
    with pytest.raises(ModelResponseError, match="choices"):
        await client._call("system", "second request", stage="retrieval")

    assert len(client.call_records) == 2
    assert client.call_records[0]["output_chars"] == 2
    assert "status" not in client.call_records[0]
    assert client.call_records[1]["status"] == "invalid_response"


@pytest.mark.asyncio
async def test_truncated_response_is_not_accepted_even_when_json_parses():
    client = DeepSeekClient("key", transport=httpx.MockTransport(lambda r: httpx.Response(200, json={
        "choices": [{"finish_reason": "length", "message": {"content": '{"category":"bug"}'}}],
    })))
    with pytest.raises(ModelResponseError, match="截断"):
        await client.plan_retrieval(Issue(owner="a", repo="b", number=1, title="Bug", url="https://github.com/a/b/issues/1"), TechnicalClues())

@pytest.mark.asyncio
@pytest.mark.parametrize('model', ['deepseek-flash', 'deepseek-v4-pro'])
async def test_interactive_stages_use_explicit_thinking_policy_without_switching_model(model):
    requests = []
    def handler(request):
        requests.append(json.loads(request.content))
        return httpx.Response(200, json={'model':model, 'choices':[{'finish_reason':'stop','message':{'content':'{}'}}]})
    client = DeepSeekClient('secret', model=model, transport=httpx.MockTransport(handler))
    await client._call('system', 'user', stage='retrieval')
    await client._call('system', 'user', stage='synthesis')
    assert [body['model'] for body in requests] == [model, model]
    assert requests[0]['thinking'] == {'type':'disabled'}
    assert 'reasoning_effort' not in requests[0]
    assert requests[1]['thinking'] == {'type':'enabled'}
    assert requests[1]['reasoning_effort'] == 'low'
    assert requests[1]['max_tokens'] >= 16000
    assert 'temperature' not in requests[1]
    assert client.call_records[0]['thinking'] == 'disabled'
    assert client.call_records[1]['thinking'] == 'enabled'


@pytest.mark.asyncio
async def test_stage_deadline_cancels_keepalive_bytes_without_retry():
    import asyncio
    closed = []
    requests = []
    class KeepAlive(httpx.AsyncByteStream):
        async def __aiter__(self):
            for _ in range(15):
                await asyncio.sleep(0.005)
                yield b'\n'
            yield b'{"choices":[{"message":{"content":"{}"}}]}'
        async def aclose(self):
            closed.append(True)
    def handler(request):
        requests.append(request)
        return httpx.Response(200, stream=KeepAlive())
    client = DeepSeekClient('secret', transport=httpx.MockTransport(handler))
    client.stage_timeouts = {'retrieval':0.02, 'synthesis':0.02}
    with pytest.raises(ModelResponseError, match='总时限'):
        await client._call('system','user')
    assert len(requests) == 1
    assert closed
    assert client.call_records[-1]['status'] == 'deadline_exceeded'
    assert client.call_records[-1]['requested_at'].endswith('+00:00')
    assert 'secret' not in json.dumps(client.call_records)


@pytest.mark.asyncio
async def test_stage_deadline_includes_previous_retry_time():
    import asyncio
    requests = []
    async def handler(request):
        requests.append(request)
        await asyncio.sleep(0.08 if len(requests) == 1 else 0.3)
        if len(requests) == 1:
            return httpx.Response(503)
        return httpx.Response(200, json={'choices':[{'message':{'content':'{}'}}]})
    client = DeepSeekClient('secret', transport=httpx.MockTransport(handler))
    client.stage_timeouts = {'retrieval':0.5, 'synthesis':0.5}
    with pytest.raises(ModelResponseError, match='总时限'):
        await client._call('system','user')
    assert len(requests) == 2
    assert client.call_records[-1]['attempts'] == 2

@pytest.mark.asyncio
@pytest.mark.parametrize('wrapper', ['bom', 'fence', 'retry', 'control', 'empty'])
async def test_synthesis_recovers_format_errors_without_changing_model(wrapper):
    document = {'decision':{'summary':'Review', 'category':'bug','disposition':'needs_info','priority':'P2','evidence_sufficiency':'partial'},'maintenance_plan':None,'reply_draft':'Check\nversion'}
    valid=json.dumps(document)
    variants={'bom':'\ufeff'+valid,'fence':'```JSON\n'+valid+'\n```','retry':valid[:-3],'control':valid.replace('Check\\nversion','Check\nversion'),'empty':'   '}
    seen=[]
    def handler(request):
        seen.append(json.loads(request.content))
        content=variants[wrapper] if len(seen)==1 else valid
        return httpx.Response(200,json={'choices':[{'finish_reason':'stop','message':{'content':content}}]})
    client=DeepSeekClient('secret',model='deepseek-flash',transport=httpx.MockTransport(handler))
    issue=Issue(owner='a',repo='b',number=1,title='Bug',url='https://github.com/a/b/issues/1')
    result=await client.synthesize(issue,[],[])
    assert result.reply_draft=='Check\nversion'
    assert len(seen)==(2 if wrapper in {'retry','empty'} else 1)
    assert all(x['model']=='deepseek-flash' for x in seen)
    assert all(x['messages'][1]['content']==seen[0]['messages'][1]['content'] for x in seen)
    if wrapper in {'retry','empty'}:
        assert '上次输出未通过 JSON 语法解析' in seen[1]['messages'][0]['content']


@pytest.mark.asyncio
async def test_invalid_json_retry_is_bounded_and_diagnostic_is_content_free():
    calls=[]
    def handler(request):
        calls.append(request)
        return httpx.Response(200,json={'choices':[{'message':{'content':'{"PRIVATE_TEXT":'}}]})
    client=DeepSeekClient('secret',transport=httpx.MockTransport(handler))
    issue=Issue(owner='a',repo='b',number=1,title='Bug',url='https://github.com/a/b/issues/1')
    with pytest.raises(ModelResponseError) as caught:
        await client.synthesize(issue,[],[])
    assert len(calls)==2
    assert 'PRIVATE_TEXT' not in str(caught.value)
    assert 'PRIVATE_TEXT' not in json.dumps(client.call_records)
    assert client.call_records[-1]['parse_error']['line']==1
    assert client.call_records[-1]['parse_error']['column']>0


@pytest.mark.asyncio
async def test_json_format_recovery_does_not_fill_missing_decision():
    seen=[]
    def handler(request):
        seen.append(request)
        return httpx.Response(200,json={'choices':[{'message':{'content':'{}'}}]})
    client=DeepSeekClient('secret',transport=httpx.MockTransport(handler))
    issue=Issue(owner='a',repo='b',number=1,title='Bug',url='https://github.com/a/b/issues/1')
    with pytest.raises(ModelResponseError,match='decision'):
        await client.synthesize(issue,[],[])
    assert len(seen)==2
    assert "上次输出未通过 Schema 校验" in json.loads(seen[1].content)["messages"][0]["content"]

@pytest.mark.asyncio
async def test_json_regeneration_uses_remaining_stage_budget():
    import asyncio
    class SlowGeneration(DeepSeekClient):
        calls = 0
        async def _call(self, *args, **kwargs):
            self.calls += 1
            await asyncio.sleep(0.08 if self.calls == 1 else 0.3)
            return '{' if self.calls == 1 else '{}'
    client=SlowGeneration('secret')
    client.stage_timeouts={'synthesis':0.25}
    with pytest.raises(ModelResponseError,match='总时限'):
        await client._json_response('system','user','synthesis')
    assert client.calls==2


@pytest.mark.asyncio
async def test_synthesis_retries_schema_invalid_response_with_remaining_budget():
    responses = [
        {"decision": {"summary": "仅有摘要"}},
        {
            "decision": {
                "summary": "证据不足",
                "category": "feature",
                "disposition": "needs_info",
                "priority": "P3",
                "evidence_sufficiency": "insufficient",
                "evidence_gaps": ["具体场景"],
                "rationale": [],
                "maintainer_actions": ["补充信息"],
            },
            "maintenance_plan": None,
            "reply_draft": "请补充具体场景。",
        },
    ]
    requests = []

    def handler(request):
        requests.append(json.loads(request.content))
        return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(responses[len(requests) - 1], ensure_ascii=False)}}]})

    client = DeepSeekClient("secret", transport=httpx.MockTransport(handler))
    issue = Issue(owner="a", repo="b", number=1, title="Feature", url="https://github.com/a/b/issues/1")
    draft = await client.synthesize(issue, [], [])

    assert draft.reply_draft == "请补充具体场景。"
    assert len(requests) == 2
    assert "上次输出未通过 Schema 校验" in requests[1]["messages"][0]["content"]
