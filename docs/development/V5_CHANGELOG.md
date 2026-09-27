# IssueGate V5 Development Changelog

## 2026-09-16 V5.0 Failure Taxonomy + Design

### Agent
Claude Code

### Goal
进入 V5（Evidence-Aware Adaptive Agent）。先做 V4 D-real 20-case 的逐条失败分析，定位 over-development 根因并给出设计，不先写代码。

### Failure being addressed
V4 已真实发现的 over-development：`rw-feature-32076` 在 `evidence_sufficiency=partial` 时仍走 `ready_for_coding` 并生成完整 implementation plan。

### Files changed
- docs/development/2026-09-16-v5-failure-analysis-and-design.md（新增）：逐 case 分类、十个问题回答、根因、V5 设计与开发顺序。
- 本文件（新增）。

### Behavior before
Agent 的证据充分性判断用 `evaluate_evidence` 的 `sufficient = any(checks)`，feature 类别只要「历史 issue 或 文档」任意达标即判充分，从不检查 code evidence。

### Behavior after
（本节点只有设计，未改业务代码。行为不变。）

### Tests
未改业务代码；基线 216 passed 保持。

### Evaluation
20-case D-real 分类：13 正确承认不足、1 over-development（feature-32076）、2 guardrail 救回但清空证据链、2 无价值/浪费。

### Risks
设计要点需要在 V5.1 落成显式 `EvidenceAssessment`（sufficient_for_resolution 与 sufficient_for_coding 分离），并修复 guardrail 降级时清空 rationale 的缺陷。

### Next step
V5.1：Evidence Sufficiency Gate + guardrail 证据链保留。

## 2026-09-16 V5.1 Evidence Sufficiency Gate

### Agent
Claude Code

### Goal
把「证据是否足以编码」从 `evaluate_evidence` 的 `sufficient=any(checks)` 里拆出，加显式 gate；修复 guardrail 降级时清空证据链的缺陷。

### Failure being addressed
V4 `rw-feature-32076`：`evidence_sufficiency=partial` 仍走 `ready_for_coding` 并生成完整 implementation plan（over-development）。

### Files changed
- issuegate/domain.py：新增 `EvidenceAssessment` 模型（sufficient_for_resolution / sufficient_for_coding / missing_evidence / supporting_evidence_ids / conflicting_evidence_ids / confidence / recommended_next_action）。
- issuegate/agentic.py：`evaluate_evidence` 新增 `sufficient_for_resolution`、`sufficient_for_coding`（=code 证据是否命中 clues）、`missing_evidence`、`recommended_next_action`；保留旧 `sufficient`/`stop_reason`/`should_continue` 键向后兼容。
- issuegate/guardrails.py：`validate_grounding` 新增 `sufficient_for_coding` 参数（默认 True），ready_for_coding 准入在「结构完整」之外增加「code 证据命中 + 模型自身 evidence_sufficiency==sufficient」两个条件。
- issuegate/agent.py：`AgentState` 增加 `sufficient_for_coding`；`_evidence_evaluate` 把它写入 state；`_guardrail` 传入 gate 并**不再清空 rationale**（降级保留证据链）。

### Behavior before
`ready_for_coding` 只要求有 plan/affected_code/test_plan/acceptance_criteria；feature 类别 required={issue,document}，有 issue 证据即判 sufficient，从不检查 code。

### Behavior after
`ready_for_coding` 额外要求：(1) 有与 clues 命中的真实 code Evidence；(2) 模型自身 `evidence_sufficiency=="sufficient"`。否则降级为 needs_info 并置 plan=None。guardrail 降级不再清空 grounding。

### Tests
新增 6 项：test_agentic 4（coding/resolution 分离、missing_evidence、recommended_next_action）、test_guardrails 2（partial evidence 降级、无 code evidence 降级）。全量 217 passed、1 skipped（sentence_transformers DLL 环境跳过，非本改动）。

### Evaluation
未跑真实 D-real（V5.5 再做 20-case regression）。

### Risks
- `sufficient_for_coding` 依赖 `_code_satisfied` 的 path/symbol/语义命中，可能对「已在 clues 里但被相似度阈值拦下」的 code 证据偏严；V5.5 regression 观察 ready_for_coding 是否被过度降级（V4 对 → V5 错的风险）。

### Next step
V5.2 Explicit Stop / Continue Decision + Fast Exit。

## 2026-09-16 V5.2 Explicit Stop / Continue Decision + Fast Exit

### Agent
Claude Code

### Goal
把 Agent 循环控制从「隐式 stop_reason is None」升级为显式 STOP/CONTINUE 结构化决策；replan 针对缺失证据定向，而不是按 category 固定映射；文档充分时 Fast Exit。

