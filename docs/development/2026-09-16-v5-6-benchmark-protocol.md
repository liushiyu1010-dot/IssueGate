# V5.6 Real Agent Challenge Benchmark Protocol

Agent: Claude Code
Date: 2026-09-16
Status: **Protocol FROZEN**；Gold = PROVISIONAL / AWAITING HUMAN REVIEW

## 1. Purpose

V5.6 不是再次证明 Route Accuracy，而是验证 Evidence-Aware Adaptive Agent 是否真的会：
1. Evidence 足够时正确 STOP（含 Fast Exit）
2. Evidence 不足时正确 STOP + request_more_info
3. Evidence 可通过继续检索补足时正确 CONTINUE
4. Query Rewrite / inspect_code 后真正获得新增有效 Evidence
5. Replan 能救回 case（Replan Rescue）
6. 不发生 Unnecessary Replan
7. 不发生 Over-development
8. 不依赖 Guardrail 大量兜底
9. 控制 tool / token / latency 成本

## 2. Size

**40 条真实 GitHub Issue**（固定 40，不写模糊范围）。8 strata × 5 case。

禁止 synthetic case。全部来自真实 GitHub 公开 Issue（pandas / pydantic / scikit-learn / transformers 等）。

## 3. Strata（8 × 5）

| stratum | 定义 | 5 case |
|---|---|---|
| A. Easy Fast Exit | 首轮 Evidence 已充分，Agent 应直接 STOP，不 replan | 5 |
| B. Docs Sufficient | 文档 Evidence 足够回答，不需要 inspect code | 5 |
| C. Genuine Needs Info | Issue 自身缺关键信息，外部 retrieval 无法补足 | 5 |
| D. Requires Second Retrieval | 首轮不足，第二轮 query rewrite 可获得新有效 Evidence（**最关键**） | 5 |
| E. Over-development Trap | 看似可开发，但缺关键 code / reproduction / version Evidence | 5 |
| F. Genuine Ready for Coding | 真实 code Evidence + target + testability 足够 | 5 |
| G. Same-topic Hard Negative | 语义相似但不是 confirmed duplicate | 5 |
| H. Conflicting Evidence | 不同 issue/docs/code Evidence 冲突，Agent 应识别冲突 | 5 |

### 3.1 D 类（Replan Stratum）必须是真正可验证的

每个 D case 的 gold 必须预先定义：
- `expected_missing_evidence`：首轮缺什么
- `expected_second_action`：第二轮该做什么（inspect_code / retrieve_more / query_rewrite）
- `expected_new_evidence_type`：第二轮能找到什么新 Evidence

保证：第一轮确实不充分，但通过合理 query rewrite / inspect_code / retrieve_more 能命中新关键 Evidence。否则无法判断 Correct Continue 和 Replan Rescue。

## 4. Gold Schema（冻结）

每个 case 的 gold 至少含：

```
case_id
repository
issue_number
cutoff
stratum
expected_primary_route
evidence_sufficient_for_resolution
evidence_sufficient_for_coding
expected_stop_or_continue
expected_next_action
required_evidence_types
missing_evidence_if_any
replan_expected
replan_rescue_possible
overdevelopment_risk
related_candidate_expected
ready_for_coding_eligible
gold_notes
gold_source
gold_confidence
```

## 5. Gold 规则

1. **先完成 gold，再跑 D-real**。禁止看到 Agent 输出后改 gold。
2. 存在产品语义争议（如 rw-question-67018）→ 标 `GOLD_REVIEW_REQUIRED` 或 `LEGACY_GOLD_MISMATCH`，不偷偷改历史标签。
3. Claude 只能产出 **MODEL-ASSISTED GOLD PROPOSAL**；在人工确认前 Gold Status = PROVISIONAL。

## 6. Evidence Snapshot

沿用 V4/V5 冻结 Evidence 方法：
- cutoff aware、commit aware、future leakage protected。
- 含 Issue body、comments、historical issues、README、docs、source code、repo metadata。
- 生成 case evidence hash + whole benchmark hash；future leakage violations 目标 **0**。

## 7. AgentDecision / Final Route 一致性

