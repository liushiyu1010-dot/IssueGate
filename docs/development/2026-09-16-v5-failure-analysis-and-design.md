# V5 Agent Failure Analysis & Design

Agent: Claude Code
Date: 2026-09-16
Basis: `artifacts/v4-real-run-01/`（20-case D-real 逐条 + 全量摘要），`agentic.py`、`agent.py`、`guardrails.py` 源码。

## 0. 结论摘要（先给结论）

V4 D-real 的真实失败不是「Agent 太笨」，而是**证据充分性判断过弱**：

- `evaluate_evidence` 用 `sufficient = any(checks)` —— 对 feature 类别，只要「历史 issue 或 文档」任意一项相似度达标，就判 `sufficient_evidence` 并停止，**从不检查是否有真实 code evidence**。
- 因此 `rw-feature-32076` 在 `evidence_sufficiency=partial`（模型自己也承认证据不足）的情况下，仍然走到了 `ready_for_coding` 并生成完整 implementation plan —— 这是唯一的 over-development case，且根因可定位到这一处。
- guardrail 的 `ready_for_coding` 准入只检查「有没有 plan / test / acceptance」的**结构**，不检查「根因是否被真实 code evidence 支撑」。模型把 root cause 标成 `hypothesis` 了，guardrail 仍然放行。

V5 的第一优先级不是换模型、不是加 Agent 数量，而是**把「证据是否足以编码」这个判断做对**。

## 1. 逐 case 分类

### 1.1 做对的（Agent 正确承认证据不足，未编造方案）—— 13/20

| case | 类型 | 为什么对 |
|---|---|---|
| rw-dup-49173/48777/1447/57690 | dup | 诚实 `needs_info`，明确「尚不能确认根因」，未给出虚假修复 |
| rw-needsinfo-64604/61218/61110/61310 | needsinfo | 诚实 `needs_info`，点出证据缺口（traceback/源码位置） |
| rw-question-10722/10998 | question | `needs_info`，10722 指出正文截断、10998 指出是兼容性语义决策 |
| rw-hardneg-30938 | hardneg | 承认未取到 `_partial_dependence_brute` 函数体，诚实 `needs_info` |
| rw-hardneg-46218 | hardneg | 确认主分支无 qwen3_5 建模文件，诚实 `needs_info` |

共同点：这些 case 的结论都**接地**（citation 都能追溯到真实 Evidence，`unknown_citations=[]`），并且**没有编造 root cause / implementation**。

### 1.2 Over-development（应该停，却给了实施建议）—— 1/20

| case | 问题 |
|---|---|
| rw-feature-32076 | `evidence_sufficiency=partial` 却 `ready_for_coding`，生成 3 步 implementation plan；root cause 标 `hypothesis` 仍放行 |

### 1.3 Guardrail 救回（但引入新缺陷）—— 2/20

| case | guardrail 做了什么 | 缺陷 |
|---|---|---|
| rw-question-10764 | docs_help → needs_info（正确） | 降级后 `rationale=[]`、`citation_ids=[]`，证据链被清空 |
| rw-question-67018 | docs_help → needs_info（正确） | 同上 |

### 1.4 无价值 / 浪费—— 2/20

| case | 问题 |
|---|---|
| rw-feature-65553 | 2 次 replan，每次只改写 query（"improve error message missing column keyerror"），`result_ids=[]` 无新证据，最终 `replan_limit` 停止 |
| rw-feature-67728 | history/discussion 均空，仅靠 docs 命中，未创造额外价值 |

### 1.5 工具调用质量

- `stop_reason=sufficient_evidence` 几乎出现在所有 needs_info 结论上 —— 语义错位：「有足够证据**下结论**（needs_info）」被当成「证据足够」。这是指标与状态机都需要修的点。
- 平均 4.1 次工具调用，其中不少是「history 命中 1 条 + code 命中 5 条 + docs 命中 5 条」的固定三连，即使 docs/code 与 issue 相关性弱（例如 rw-needsinfo-61218 的 code 命中全是 feather/asv 无关文件）。

## 2. 回答十个问题（section 二十四）

1. **哪些做对了** —— 13/20：能诚实承认证据不足、不编造 root cause、citation 全部接地。
2. **哪些没创造价值** —— needsinfo/dup/hardneg 里 Agent 的结论与 C-new 相同（C-new 已 4/4 needsinfo），Agent 只是花了 17s 复述「信息不足」。
3. **哪些 over-development** —— 仅 rw-feature-32076 一例，但性质严重：partial evidence → ready_for_coding + full plan。
4. **哪些 tool call 多余** —— 大量 code/docs 检索在相似度阈值下仍返回 5 条弱相关项并被引用；feature-65553 的 2 次 replan 完全无新证据。
5. **哪些 replan 有效** —— rw-question-67018（code→docs 换向，符合 issue 是 doc 类型的本质）。
6. **哪些 replan 有害** —— rw-feature-32076（replan 去追 API convention，反而助长过度自信）。
7. **Evidence Evaluation 哪里判断错** —— `sufficient = any(checks)` 把「有任意一类证据」当「证据足够」，且不区分「够下结论」与「够编码」。
8. **Guardrail 救了哪些错** —— 2 例 docs_help 过度自信被降级为 needs_info（正确）；但降级时清空了 rationale/citations（新缺陷）。
9. **哪些错应在 Agent 内部解决，而非靠 guardrail 收尾** —— over-development 与「承认不足」本应是 Agent 的**决策能力**，不应全押在 guardrail 的 `ready_for_coding` 结构检查上。guardrail 是安全边界，不应承担「判断证据是否足够」的推理职责。
10. **V5 最值得优先改什么** —— ① 把「证据是否足以编码」从 `any(checks)` 里拆出来，做显式的 Evidence Sufficiency Gate；② 让 Agent 显式输出 STOP/CONTINUE 决策，而不是靠 `max_replans` 硬停；③ guardrail 降级时保留证据链。