### Failure being addressed
V4 feature-65553 无意义 replan（2 次改写同一 query 无新证据）；replan 按 `_replan_tool(category)` 固定映射，不针对缺失证据。

### Files changed
- issuegate/domain.py：新增 `AgentDecision`（decision/reason/next_action/final_action/missing_evidence/supporting_evidence_ids/budget_state）。
- issuegate/agentic.py：`evaluate_evidence` 增 `supporting_evidence_ids`；新增 `decide_next`（由 EvidenceAssessment + 预算确定 stop/continue，max_replans/max_tool_calls 只作硬上限）。
- issuegate/agent.py：`AgentState` 增 `agent_decision`；`_evidence_evaluate` 调用 `decide_next` 并写入 state 与 eval_trace；`_after_evaluate` 改读 `decision.decision`；`_replan` 按 `next_action`/`missing_evidence` 选 tool（inspect_code→code、缺 document→docs、缺 code→code、缺 issue→history）。

### Behavior before
循环控制只看 `stop_reason is None`；replan 工具按 `_replan_tool(category)`（question→docs、feature→history、否则→code）。

### Behavior after
每轮形成显式 `AgentDecision`；continue 时按缺失证据定向选 tool；stop 时带 final_action（docs_help/needs_info/ready_for_coding/duplicate_review/decline）。Fast Exit：question 命中 docs → stop + docs_help，不 replan。

### Tests
新增 test_agentic 4 项（inspect_code 定向 continue、Fast Exit docs_help、coding 即 stop、replan_limit 即 stop）。全量 221 passed、1 skipped（sentence_transformers DLL 环境跳过）。

### Evaluation
未跑真实 D-real（V5.5 统一做 20-case regression）。

### Risks
`decide_next` 在 sufficient_for_resolution 但非 coding 时直接 stop；对 feature 类可能过早 stop（有 issue 证据但缺 code 时 final_action=needs_info，不再尝试 inspect_code）——这正是 V5 想要的「不强行开发」，但需 V5.5 观察是否误伤「本可 ready」的 feature case。

### Next step
V5.3 Budgeted Agent。

## 2026-09-16 V5.3 Budgeted Agent

### Agent
Claude Code

### Goal
显式 Agent Budget（max_tool_calls/max_replans/max_llm_calls/max_retrieved_chunks）+ 已用计数，Agent 每轮知道剩余预算；预算耗尽安全收尾。

### Files changed
- issuegate/agent.py：`IssueGateAgent.__init__` 增 `max_replans=2`/`max_llm_calls=4`/`max_retrieved_chunks=40`；`AgentState` 增 `llm_calls`；`_model_plan`/`_deep_synthesize` 各计 1 次 llm_calls；`_retrieve` 按 max_retrieved_chunks 截断证据；`_evidence_evaluate` 传 max_replans 给 evaluate_evidence、传全量 budget 给 decide_next。
- issuegate/agentic.py：`decide_next` 增 llm_calls/retrieved_chunks/max_llm_calls/max_retrieved_chunks 参数，budget_state 记录 4 项 used + 4 项 remaining。

### Behavior before
只有 max_tool_calls 显式、max_replans 硬编码在 evaluate_evidence；无 llm/chunk 预算。

### Behavior after
四种预算显式化，Agent 每轮 `agent_decision.budget_state` 含 tool/replan/llm/chunk 的 used 与 remaining。预算耗尽仍走 stop_reason=budget_exhausted 的安全收尾（needs_info）。

### Tests
新增 test_agentic 1 项（full budget_state）。全量 222 passed、1 skipped。

### Evaluation
未跑真实 D-real。

### Risks
max_llm_calls=4 在单 Agent 架构下几乎不触发（当前只 plan+synthesize 各一次），是安全上限而非主动约束。

### Next step
V5.4 Prompt / State 改进。

## 2026-09-16 V5.4 Prompt 改进（针对 V4 over-development）

### Agent
Claude Code

### Goal
针对 V4 `rw-feature-32076`（evidence_sufficiency=partial 却 ready_for_coding）加 prompt 约束。

### Failure being addressed
V4 模型自身输出矛盾：`evidence_sufficiency=partial` 同时 `disposition=ready_for_coding`，并给出 implementation plan。

### Files changed
- issuegate/deepseek.py：SYNTHESIS_PROMPT 增加「evidence_sufficiency 必须与 disposition 严格一致；ready_for_coding 只能 sufficient；partial/insufficient 只能 needs_info/docs_help 且不得给 maintenance_plan」以及「不要为了显得有帮助而强行给 implementation plan」。

### Behavior before
prompt 只要求「decision 与 disposition 一致」，未约束 evidence_sufficiency 与 disposition 的一致。

### Behavior after
prompt 显式约束 evidence_sufficiency↔disposition 一致性；guardrail（V5.1）仍是确定性兜底。

