# V4 Implementation Report — 2026-09-15

Status: **V4-A COMPLETE；V4-B 自动化评测 COMPLETE；人工评审 AWAITING**（不宣称 V4 全部完成）

## 1. V4-A HITL Level 4 — COMPLETE（已接管验证）

服务端快照 + pending review + 人工确认/否认 + SQLite 持久化 + 刷新恢复 + 更正 + 409 冲突。GitHub 仍 read-only。定向 11 passed；全量 216 passed。

## 2. V4-B Real Agent Evaluation

### 2.1 20-case Dataset（冻结，未改）
- `select_subset` 分层抽样：dup 4 / needsinfo 4 / question 4 / feature 4 / hardneg 4 = 20。
- 仓库：pandas 13、pydantic 5、scikit-learn 4、transformers 1（按真实 issue）。
- 冻结 gold 路由：dup→duplicate_review（4）、hardneg→ready_for_coding（4）、needsinfo/question/feature→needs_info（12）。

### 2.2 Evidence Universe（真实抓取，已完成）
- `artifacts/v4-evidence-snapshot-01/`，whole sha256 `7ae7d7e2…`。
- 20 case → **560 evidence items**（每 case：code 5 + docs 10–20 + comments 0–20 + 补充 history 0–8）。
- 全部在 cutoff 前最近 commit 抓取；**future leakage violations = 0**；id 加 `snap-` 前缀。
- 修复由此暴露的 `chunk_code` 潜在 bug（超大无顶层符号文件 fallback 拆块崩溃）。

### 2.3 三组评测（同一 Evidence Universe、同一 cutoff、同一 BGE-M3）

结果文件 `artifacts/v4-real-run-01/`（60 rows = 20 × 3）：

| 指标 | C-new | D-scripted | D-real |
|---|---|---|---|
| Route Accuracy（历史 gold） | **55%** | 50% | **55%** |
| Task Success | NOT_MEASURED | NOT_MEASURED | NOT_MEASURED |
| Evidence Support | NOT_MEASURED | NOT_MEASURED | NOT_MEASURED |
| Unsupported Claim | NOT_MEASURED | NOT_MEASURED | NOT_MEASURED |
| Invalid Tool Call | NOT_MEASURED | NOT_MEASURED | NOT_MEASURED |
| Avg Tool Calls | 1.0 | 3.15 | 4.1 |
| Avg Replans | 0.0 | 0.45 | 0.2 |
| Early Stop | 0% | 80% | 90% |
| P50 / P95 latency | 81/109 ms | 193/261 ms | **17620/34000 ms** |
| Input Tokens | 0 | 0 | **323,345** |
| Output Tokens | 0 | 0 | **74,787** |
| Cost per Issue | NOT_MEASURED | NOT_MEASURED | NOT_MEASURED |
| Guardrail Downgrades | 0 | 0 | 2 |

### 2.4 Route 命中按 case 类型分解

| case_type | C-new | D-scripted | D-real | 备注 |
|---|---|---|---|---|
| needsinfo (4) | 4/4 | 4/4 | 4/4 | 三种都全对 |
| question (4) | 3/4 | 2/4 | **4/4** | D-real 靠 guardrail 最准 |
| feature (4) | 4/4 | 4/4 | **3/4** | D-real 过度判 ready |
| dup (4) | 0/4 | 0/4 | 0/4 | gold 与 side candidate 不匹配 |
| hardneg (4) | 0/4 | 0/4 | 0/4 | gold 与 side candidate 不匹配 |

### 2.5 关键发现

1. **D-real 与 C-new 在 route 上打平（55% vs 55%），优于 D-scripted（50%）**。差异全部在 question 与 feature 两处。

2. **Guardrail 是 D-real 在 question 上的真正优势**：`rw-question-10764` 与 `rw-question-67018` 两例，模型先给出 `docs_help`，guardrail 检测到「文档引用与当前问题缺少直接关联」后**降级回 `needs_info`**（与 gold 一致）。C-new/D-scripted 在这两例分别错判 `docs_help`。这不是"失败"，是 guardrail 正确拦截过度自信。

3. **D-real 在 feature 上过度自信**：`rw-feature-32076`（scikit-learn TargetEncoder cross-fitting）被 D-real 判为 `ready_for_coding` 并给出完整维护方案，但 gold 是 `needs_info`。C-new/D-scripted 都正确判 `needs_info`。这是「Agent 把该澄清的 feature 当成可开发」的失败模式。