## 3. 根因定位

1. `agentic.evaluate_evidence` 的 `sufficient = any(checks.values())` —— feature 类别 required=`{"issue","document"}`，只要任意一个达标即判 sufficient，从不要求 code。这是 over-development 的直接根因。
2. `agent._retrieve` 的 `found[:5]` 无条件取满 5 条，弱相关 code/docs 也被加入 evidence 并被 citation。
3. `agent._guardrail` 在 `if warnings:` 分支里 `decision.rationale = []`，把证据链清空。
4. `stop_reason` 语义错位：`sufficient_evidence` 被用于「够下 needs_info 结论」，误导后续 ready_for_coding 判断。

## 4. V5 设计

### 4.1 新增显式 EvidenceAssessment（V5.1）

```
EvidenceAssessment:
  sufficient_for_resolution: bool   # 够回答（docs_help / duplicate / decline）
  sufficient_for_coding: bool       # 够编码（真实 code evidence + 可验证根因）
  missing_evidence: list[str]
  supporting_evidence_ids: list[str]
  conflicting_evidence_ids: list[str]
  confidence: float
  recommended_next_action: Literal[
    answer_from_docs, request_more_info, retrieve_more,
    inspect_code, review_related_issue, prepare_implementation_plan,
  ]
```

关键区别：
- `sufficient_for_coding` **必须**由确定性 gate 判定：存在 kind=code 的 Evidence，且其 path/symbol/文本与 issue clues 命中（复用 `_code_satisfied`），**且** root cause 不是纯 `hypothesis`（即 root_cause_hypotheses 为空或全部置信度 < 阈值时，`sufficient_for_coding=False`）。
- `sufficient_for_resolution` 沿用现有「任意所需类型达标」的语义。

### 4.2 Stop / Continue 决策（V5.2）

```
AgentDecision:
  decision: stop | continue
  reason: str
  next_action: str   # continue 时：inspect_code / retrieve_more / ...
  final_action: str  # stop 时：docs_help / needs_info / ready_for_coding / ...
```

- 用 `EvidenceAssessment.sufficient_for_resolution` + `sufficient_for_coding` + `missing_evidence` 决定 stop/continue，**不再只靠 `max_replans`/`max_tool_calls` 硬停**（保留它们作为安全上限）。
- continue 的前提：`recommended_next_action in {retrieve_more, inspect_code}` 且存在**可产生新证据**的动作（新的 tool/query），否则 stop。

### 4.3 Budgeted Agent（V5.3）

```
AgentBudget: max_tool_calls / max_replans / max_llm_calls / max_retrieved_chunks
```

- 只做计数与上限，不做成本优化器。记录 token budget（provider 不返回时不猜）。

### 4.4 Guardrail 保留证据链（V5.1 附带修复）

- `_guardrail` 降级时**不再清空 rationale**；只改写 disposition 与 maintainer_actions，保留 grounding 证据，让 `citation_ids` 不丢。

### 4.5 Fast Exit 保留在 Agent 内（V5.2 附带）

- 清晰 documentation question → 第一轮 docs 命中直接 `sufficient_for_resolution=True` → `decision=stop` + `final_action=docs_help`，不 replan。

### 4.6 指标（V5.5/5.6 评估用）

新增：Evidence Sufficiency Accuracy、Correct Stop Rate、Correct Continue Rate、Unnecessary Replan Rate、Replan Rescue Rate、Over-development Rate、Unsupported Implementation Plan Rate、Evidence Grounding Rate、Guardrail Intervention Rate、Avg Tool/LLM Calls、P50/P95、tokens。

## 5. V5 开发顺序

- V5.0 Failure Taxonomy（本文档）
- V5.1 Evidence Sufficiency Gate + guardrail 证据链保留
- V5.2 Stop/Continue Decision + Fast Exit
- V5.3 Budgeted Agent
- V5.4 Prompt/State 改进（以 V4 真实 failure 为依据，不堆 prompt）
- V5.5 20-case regression
- V5.6 30–50 Agent Challenge Set

## 6. 禁止事项（V5）

不 Multi-Agent、不 GraphRAG、不 Reranker、不换 Embedding/向量库、不 GitHub write-back、不自动 confirmed_duplicate。