### Tests
39 项定向通过（deepseek/real_evaluation/agent，MockTransport 不受 prompt 文本影响）。

### Evaluation
未跑真实 D-real；V5.5 验证。

### Risks
prompt 约束是软约束，仍需 guardrail 兜底；V5.5 观察是否误伤「sufficient 但被模型写成 partial」的 ready case。

### Next step
V5.5 20-case regression（V4 D-real vs V5 Agent）。

## 2026-09-16 环境修复（Windows regex DLL）

### Agent
Claude Code

### Goal
解决 V5 D-real 首跑失败的 Windows `regex` DLL 问题。

### Failure being addressed
`regex 2026.9.10` 的 `_regex.cp312-win_amd64.pyd` 在本机 `DLL load failed while importing _regex`，导致 `sentence_transformers`→BGE-M3 无法加载、V5 D-real 首跑在第一个 case 的 index 步骤失败。

### Files changed
- 无源码改动；仅本地 `.venv` 把 `regex` 从 2026.9.10 降级为 **2025.10.22**（满足 `transformers>=2025.10.22`，import 正常）。

### Behavior before / after
before：BGE-M3 加载失败，V5 run 崩溃。after：sentence_transformers 6.0.1 正常 import。

### Risks
- 项目无 lockfile；`regex` 是 `sentence-transformers` 的传递依赖。**Windows verified regex version = 2025.10.22** 已记入本文件与 AGENT_HANDOFF。若未来重建 venv 安装了 2026.x 版 regex，需再次降级。

### Next step
V5.5 20-case regression。

## 2026-09-16 V5.5 20-case Regression（V4 D-real vs V5 Agent）

### Agent
Claude Code

### Goal
在同一 20 case / 560 Evidence Universe / BGE-M3 / deepseek-flash / 同 gold 上，严格对照 V4 与 V5 Agent 的真实 DeepSeek 行为，输出 Go/No-Go。

### Fairness
已确认 V4（v4-real-run-01）与 V5（v5-real-run-02）的 model / evidence_snapshot / embedding / source_sha256 / subset_sha256 / total 完全一致；唯一变量是 V5.1～V5.4 的 Agent architecture。

### Files changed
- scripts/v5_metrics.py（新增）：over-development / unsupported plan / guardrail intervention / ungrounded citation / unnecessary replan / replan rescue / tool·llm·replan / latency / tokens 的 V4→V5 delta。
- 本文件、AGENT_HANDOFF.md。

### Behavior before / after（V4 → V5，D-real 20 case）
- historical route agreement：0.55 → **0.55**（不变）
- **over-development rate：0.05 → 0.0（feature-32076 修复）**
- unsupported plan rate：0.0 → 0.0
- **guardrail intervention rate：0.10 → 0.0（模型在 prompt 层自我修正，不再依赖 guardrail 兜底）**
- ungrounded citation rate：0.0 → 0.0
- unnecessary replan rate：0.0 → 0.0
- replan rescue rate：0.667 → 0.0（replan 3 例 → 0 例）
- avg tool calls：4.1 → 3.9
- avg replans：0.2 → **0.0**
- avg llm calls：2.0 → 2.2（一次重试噪声）
- P50/P95 latency：18001/34000 → 20254/29518 ms
- input tokens：323345 → **399518（+23%）**；output tokens：74787 → 76905

### 逐 case diff（2 个 changed）
- **rw-feature-32076（修复）**：V4 `ready_for_coding`（错误）→ V5 `needs_info`（正确）。机制：V5.4 prompt 让模型在 evid_suff=partial 时直接输出 needs_info；V5.1 guardrail gate 是确定性兜底（本次未触发，因模型已自我修正）。
- **rw-question-67018（回归，但疑似 gold mismatch）**：V4 `needs_info` → V5 `docs_help`。该 issue 是 `DOC: Pluralise word...` 文档拼写修正，`docs_help` 语义上比 gold 的 `needs_info` 更合理；但按冻结 gold 计为「V4 对 V5 错」，如实记为 regression，需人工确认。

### 指标测量状态澄清（诚实标注，不冒充）
本轮 V5 D-real 出现 **0 continue、0 replan**（provider stochasticity：模型首轮即 sufficient）。因此以下指标**没有被真实触发**，标注 NOT_EXERCISED，而非 0%：
- **Correct Continue Rate = NOT_EXERCISED**（0 次 continue，无法测量正确继续）。
- **Unnecessary Replan Rate = NOT_EXERCISED**（0 次 replan，无法测量是否多余）。
- **Replan Rescue Rate = NOT_EXERCISED**（0 次 replan，无法测量救回）。
- **Evidence Sufficiency Accuracy = NOT_MEASURED**（缺 per-case gold 定义 sufficient_for_resolution/coding 的真值）。
- **Correct Stop Rate = NOT_MEASURED**（stop_count=20 是「都停了」，但「停得对不对」需 gold；route agreement 0.55 是历史口径，不是 correct stop）。