4. **dup 与 hardneg 三种策略均 0/4**：这是 gold 校准问题（V4 side-candidate 不会自动 confirmed_duplicate；hardneg 的 ready_for_coding gold 可能偏强），不是任一策略的单独失败。

5. **Replan 双刃剑**：`rw-question-67018` 靠 replan（code→docs）救回正确；`rw-feature-32076` 却因 replan 走向过度开发。D-real 平均 replan 0.2，低于 D-scripted 的 0.45（D-real 用一次更准的规划，不靠反复重试）。

## 3. Latency / Token / Cost

- D-real P50 latency **17.6s**、P95 **34s**，是 C-new（81ms）的 **~217×**、D-scripted（193ms）的 **~92×**。
- D-real 平均每 case **~16.2k input + ~3.7k output tokens**。
- Cost = **NOT_MEASURED**：`deepseek-flash` 是账号自定义模型名，无公开定价；不做猜测。token 数已记录，可在拿到定价后回填。

## 4. Failure Analysis

全量 20 条 D-real **execution_success_rate 1.0**（无 Provider/API 失败）。smoke 阶段 `rw-hardneg-30938` 曾在 3-case 连续负载下出现一次瞬时 `ModelResponseError`（synthesis），单跑即成功（18.8s），判定为负载/瞬时故障，非系统性失败。已在结果 schema 增加 `error_message` 便于后续归因。

## 5. Human Review Packet

`artifacts/v4-manual-review/`：20 case × 3 策略（C-new/D-scripted/D-real）打乱为 output_1/2/3 的盲评表 `manual_quality_review.jsonl` + `key.jsonl` + `rubric.md`。评分项：Route Correctness 0/1、Evidence Grounding 1–5、Actionability 1–5、Implementation Plan Quality 1–5、Hallucination 0/1、Overconfidence 0/1、Would Maintainer Accept yes/no、Notes。

**状态：AWAITING_HUMAN_REVIEW**。Human Quality Score = NOT_MEASURED。本报告所有定性分析均为 CLAUDE-ASSISTED / MODEL-ASSISTED，非 HUMAN REVIEW。

## 6. 产品结论（对应 V4-B 八问）

1. D-real 是否比 C-new 更好？——**route 打平（55%）**，未明显更好。
2. 在什么 case 上更好？——**question**（guardrail 拦截 docs_help，4/4 vs C-new 3/4）。
3. 哪些 case 没必要启动 Agent？——**needsinfo（C-new 已 4/4）、dup/hardneg（Agent 也无法改善 gold 不匹配）**。
4. Agent 增加多少 latency？——**~17.6s P50，约 217×**。
5. Agent 增加多少 token？——**~16.2k input + 3.7k output / case**。
6. Agent 增加多少 cost？——**NOT_MEASURED**（无公开定价）。
7. Replan 是否救回失败 case？——**救回 1 例（question-67018），但也导致 1 例过度开发（feature-32076）**。
8. 是否把简单任务做复杂？——**是，feature-32076 是典型**。

**对应 V4-B 允许的三种结论之一：结果 B**（D-real 与 C-new 接近，但慢 ~217× 且贵，不构成默认启用 Agent 的理由）。建议：默认用固定 Workflow；Agent 的价值点在于 **guardrail 对 docs_help 的拦截**（可下沉到确定性路径）与**复杂长尾**，而非默认路径。

## 7. Known Limitations

- `deepseek-flash` 无公开定价，cost 无法可靠计算（NOT_MEASURED）。
- dup/hardneg 的 gold 路由与 V4 side-candidate 不匹配，route accuracy 不是校准后的产品质量指标；真正的质量结论需要人工盲评。
- `search_issues` 只返回比当前 issue 更早的历史 issue，可能漏掉「略新但仍早于 cutoff」的相关 issue。
- 人工评审尚未完成；任何质量打分目前都是 NOT_MEASURED。

## 8. 停止边界

V4-B 自动化评测已完成。不进入 V5 / Multi-Agent / GraphRAG / 换 Embedding / 换向量库 / 重新调冻结阈值。下一步只有：人工填写盲评表 → 若需再出最终质量结论。
