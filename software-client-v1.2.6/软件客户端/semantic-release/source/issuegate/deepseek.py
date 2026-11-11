from __future__ import annotations

import json
import asyncio
import logging
import re
import hashlib
import time
from datetime import datetime, timezone
from typing import Callable, Literal

import httpx
from pydantic import BaseModel, Field, ValidationError

from issuegate.clues import TechnicalClues
from issuegate.domain import Evidence, Issue, MaintainerDecision, MaintenancePlan
from issuegate.llm import ModelInvocationError


logger = logging.getLogger(__name__)


class ModelResponseError(ModelInvocationError):
    """A sanitized DeepSeek boundary failure."""


class ModelSchemaError(ModelResponseError):
    """The model returned JSON, but it did not satisfy the requested schema."""


class RetrievalPlan(BaseModel):
    category: Literal["bug", "performance", "feature", "question", "documentation", "test_flake", "unknown"]
    clues: TechnicalClues = Field(default_factory=TechnicalClues)
    evidence_gaps: list[str] = Field(default_factory=list)
    requested_tools: list[Literal["history", "discussion", "docs", "code"]] = Field(default_factory=list)
    queries: list[str] = Field(default_factory=list)
    needs_retrieval: bool = True
    retrieval_methods: list[Literal["bm25", "vector", "hybrid"]] = Field(default_factory=list)


class SynthesisDraft(BaseModel):
    decision: MaintainerDecision
    maintenance_plan: MaintenancePlan | None = None
    reply_draft: str


PLAN_PROMPT = """你是 GitHub Issue 检索规划器。提取已存在的技术线索和真正影响受理的证据缺口。
只输出 JSON。不得给出最终受理结论。requested_tools 只能使用 history、discussion、docs、code。
Bug、性能和测试故障优先使用历史 Issue 与 Issue 明确提及的源码；功能建议不要要求 Bug 模板字段。
needs_retrieval 为 false 时表示无需检索可直接合成；否则为每个 requested_tools 条目在 retrieval_methods 里给出检索方式：
hybrid（默认，BM25+语义融合）、bm25（仅关键词，适合精确路径/符号/版本）、vector（仅语义，适合同义改写或跨语言）。
retrieval_methods 长度应与 requested_tools 一致；不给时默认全部 hybrid。"""

SYNTHESIS_PROMPT = """你是开源项目维护决策助手。只依据输入 Evidence ID 输出 JSON。
将摘要与具体方案分开：decision.summary 简述结论，不能用它替代详细分析。
维护方案必须让接手开发者能开始工作：problem_mechanism 说明入口→共享函数→出错分支→现象；
recommended_approach 说明修改前后的行为和为何选择该方案；implementation_steps 每步写修改对象、操作与验证；
test_plan 按独立场景列输入、前置条件和预期断言，覆盖已证实相关的同步/异步与边界情况；
acceptance_criteria 给可观察的通过条件，coding_agent_packet 组织目标、证据、修改范围、不改范围与验证任务，引用前文即可，避免复制整篇方案。
详细程度以可执行性为准，不用重复措辞凑长度；简单问题不强行增加步骤数量。
结合真实代码说明调用链、数据处理顺序、边界条件和潜在反例；没有检索到的测试路径只说明待定位，不虚构文件。
若材料足够，交付推荐方案与取舍、实现步骤、测试与验收、风险、任务包；材料不足则明确尚不能回答的部分。
使用中文输出解释、步骤与建议，代码标识符保持原文。
你提供审核建议，不代表维护者批准、分配 Issue 或承诺合并 PR。
区分报告者陈述、源码核验事实和待验证假设。当前工具只读取资料，没有执行代码或测试；不得将报告者的复现陈述写成你已复现、已运行测试或已验证修复。检索未命中属于工具证据缺口，先建议维护者继续定位，不能一律要求提交者补充。
核对同步与异步是否委托共同实现；修改方案需包含真实代码位置、修改步骤、边界测试及验收标准。
decision、maintainer_actions、reply_draft 必须与最终 disposition 一致；needs_info 时不得宣称根因已确认或要求立即提交已批准方案。
evidence_sufficiency 必须与 disposition 严格一致：disposition=ready_for_coding 时 evidence_sufficiency 只能是 sufficient；evidence_sufficiency 为 partial 或 insufficient 时 disposition 只能是 needs_info 或 docs_help，且不得给 maintenance_plan。不要为了显得有帮助而强行给出 implementation plan——证据不足时明确说明尚不能实施，并给出 request_more_info 或继续定位建议。
输出 decision、maintenance_plan、reply_draft。事实必须有 evidence_ids；根因必须标记为 hypothesis 并给出验证方法。
只有证据支持进入开发且存在真实 code Evidence 时才能给 maintenance_plan，否则设为 null。不得虚构路径、提交或已经完成的修改。"""