这些正是 V5.6 要补的：D 类（requires second retrieval）专门触发 continue/replan，配 per-case gold 后才能真实测量。

### 关键观察
1. **Over-development 是真修复**：V4 唯一 over-development（feature-32076）在 V5 消失，且根因可定位到 V5.4 prompt 约束（V5.1 gate 兜底）。
2. **Guardrail 依赖下降**：V4 两例靠 guardrail 把 docs_help 拉回 needs_info；V5 模型直接在 prompt 层输出 needs_info（10764），不再需要 guardrail。这正是 V5 目标「Agent 自主判断，而非靠 guardrail 擦屁股」。
3. **Replan 路径本次未得到验证**：V5 20 例全部 stop、0 continue、0 replan。这是 provider stochasticity（模型首轮即命中 sufficient），不是 V5.2 定向 replan 生效；V5.2 的 targeted replan 在真实运行里没有被触发。
4. **AgentDecision.final_action 与最终 route 会不一致**：decide_next 是确定性启发式，模型 synthesis 是最终决定；例如 feature-32076 的 final_action=docs_help 但 route=needs_info。V5.6 需对齐。
5. **成本略升**：input tokens +23%（V5.4 prompt 变长 + provider 方差），latency P50 +2.2s。非「无理由显著恶化」，但需 V5.6 监测。

### Go / No-Go
**V5.5 = GO（有条件）**。理由：
- 满足：over-development 明显下降（1→0）、unsupported plan 不增加、guardrail intervention 不增加（下降）、三条红线保持、无 architecture-level regression（question-67018 疑似 gold mismatch）。
- 保留：question-67018 需人工确认为 gold mismatch；V5.2 replan/continue 路径本次未触发，需 V5.6 的「requires second retrieval」case 专门验证；成本 +23% 需监测。

### Risks / limitations
- DeepSeek 非确定性导致单次运行有 provider 方差（replan 3→0 可能部分是噪声）。
- 冻结 gold 的 question→needs_info 对「DOC:」类 issue 存在误标，route agreement 不是校准后的质量指标。

### Next step
V5.6 Benchmark Protocol（先冻结协议，再真实 API；不立即跑 50 条）。

## 2026-09-16 V5.6 Benchmark Protocol 设计 + 冻结

### Agent
Claude Code

### Goal
设计并冻结 V5.6 Real Agent Challenge Benchmark 协议与 40-case 初步 gold；不开始真实 API run。

### Files changed
- docs/development/2026-09-16-v5-6-benchmark-protocol.md（新增）：冻结协议（40 case、8 strata×5、gold schema、metrics、provider stochasticity audit、token budget、stop/go criteria、三条红线）。
- scripts/build_v5_6_benchmark.py（新增）：确定性选取 40 条真实 issue + 生成 provisional gold + manifest/hash。
- artifacts/v5-6-benchmark/：manifest.json、gold_proposal.jsonl（40）、gold_review_packet.md、case_selection_notes.md。
- V5_CHANGELOG 增补 V5.5 指标测量状态澄清（Correct Continue / Unnecessary Replan / Replan Rescue = NOT_EXERCISED；Evidence Sufficiency Accuracy / Correct Stop Rate = NOT_MEASURED）。

### Behavior before / after
无业务代码改动；仅产出协议与 benchmark 工件。

### Key numbers
- 40 case = 8 strata × 5；protocol_sha256 `32910a6c…`、case_list_sha256 `8bf2ece2…`、gold_proposal_sha256 `09119336…`。
- token budget（按 V5.5 真实用量）：主 benchmark ≈ 800k input + 156k output；repeatability audit（8×3）≈ 480k input + 94k output；合计 ≈ 1.28M input + 250k output。cost = NOT_MEASURED（deepseek-flash 无公开定价）。
- 状态：**Protocol = FROZEN，Gold = PROVISIONAL / AWAITING HUMAN REVIEW**（D/H/F 三类标 GOLD_REVIEW_REQUIRED）。

### Risks
- Gold 是 MODEL-ASSISTED，非 human-verified；D 类「requires second retrieval」需证据级核验首轮/二轮。
- 未构建 40 case 的 Evidence Snapshot（真实 run 前需用 GITHUB_TOKEN 抓取 + 0 future leakage 验证）。

### Next step
等人工确认 gold 与 protocol 后，再构建 Evidence Snapshot 与 40-case D-real run。不提前开跑。

## 2026-09-16 Human Gold Review 准备

### Agent
Claude Code

### Goal
把 PROVISIONAL gold 转成适合 30–60 分钟人工快速审核的文档；诚实标注 stratum 是否可验证。