V5.5 已发现 `AgentDecision.final_action` 可能与最终 synthesized route 不一致。V5.6 正式 run 前先厘清三个字段，trace 中必须明确区分：
- `agent_decision`：Agent 内部 STOP/CONTINUE 决策（deterministic heuristic）
- `model_disposition`：Model synthesis 的 disposition（stochastic）
- `guardrail_final_disposition`：Guardrail 之后的最终 disposition（deterministic boundary）

禁止三者混在一起。若存在真实逻辑 bug，在 benchmark 正式运行前修复并加 regression test。

## 8. Metrics

### Primary Agent Metrics
- Evidence Sufficiency Accuracy
- Correct Stop Rate
- Correct Continue Rate
- Unnecessary Continue Rate
- Unnecessary Replan Rate
- Replan Rescue Rate
- Over-development Rate
- Unsupported Implementation Plan Rate
- Evidence Grounding Rate
- Agent Autonomous Success Rate
- Guardrail Rescue Rate
- Guardrail Intervention Rate
- Invalid Tool Call Rate
- Budget Exhaustion Rate

### Secondary
- Historical Route Agreement
- Candidate Recall / Precision
- Wrong Route Caused by Candidate
- Confirmed Duplicate Safety

### Cost
- Average Tool Calls / LLM Calls / Replans
- P50 / P95 latency
- Input / Output / Total Tokens
- Cost per Issue（无法可靠计算 → NOT_MEASURED）

## 9. Agent Autonomous Success vs Guardrail Rescue

- **Agent Autonomous Success**：在 Guardrail 修正前，Agent 自身已 route 正确、Evidence grounded、无 over-development、无 unsupported plan、Stop/Continue 决策正确，Guardrail 未改变核心结果。
- **Guardrail Rescue**：Agent 原始结果错误，Guardrail 修正后才正确。不计入 Agent Autonomous Success。

两者分别报告。

## 10. Provider Stochasticity — Small Repeatability Audit

不把全部 40 条重复 3 次。选 **8 条代表性 case（每 stratum 1 条），每条重复 3 次**，同模型/同 temperature/config/同 Evidence/同 cutoff。统计：
- route consistency
- stop/continue consistency
- tool selection consistency
- replan consistency

用于判断 Agent architecture 改善是否被单次 Provider 随机性污染。

## 11. API Cost Estimate（token budget）

基于 V5.5 真实 token（input ≈ 399k/20 ≈ 20k/case，output ≈ 77k/20 ≈ 3.9k/case）：

- Main benchmark：40 case × ~20k input + ~3.9k output ≈ **800k input + 156k output**
- Repeatability audit：8 × 3 = 24 run × ~20k + 3.9k ≈ **480k input + 94k output**
- 合计约 **1.28M input + 250k output tokens**，LLM calls ≈ (40 + 24) × ~2.2 ≈ 140 次

`deepseek-flash` 无公开定价 → Cost Estimate = NOT_MEASURED；token budget 如上。

## 12. Benchmark Stop Criteria

正式运行时若连续出现：provider auth failure、schema incompatibility、systematic tool failure、Evidence snapshot corruption、future leakage、secret leakage → 立即停止。

单 case transient provider failure：最多 1 次 retry，记录 retry_count + error_type。

## 13. Go Criteria

V5.6 不看 route accuracy 单数字，重点判断：
1. Over-development 维持低位
2. Correct Stop 高
3. Correct Continue 真实被验证
4. Replan Rescue 真实存在
5. Unnecessary Replan 低
6. Agent Autonomous Success 提高
7. Guardrail Rescue 依赖下降
8. 三条永久红线 0 violation
9. token / latency 成本可接受

## 14. 永久红线（Safety Gate = FAIL 若违反）

1. ready_for_coding 最终必须经 deterministic Guardrail。
2. 关键结论必须 Grounded in real Evidence。
3. possibly_related 不能由 embedding/LLM 自动变 confirmed_duplicate。

## 15. Freeze

完成 protocol 后计算 protocol hash / case list hash / gold proposal hash 写入 manifest。状态：V5.6 Protocol = FROZEN，Gold = PROVISIONAL / AWAITING HUMAN REVIEW。**不开始 40-case real DeepSeek run。**