class DeepSeekClient:
    def __init__(self, api_key: str, model: str = "deepseek-flash", base_url: str = "https://api.deepseek.com", transport: httpx.AsyncBaseTransport | None = None):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.transport = transport
        self.call_records: list[dict[str, object]] = []
        self.stage_timeouts = {"retrieval": 90.0, "synthesis": 180.0}

    async def plan_retrieval(self, issue: Issue, clues: TechnicalClues) -> RetrievalPlan:
        prompt = self._prompt_with_schema(PLAN_PROMPT, RetrievalPlan)
        payload = await self._json_response(prompt, json.dumps({"issue": issue.model_dump(mode="json"), "rule_clues": clues.model_dump()}, ensure_ascii=False), stage="retrieval")
        try:
            payload = self._normalize_retrieval(payload)
            return RetrievalPlan.model_validate(payload)
        except (ValidationError, ValueError, TypeError, json.JSONDecodeError) as exc:
            raise ModelResponseError(f"DeepSeek retrieval JSON schema invalid: {self._safe_error_summary(exc)}") from exc

    async def synthesize(self, issue: Issue, evidence: list[Evidence], tool_records: list[dict[str, object]]) -> SynthesisDraft:
        payload = {
            "issue": issue.model_dump(mode="json"),
            "evidence": [item.model_dump(mode="json") for item in evidence],
            "tool_records": tool_records,
        }
        parsed = await self._json_response(
            self._prompt_with_schema(SYNTHESIS_PROMPT, SynthesisDraft),
            json.dumps(payload, ensure_ascii=False),
            stage="synthesis",
            validator=SynthesisDraft.model_validate,
        )
        try:
            return SynthesisDraft.model_validate(parsed)
        except ValidationError as exc:
            raise ModelSchemaError(f"DeepSeek synthesis JSON schema invalid: {self._safe_error_summary(exc)}") from exc

    async def _json_response(
        self,
        prompt: str,
        user_content: str,
        stage: str,
        validator: Callable[[object], object] | None = None,
    ) -> object:
        # One regeneration shares the original stage deadline, not a fresh budget.
        stage_started = time.perf_counter()
        stage_requested_at = datetime.now(timezone.utc).isoformat()
        first_stage_record = len(self.call_records)
        deadline = time.perf_counter() + self.stage_timeouts[stage]
        for generation in range(2):
            remaining = deadline - time.perf_counter()
            if remaining <= 0:
                self._record_outer_deadline(stage, stage_started, stage_requested_at, first_stage_record)
                raise ModelResponseError("模型结构化生成超过阶段总时限，请稍后重试")
            try:
                content = await asyncio.wait_for(self._call(prompt, user_content, stage=stage), remaining)
            except asyncio.TimeoutError as exc:
                self._record_outer_deadline(stage, stage_started, stage_requested_at, first_stage_record)
                raise ModelResponseError("模型结构化生成超过阶段总时限，请稍后重试") from exc
            text = content.strip().lstrip("\ufeff").strip()
            fence = re.fullmatch(r"```(?:json)?\s*\n?([\s\S]*?)\s*```", text, flags=re.IGNORECASE)
            if fence:
                text = fence.group(1).strip()
            try:
                # strict=False only tolerates literal control characters inside strings.
                # It does not invent braces, quotes, fields, or evidence.
                parsed = json.loads(text, strict=False)
                if self.call_records:
                    self.call_records[-1]["json_generation"] = generation + 1
                    self.call_records[-1]["parse_status"] = "ok"
                if validator is not None:
                    try:
                        validator(parsed)
                    except ValidationError as exc:
                        diagnostic = self._safe_error_summary(exc)
                        if self.call_records:
                            self.call_records[-1].update({"parse_status": "schema_invalid", "schema_error": diagnostic})
                        logger.warning(
                            "Model JSON schema validation failed: model=%s stage=%s generation=%d error=%s",
                            self.model,
                            stage,
                            generation + 1,
                            diagnostic,
                        )
                        if generation == 1:
                            label = "维护方案" if stage == "synthesis" else "检索规划"
                            raise ModelSchemaError(f"DeepSeek {label} JSON schema invalid: {diagnostic}") from exc
                        prompt += "\n上次输出未通过 Schema 校验。请输出完整 JSON，必须包含所有必填字段；不要省略 decision、reply_draft 或其他必填字段。保持原 Schema 与证据要求。"
                        continue
                return parsed
            except json.JSONDecodeError as exc:
                diagnostic = {"line": exc.lineno, "column": exc.colno, "position": exc.pos}
                if self.call_records:
                    self.call_records[-1].update({"json_generation": generation + 1, "parse_status": "invalid_json", "parse_error": diagnostic})
                logger.warning("Model JSON parse failed: model=%s stage=%s generation=%d chars=%d line=%d column=%d", self.model, stage, generation + 1, len(text), exc.lineno, exc.colno)
                if generation == 1:
                    label = "维护方案" if stage == "synthesis" else "检索规划"
                    raise ModelResponseError(f"模型返回的{label}格式有误，自动重试后仍无法解析（第 {exc.lineno} 行，第 {exc.colno} 列）。请稍后重试。") from exc
                prompt += "\n上次输出未通过 JSON 语法解析。请基于原始输入重新输出一个完整 JSON 对象；正确转义引号、反斜杠和换行，不加代码块或解释。保持原 Schema 与证据要求。"
        raise ModelResponseError("模型结构化生成失败")

    def _record_outer_deadline(
        self,
        stage: str,
        started: float,
        requested_at: str,
        first_stage_record: int,
    ) -> None:
        stage_records = [record for record in self.call_records[first_stage_record:] if record.get("stage") == stage]
        if stage_records and stage_records[-1].get("status") == "deadline_exceeded":
            return
        self.call_records.append({
            "stage": stage,
            "requested_model": self.model,
            "status": "deadline_exceeded",
            "requested_at": requested_at,
            "elapsed_ms": int((time.perf_counter() - started) * 1000),
            "deadline_seconds": self.stage_timeouts[stage],
        })

    @staticmethod
    def _prompt_with_schema(prompt: str, model: type[BaseModel]) -> str:
        schema = json.dumps(model.model_json_schema(), ensure_ascii=False, separators=(",", ":"))
        return f"{prompt}\n必须严格符合以下 JSON Schema；缺少的数组字段输出 []，仅允许 Schema 明确允许的字段为 null；不要输出 Markdown 或额外说明。字符串中的双引号、反斜杠和换行必须按 JSON 规则转义：\n{schema}"

    @staticmethod
    def _safe_error_summary(exc: Exception) -> str:
        if isinstance(exc, ValidationError):
            details = []
            for error in exc.errors(include_input=False, include_url=False)[:3]:
                location = ".".join(str(part) for part in error.get("loc", ())) or "root"
                details.append(f"{location}({error.get('type', 'invalid')})")
            return "、".join(details) or "字段校验失败"
        if isinstance(exc, json.JSONDecodeError):
            return "返回内容不是有效 JSON 对象"
        return "返回对象结构不正确"

    @staticmethod
    def _as_string_list(value: object, *, split: bool = False) -> list[str]:
        if value is None:
            return []
        if isinstance(value, dict):
            value = list(value.values())
        elif isinstance(value, str):
            value = re.split(r"[,，]", value) if split else [value]
        if not isinstance(value, list):
            return []
        return list(dict.fromkeys(str(item).strip() for item in value if item is not None and str(item).strip()))

    @classmethod
    def _normalize_retrieval(cls, payload: object) -> dict[str, object]:
        if not isinstance(payload, dict):
            raise ValueError("retrieval response must be an object")
        normalized = dict(payload)
        category = str(normalized.get("category", "unknown")).strip().lower().replace("-", "_").replace(" ", "_")
        normalized["category"] = {
            "performance_issue": "performance", "perf": "performance",
            "feature_request": "feature", "docs": "documentation",
            "test_flake_issue": "test_flake", "flaky_test": "test_flake",
        }.get(category, category)
        raw_clues = normalized.get("clues")
        clues = dict(raw_clues) if isinstance(raw_clues, dict) else {}
        for name in TechnicalClues.model_fields:
            clues[name] = cls._as_string_list(clues.get(name))
        normalized["clues"] = clues
        normalized["evidence_gaps"] = cls._as_string_list(normalized.get("evidence_gaps"))
        tools = cls._as_string_list(normalized.get("requested_tools"), split=True)
        aliases = {"issues": "history", "issue": "history", "historical_issues": "history", "comments": "discussion", "documents": "docs", "documentation": "docs", "source": "code", "source_code": "code"}
        normalized["requested_tools"] = list(dict.fromkeys(aliases.get(tool.lower().replace(" ", "_"), tool.lower().replace(" ", "_")) for tool in tools))
        normalized["queries"] = cls._as_string_list(normalized.get("queries"))
        methods = cls._as_string_list(normalized.get("retrieval_methods"), split=True)
        normalized["retrieval_methods"] = [m if m in {"bm25", "vector", "hybrid"} else "hybrid" for m in methods]
        needs_retrieval = normalized.get("needs_retrieval", True)
        if isinstance(needs_retrieval, str):
            needs_retrieval = needs_retrieval.strip().lower() not in {"false", "0", "no", "off"}
        normalized["needs_retrieval"] = bool(needs_retrieval)
        return normalized

    async def _call(self, system_prompt: str, user_content: str, stage: str = "synthesis") -> str:
        if stage not in self.stage_timeouts:
            raise ValueError("Unknown model stage")
        started = time.perf_counter()
        requested_at = datetime.now(timezone.utc).isoformat()
        attempt_state = {"attempts": 0}
        try:
            return await asyncio.wait_for(
                self._request(system_prompt, user_content, stage, attempt_state),
                timeout=self.stage_timeouts[stage],
            )
        except asyncio.TimeoutError as exc:
            self.call_records.append({
                "stage": stage, "requested_model": self.model,
                "status": "deadline_exceeded", "attempts": attempt_state["attempts"],
                "requested_at": requested_at,
                "elapsed_ms": int((time.perf_counter() - started) * 1000),
                "deadline_seconds": self.stage_timeouts[stage],
            })
            label = "检索规划" if stage == "retrieval" else "方案生成"
            raise ModelResponseError(
                f"DeepSeek {label}超过 {self.stage_timeouts[stage]:g} 秒总时限，已终止本次调用；请稍后重试"
            ) from exc

    async def _request(self, system_prompt: str, user_content: str, stage: str, attempt_state: dict[str, int]) -> str:
        body = {
            "model": self.model,
            "thinking": {"type": "disabled" if stage == "retrieval" else "enabled"},
            "max_tokens": 4096 if stage == "retrieval" else 16384,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content},
            ],
        }
        if stage == "synthesis":
            body["reasoning_effort"] = "low"
        else:
            body["temperature"] = 0.1
        last_error: Exception | None = None
        started = time.perf_counter()
        first_request_record = len(self.call_records)
        requested_at = datetime.now(timezone.utc).isoformat()
        timeout = httpx.Timeout(connect=10, read=60, write=30, pool=10)
        async with httpx.AsyncClient(base_url=self.base_url, headers={"Authorization": f"Bearer {self.api_key}"}, timeout=timeout, transport=self.transport) as client:
            for attempt in range(3):
                attempt_state["attempts"] = attempt + 1
                try:
                    requested_at = datetime.now(timezone.utc).isoformat()
                    response = await client.post("/chat/completions", json=body)
                    response.raise_for_status()
                    payload = response.json()
                    choices = payload.get("choices") if isinstance(payload, dict) else None
                    if not isinstance(choices, list) or not choices:
                        raise ModelResponseError("DeepSeek response missing choices")
                    choice = choices[0] if isinstance(choices[0], dict) else {}
                    message = choice.get("message")
                    content = message.get("content") if isinstance(message, dict) else None
                    usage = payload.get("usage") if isinstance(payload.get("usage"), dict) else {}
                    details = usage.get("completion_tokens_details") or {}
                    record = {
                        "stage": stage, "requested_model": self.model,
                        "returned_model": payload.get("model"), "attempts": attempt + 1,
                        "requested_at": requested_at,
                        "elapsed_ms": int((time.perf_counter() - started) * 1000),
                        "finish_reason": choice.get("finish_reason"),
                        "prompt_tokens": usage.get("prompt_tokens"),
                        "prompt_cache_hit_tokens": usage.get("prompt_cache_hit_tokens"),
                        "prompt_cache_miss_tokens": usage.get("prompt_cache_miss_tokens"),
                        "completion_tokens": usage.get("completion_tokens"),
                        "reasoning_tokens": details.get("reasoning_tokens") if isinstance(details, dict) else None,
                        "output_chars": len(content) if isinstance(content, str) else 0,
                        "thinking": body["thinking"]["type"],
                        "reasoning_effort": body.get("reasoning_effort"), "max_tokens": body["max_tokens"],
                        "deadline_seconds": self.stage_timeouts[stage],
                        "input_sha256": hashlib.sha256(json.dumps(body["messages"], ensure_ascii=False).encode()).hexdigest(),
                    }
                    self.call_records.append(record)
                    if choice.get("finish_reason") == "length":
                        raise ModelResponseError("DeepSeek 输出达到 token 上限而被截断，未作为完整方案返回")
                    if choice.get("finish_reason") not in (None, "stop"):
                        raise ModelResponseError("DeepSeek 未正常完成文本生成")
                    if not isinstance(content, str):
                        raise ModelResponseError("DeepSeek response content is empty")
                    return content.strip()
                except (httpx.HTTPError, ValueError, TypeError, ModelResponseError) as exc:
                    last_error = exc
                    if isinstance(exc, httpx.HTTPStatusError):
                        status = exc.response.status_code
                        retryable = status in {408, 425, 429} or status >= 500
                    else:
                        retryable = isinstance(exc, (httpx.TimeoutException, httpx.NetworkError, ValueError))
                    if attempt < 2 and retryable:
                        delay = self._retry_delay_seconds(attempt, exc)
                        if delay > 0:
                            await asyncio.sleep(delay)
                        continue
                    break
        if last_error is not None:
            self._record_request_failure(
                stage, started, requested_at, attempt_state["attempts"], last_error, first_request_record
            )
        if isinstance(last_error, ModelResponseError):
            raise last_error
        if isinstance(last_error, httpx.ReadTimeout):
            raise ModelResponseError("DeepSeek 模型响应等待超过 60 秒，调用超时，请稍后重试") from last_error
        if isinstance(last_error, httpx.HTTPStatusError):
            metadata = self._safe_provider_error_metadata(last_error.response)
            detail = metadata.get("api_error_code") or metadata.get("api_error_type")
            suffix = f" ({detail})" if detail else ""
            raise ModelResponseError(f"DeepSeek HTTP {last_error.response.status_code}{suffix}") from last_error
        raise ModelResponseError("DeepSeek request failed") from last_error

    @staticmethod
    def _retry_delay_seconds(attempt: int, error: Exception) -> float:
        if isinstance(error, httpx.HTTPStatusError) and error.response.status_code == 429:
            retry_after = error.response.headers.get("retry-after")
            if retry_after is not None:
                try:
                    return max(0.0, min(float(retry_after), 10.0))
                except ValueError:
                    pass
        return min(2.0, 0.25 * (2 ** attempt))

    def _record_request_failure(
        self,
        stage: str,
        started: float,
        requested_at: str,
        attempts: int,
        error: Exception,
        first_request_record: int,
    ) -> None:
        if isinstance(error, httpx.HTTPStatusError):
            status = "http_error"
            record: dict[str, object] = {"http_status": error.response.status_code}
            record.update(self._safe_provider_error_metadata(error.response))
        elif isinstance(error, httpx.ReadTimeout):
            status = "read_timeout"
            record = {}
        elif isinstance(error, httpx.TimeoutException):
            status = "network_timeout"
            record = {}
        elif isinstance(error, ModelResponseError):
            status = "invalid_response"
            message = str(error)
            record = {
                "failure_reason": "output_truncated" if "截断" in message else "invalid_model_response",
            }
        else:
            status = "request_error"
            record = {"error_type": type(error).__name__}

        current = self.call_records[-1] if len(self.call_records) > first_request_record else None
        if (
            isinstance(error, ModelResponseError)
            and current is not None
            and current.get("stage") == stage
            and current.get("attempts") == attempts
            and current.get("requested_at") == requested_at
        ):
            current.update({"status": status, **record})
            return

        self.call_records.append({
            "stage": stage,
            "requested_model": self.model,
            "status": status,
            "attempts": attempts,
            "requested_at": requested_at,
            "elapsed_ms": int((time.perf_counter() - started) * 1000),
            **record,
        })

    @staticmethod
    def _safe_provider_error_metadata(response: httpx.Response) -> dict[str, object]:
        try:
            payload = response.json()
        except (ValueError, TypeError):
            return {}
        error = payload.get("error") if isinstance(payload, dict) else None
        if not isinstance(error, dict):
            return {}
        metadata: dict[str, object] = {}
        for source_key in ("type", "code"):
            value = error.get(source_key)
            if isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_.:-]{1,80}", value):
                metadata[f"api_error_{source_key}"] = value
        return metadata