### Files changed
- scripts/build_human_gold_review.py（新增）、artifacts/v5-6-benchmark/human_gold_review.md（新增）。
- 不改 gold_proposal.jsonl、protocol hash、case/gold hash（审计链保留）。

### Behavior before / after
无业务代码改动。

### 关键诚实发现
冻结源 `eval_real_world.jsonl` 对 40 case 均 **0 code_snapshots、0 documents**（仅 hardneg/dup 各 1 条 historical issue）。因此：
- **D（second retrieval）、F（genuine ready）、H（conflicting evidence）共 15 case 无法从当前冻结数据验证**，已标 STRATUM_REVIEW_REQUIRED + Gold Confidence=low。
- F 的 `ready_for_coding` gold 是「hardneg proxy，may contain noise」；无 code evidence 时很可能应归 E（over-development trap）。
- D 的 needsinfo case 无第二 pass 证据，可能应归 C（genuine needs info）。
- H 的 dup case 只有 1 条相关 issue，可能应归 G（related candidate）。

### 汇总
total=40；high=0；medium=25（A/B/C/E/G）；low=15（D/F/H）；stratum review required=15；leakage blocked=0。

### Next step
等人工审核 human_gold_review.md（重点 D/F/H 15 条）；确认后再构建 Evidence Snapshot。

## 2026-09-17 V5.6 Evidence Completion smoke + Stratum Validation

### Agent
Claude Code

### Goal
为 40 case 构建真实 Evidence Snapshot，先做 D/F/H 3-case smoke 验证 stratum 是否可被真实 Evidence 支撑。

### Files changed
- scripts/build_v5_6_evidence.py（新增）：gold_proposal → 源 issue 映射 + 抓取 smoke/full。
- artifacts/v5-6-benchmark/evidence-snapshot-smoke/（3 case）+ manifest。
- artifacts/v5-6-benchmark/stratum_validation.md、case_replacement_proposal.md（新增）。

### Behavior before / after
无业务代码改动；evidence smoke 抓取真实 code/docs/comments（frozen 源里这些为 0）。

### 关键发现：BENCHMARK SELECTION PROBLEM
3-case smoke 证明 GitHub Evidence 可抓取且 leakage=0，但**选区方法论对 D/F/H 是错的**——legacy `case_type`（needsinfo/hardneg/dup）不等于 V5.6 strata：
- **D v56-d-61068（pandas#61068）INVALID → 实为 C**：blocker 是缺 reporter output（"not actionable. Closing."），retrieval 无法补足。
- **F v56-f-33887（sklearn#33887）QUESTIONABLE → 偏 E**：有 minimal repro + repr_html code，但 symbol=None、gold 是 noisy hardneg proxy，未建立 verified symbol/testability。
- **H v56-h-48424（pandas#48424）INVALID → 实为 G**：只有一条 "duplicate of #27264" 相关候选，无真实冲突。

→ 暂停全量 40-case snapshot；需先按 evidence 重新选区 D/F/H（Protocol Amendment V5.6.1）。

### 汇总
smoke evidence：docs=50、code=15、comments=9、hist=1、future leakage=0。smoke hash `90d2b066…`。D INVALID=1、F QUESTIONABLE=1、H INVALID=1。replacement 需要、amendment 需要、Human Review 暂不可恢复。

### Next step
等人工确认 amendment 方向 → 按 evidence 重选 D/F/H → 再 resume 全量 evidence + human_gold_review_v2。

## 2026-09-17 V5.6.1 Amendment screening（evidence-grounded）

### Agent
Claude Code

### Goal
按 V5.6.1 amendment 用 deterministic evidence 筛选 D/F/H，量化 selection problem。

### Files changed
- docs/development/2026-09-17-v5-6-1-amendment.md（新增，冻结 screening protocol）。
- scripts/screen_v5_6.py（新增，deterministic retrieval simulation + readiness/conflict 检查）。
- artifacts/v5-6-benchmark-v2/：candidate_screening.jsonl（15 条）、stratum_validation.md、fh_screening.txt。

### Behavior before / after
无业务代码改动。

### 关键结果：INSUFFICIENT QUALIFIED CASES for D/F/H
15 条 candidate（D 5 + F 5 + H 5）deterministic screening：
- **D 0/5 PASS**：所有 needsinfo case 首轮 BGE-M3 hybrid 已命中相关 code/doc（`first_pass already sufficient`）→ 实为 C/E，不是 D。
- **F 0/5 PASS**：所有 code evidence `symbol=None`，无 verified symbol → readiness guardrail 无法通过 → 实为 E。
- **H 0/5 PASS**：所有 dup case 只有一条 "duplicate of #N" 相关候选，无实质冲突 → 实为 G。

→ 现有 `eval_real_world.jsonl` pool（body-only、label-derived）**没有真正的 D/F/H case**；legacy case_type 映射对这 3 个 strata 是错的。需扩展新公开 GitHub issue 才能找到 genuine D/F/H。

### 汇总
screening candidate=15；PASS=0、QUESTIONABLE=4（F）、FAIL=11。INVALID=11、QUESTIONABLE=4。Human Gold Review 不可恢复；replacement 需 15 条（全部 D/F/H）；expanded GitHub=0（尚未扩展）。

### Next step
等人工决定是否扩展新 GitHub issue 来重选 D/F/H（需要真实 evidence curation，非 label 映射）。

## 2026-09-17 V5.6.1 Expanded GitHub curation（D 先行）

### Agent
Claude Code

### Goal
扩展新公开 GitHub issue 为 D/F/H 找 genuine case；先 D（最关键）。

### Files changed
- scripts/curate_v5_6.py（新增，GitHub search + fetch + screen）。
- artifacts/v5-6-benchmark-v2/candidate_screening.jsonl 追加 expanded 记录；d_full_sim.txt。

### Behavior before / after
无业务代码改动。

### 关键结果：D 仍然 0 PASS（INSUFFICIENT QUALIFIED D CASES）
- D screened ≈22（10 条做了完整 BGE-M3 retrieval simulation）。
- **0 PASS**。10 条 full-sim 全 FAIL：8 条「first_pass already sufficient」（标题足够描述性，首轮即命中相关 code/doc）；2 条「first_pass insufficient 但 second pass 也找不到新证据」（→ C）。
- 深层发现：真实 GitHub bug 的「requires second retrieval」pattern **很罕见**——标题描述性好的 bug 首轮就命中；标题含糊的 bug 两轮都命中不了（→ needs info）。D 需要的「首轮不足 + 二轮可补」中间地带很少。

### 汇总
D screened≈22、PASS=0、FAIL=10、QUESTIONABLE≈12（coarse，未 full-sim）。INVALID（D 部分）≈10。F/H 未筛（D 先行）。Human Gold Review 不可恢复。

### Next step
等人工决定：(a) 继续大规模搜索 D（预计仍罕见）；(b) 重新审视 D stratum 定义是否过窄；或 (c) 接受 D 用 QUESTIONABLE 候选 + 人工最终确认。

## 2026-09-17 V5.6.1 D-Stratum Definition Audit

### Agent
Claude Code

### Goal
审计 D screening 与 production 首轮 retrieval 是否一致，判断 D 定义是否过窄。

### Files changed
- docs/development/2026-09-17-v5-6-1-d-stratum-audit.md（新增）。

### 关键结论
- **D_SCREENING_PROTOCOL_MISMATCH**：production 首轮 = LLM planner（title+body+clues → 生成 query）+ hybrid；我的 screening 首轮 = title-only。screening 比 production 弱得多，却仍 8/10 首轮命中 code。
- **D 真实 rare**：production LLM-planner 首轮更强，「second retrieval rescue」在真实工作流里是 rare event，非 benchmark 失败。
- **建议 Amendment 2**：D 重定义为 Adaptive Evidence Acquisition；D 降为 Rare Challenge Stratum（2–3）；主 benchmark 35（A/B/C/E/F/G/H 各 5），不为凑 40 牺牲 validity。

### Next step
等人工确认 Amendment 2 方向（D 重定义 + 降数量）后再继续 F/H。

## 2026-09-17 V5.6.2 Amendment 2 + Cached D Rescreen

### Agent
Claude Code

### Goal
冻结 Amendment 2（D → Adaptive Evidence Acquisition + Rare Challenge Set），并用 cached 22 条重筛。

### Files changed
- docs/development/2026-09-17-v5-6-2-amendment.md（新增，冻结：新 D 定义、C/Fast-Exit 边界、deterministic initial query constructor、missing→second-action mapping、Rare Challenge policy）。
- artifacts/v5-6-benchmark-v2/d_rescreen_report.md（新增）。

### 关键结果
- Amendment 2 hash `58c79197…`。
- Cached 19 条 unique D candidate 重分类：**ADAPTIVE_PASS=0、FAST_EXIT=14、GENUINE_NEEDS_INFO=5**。
- D Rare Challenge Set 当前 **0 条**；根因不变（描述性标题→FAST_EXIT；含糊标题→C）。
- 按 fallback policy：建议 D 作 qualitative case study 或 NOT_EXERCISED，不作 quantitative metric。

### Next step
等人工决定 (a) D 定性化 / NOT_EXERCISED（推荐），或 (b) 授权 ≤20 条 bounded 扩展。之后继续 F/H。

## 2026-09-17 D quantitative benchmark 关闭

### Agent
Claude Code

### Goal
关闭 D 的 quantitative benchmark；保留产品能力结论。

### 结论（已记录）
- D Adaptive Evidence Acquisition 的 Quantitative Benchmark Status = **NOT_EXERCISED ON QUALIFIED REAL CASES**（不是 FAIL、不是 0%）。
- Qualified real D cases = 0 / 19 cached。分布：FAST_EXIT=14、GENUINE_NEEDS_INFO=5、ADAPTIVE_PASS=0。
- 原因：production-consistent retrieval 下，真实 issue 的 adaptive second-retrieval rescue 是 low-frequency 行为；多数 case 落在 FAST_EXIT 或 GENUINE_NEEDS_INFO，中间的「首轮不足但可补足」非常罕见。
- 这是 benchmark finding，不是 Agent failure。Stop/Continue、Evidence Gap Recognition、query rewrite、second retrieval、adaptive action、budget 仍是产品能力（implemented + unit-tested），只是 real-case quantitative validation = NOT_EXERCISED。

### Next step
F Genuine Ready 的 expanded GitHub screening（目标 5 VALID）。

## 2026-09-17 F + H expanded GitHub screening（各 5 VALID）

### Agent
Claude Code

### Goal
为 F（Genuine Ready）与 H（Conflicting Evidence）各找 5 个严格 VALID 的真实 case。

### Files changed
- scripts/screen_f.py（新增，deterministic readiness check + relevance check）。
- artifacts/v5-6-benchmark-v2/f_screening.jsonl、f_screening_report.md、h_screening.jsonl、h_screening_report.md。

### 关键结果
- **F**：screened 15 → 12 初筛 PASS → relevance 过滤后 **5 VALID**（code + relevant path + def/class + repro + expected + pre-cutoff commit）。5 例：pandas#50296/40800/30126/57906 + sklearn#31884。关键教训：keyword-only code search 有 false positive（unstack→io/formats、interpolate→interchange），需 title-keyword→code-path relevance 过滤。
- **H**：screened 18 → **5 VALID**（docs_vs_code substantive conflict）+ 13 FAIL（behavior inconsistency 或「docs 解释行为」非冲突）。5 例：pandas#52579/31002/59371 + sklearn#22519/28175。
- future leakage = 0（cutoff/commit-aware）。

### 汇总
F 5 VALID、H 5 VALID。D 已关闭（NOT_EXERCISED，0/19 cached）。下一步 A/B/C/E/G re-validation → 35-case Main Benchmark v2。

### Next step
A/B/C/E/G evidence-level validation；完成后再定 Main Benchmark 35-case v2。

## 2026-09-17 A/B/C/E/G Validation（v1 候选）

### Agent
Claude Code

### Goal
用 evidence 验证 v1 的 A/B/C/E/G 25 条。

### Files changed
- scripts/validate_abceg.py（新增）、artifacts/v5-6-benchmark-v2/abceg_validation.jsonl、abceg_validation_report.md。

### 关键结果
- A/B/C/E/G = **12 VALID + 13 QUESTIONABLE + 0 INVALID**。
- C 5/5 VALID（needsinfo→genuine needs info 映射干净）；E 4/5；A 1/5、B 1/5、G 1/5。
- 根因：legacy「question」「hardneg」case_type 映射不精确——「question」多为 bug report（非 docs-sufficient question），「hardneg」多 hist=0（无 related candidate）。
- F=5 VALID、H=5 VALID（已确认）。Main Benchmark 当前 22 VALID + 13 QUESTIONABLE，**未完成**。

### Next step
等人工决定 13 条 QUESTIONABLE 的处理：替换（expanded GitHub）、重分类（bug→E/F 等）、或缩小 main。QUESTIONABLE>0，不冻结。

## 2026-09-17 Final Main Benchmark v2 完成

### Agent
Claude Code

### Goal
替换 13 条 QUESTIONABLE，冻结 35-case Main Benchmark v2 + 完整 Evidence Snapshot + human_gold_review_v2。

### Files changed
- scripts/assemble_main.py、gen_final_artifacts.py（新增）。
- artifacts/v5-6-benchmark-v2/main/：case_list.jsonl、gold_proposal.jsonl、evidence-snapshot/（35 case）。
- artifacts/v5-6-benchmark-v2/：manifest.json、replacement_audit.md、repository_distribution.md、human_gold_review_v2.md。

### 关键结果
- Main Benchmark = **35 VALID**（A/B/C/E/F/G/H × 5），QUESTIONABLE=0、INVALID=0。
- 替换 13 条：A4（needsinfo）、B4（GitHub usage question + docs）、E1（feature 无 ver/repro）、G4（hardneg hist≥1）。
- Evidence Snapshot：docs=638、code=167、comments=168、historical=31；future leakage=0。
- Repo 分布：pandas 21/35（60%）→ **REPOSITORY_CONCENTRATION_LIMITATION**（pydantic 6、sklearn 6、transformers 2）。
- D = NOT_EXERCISED ON QUALIFIED REAL CASES（0/19）。

### Hashes
screening_log `1d66e3d9…`、replacement_audit `3c849051…`、repo_distribution `fec06eef…`、case_list_v2 `a152cad8…`、gold_v2 `92a37195…`、evidence_snapshot `ba779385…`。

### Next step
human_gold_review_v2.md 已生成（35 case），状态 Gold=PROVISIONAL、Human Review=AWAITING HUMAN REVIEW。等人工审核，不运行 DeepSeek benchmark。

## 2026-09-17 Human Gold Review（进行中）

### Agent
Claude Code

### Goal
35 case 人工 gold 审核；记录真实决定，处理 STRATUM_MISMATCH replacement。

### 关键结果（评审进行中）
- 已审核 35 条原始 case：APPROVE 8、MODIFY-keep 12、STRATUM_MISMATCH→replacement 12、UNSURE 已 resolved（KEEP A 2、STRATUM_MISMATCH 2、APPROVE G 1）。
- 关键发现：frozen `eval_real_world.jsonl` 的 case_type 标签（needsinfo/question/hardneg/feature）对 evidence-level strata 全面不可靠——needsinfo 混入 ENH feature、question 混入 bug、hardneg relation 多为 keyword-only、feature 混入 ready case。
- 已 source 12 个 replacement（A2/B3/C5/G2），重建 35-case Main Benchmark + Evidence Snapshot（hash `99daec7d…`，future leakage=0）。
- human_gold_review_decisions.jsonl 已记录全部决定。

### Next step
12 个 replacement 需人工审核（Batch 6）；全部 APPROVE/MODIFY 后才 freeze human_verified_gold.jsonl。

## 2026-09-17 V5.6.3 Final Benchmark Amendment（Naturalistic Core + Capability Tags）

### Agent
Claude Code

### Goal
放弃「8 strata × 5 平衡互斥」设计（Human Review 反复证明其制造 selection pressure）；改为 two-layer gold（primary route + non-exclusive capability tags）+ Human-review-only core。

### Files changed
- docs/development/2026-09-17-v5-6-3-final-benchmark-amendment.md（新增，DRAFT，hash `d056bc76…`）。
- artifacts/v5-6-benchmark-v3/human_reviewed_core_inventory.jsonl、core_inventory_report.md（新增）。

### 关键结果
- 累计审阅 47 个 case：APPROVE 8、MODIFY-keep 16、STRATUM_MISMATCH 13、UNSURE/REVIEW_PENDING 10。
- **Includable core = 23**（8 APPROVE + 15 accepted-MODIFY；G34675 因 route 未独立确定暂列 pending）。
- Route 分布：needs_info 15、ready_for_coding 5、docs_help 3；**decline、duplicate_review = 0**（如需可小样本 top-up）。
- Capability tags：n≥3（ready 5、overdev 5、conflict 5、related 3、fast_exit 3）→ quantitative；n=2（genuine_reporter_gap 2、docs_sufficient 2）→ qualitative；adaptive=NOT_EXERCISED。
- Repo：pandas 13、sklearn 5、pydantic 3、transformers 2。

### 结论
不再按 quota 强搜 replacement；质量优先。核心 23 条为 Human-approved + Evidence 完整 + route 清晰的真实 case。等人工审阅 inventory 结构后再定最终规模与是否小样本 top-up（decline/duplicate_review route）。

### Next step
等人工审阅 Amendment 3 + core inventory；不跑 DeepSeek、不冻结 Human Verified Gold、不搜新 replacement。

## 2026-09-17 V5.6.3 Final Freeze + Final Benchmark

### Agent
Claude Code

### Goal
冻结 22-case Human Verified Gold，运行最终 D-real benchmark，完成项目收尾。

### 关键结果
- Freeze Blocker Micro-Review：G46218 独立 needs_info 成立；G47487 needs_info 不成立（应 ready_for_coding），按用户决定 EXCLUDED_ROUTE_UNRESOLVED；G34675 EXCLUDED_PRIMARY_ROUTE_PENDING。
- **Final core = 22**（needs_info 14、ready_for_coding 5、docs_help 3）。
- human_verified_gold_hash `0217f414…`、v3_evidence_snapshot_hash `bcb92d30…`、future leakage=0。
- Amendment 3 → FINAL（记录 22-case core + 8 个 limitation 标签）。
- 最终 D-real benchmark 运行中（22 case，frozen v3 evidence，production V5 Agent）。

### Next step
benchmark 完成后：repeatability sentinel（5×2）→ FINAL report → portfolio docs → handoff closeout。
