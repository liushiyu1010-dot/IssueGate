# IssueGate V3 Side Candidate + HITL Implementation Report

日期：2026-09-15
结论：GO-A 已实现并验证。199 测试全绿。

---

## 1. V3 数据模型怎么变了？

- 新增 `RelatedCandidate`：`issue_number / title / url / relation / relation_score / lexical_similarity / semantic_similarity / retrieval_method / semantic_rescue / evidence_id / reason / requires_human_review / verified_duplicate`。
- `AnalysisResult` 新增 `possibly_related: list[RelatedCandidate]` 和 `secondary_actions: list[str]`（均 default，向后兼容）。
- `model_validator` 把 `possibly_related.evidence_id` 纳入引用校验（红线 2）。

## 2. primary route 是否保持兼容？

**是。** route 枚举和 needs_info-first 优先级不变；唯一变化是 `possibly_related → duplicate_review` 这条自动路由被移除（可能相关不再抢 route）。`duplicate_review` 现在只由 `confirmed_duplicate`（verified marker）触发。

## 3. RelatedCandidate 如何生成？

`heuristics.analyze_issue` 里，`_relation` 返回 POSSIBLY_RELATED 的证据 → 生成 `RelatedCandidate`（带 similarity + semantic_rescue + reason），排序后取 top-5。

## 4. Semantic Retrieval 现在影响什么？

只影响 `possibly_related` side candidate 的生成（高召回呈现可能相关 Issue），以及 `needs_human_review` 触发。

## 5. 它不再影响什么？

不再影响 `route`（不自动 duplicate_review）、不再影响 `confirmed_duplicate`（红线）、不再影响 `ready_for_coding`（确定性 Guardrail）。

## 6. Human Review 如何工作？

`possibly_related` 非空 → `needs_human_review = true`，`human_review_reasons` 记录 `semantic_related_candidate`（+ `low_lexical_high_semantic` 当 semantic_rescue）。`RelatedCandidate.requires_human_review = true`。前端展示「待确认」标记。

## 7. missing_info 如何与 possibly_related 共存？

`secondary_actions` 同时包含 `review_related_issue`（有 candidate 时）和 `request_more_info`（route 为 needs_info 时）。产品含义：「先看看是不是已有问题；如果不是，再补这些信息。」

## 8. blocked duplicate 是否成功恢复为 side candidate？

**是，1.000。** Phase 10 里 37 个被 needs_info-first 挡住的真实 duplicate，现在 100% 进入 `possibly_related`。

## 9. hard negative 是否仍会错误改变 route？

**否。** Wrong Route Caused by Candidate = 0。hard negative 即使进入 side candidate，也不改变 primary route。

## 10. confirmed_duplicate 红线是否通过测试？

**是。** `test_semantic_0_99_without_marker_cannot_confirm` 等 8 个新测试 + 原有红线测试全绿。

## 11–12. Candidate Recall / Precision / Review Volume？

| 指标 | 值 |
|---|---|
| Candidate Recall | 0.855（53/62） |
| Candidate Precision | 0.898（53/59） |
| Candidate Review Volume | 37%（59/160） |

## 13. Primary Route Accuracy？

0.487（V3 语义下，duplicate 不再计入 route 正确性——因为它由 candidate 表达而非 route）。

## 14. Wrong Route Caused by Candidate？

**0**。candidate 永不改变 route。

## 15. 全量测试多少通过？

**199 passed**（191 原有 + 8 新增 `test_related_candidates.py`）。

## 16. 哪些结果可以更新到简历？

- 实现「Primary Route + Side Candidate + Human Review」解耦架构，wrong-route-caused-by-candidate = 0。
- 语义检索作为 Candidate Generator：真实 GitHub 160 条上 Candidate Recall 0.855、Precision 0.898。
- blocked duplicate 恢复率 1.000（37 个被路由优先级挡住的真重复全部转成 side candidate）。
- confirmed_duplicate 红线 + 引用真实性 guardrail + 199 测试全绿。

---

## AI 产品经理总结

最初的设计是 **Retrieval → Route** 的错误耦合：检索到什么就试图通过路由「表达」出来，结果「信息不全的重复」和「同主题不同 Bug」在同一个 route 枚举里打架——要么丢召回（needs_info-first），要么爆误报（duplicate-first 99% FP）。

V3 改成三层解耦：

1. **Retrieval → Candidate**：语义检索只负责「把可能相关的 Issue 捞出来」，生成 `possibly_related`，不替人下结论。
2. **Decision Logic → Primary Route**：确定性规则负责「这个 Issue 该怎么处理」，语义不直接改它。
3. **Human → Duplicate Confirmation**：`confirmed_duplicate` 只来自人工/平台标记，高相似永远只是 `possibly_related` 候选。

这个架构同时解决了四个问题：

- **效果**：Candidate Recall 0.855，37 个被挡的真重复 100% 恢复为 candidate。
- **安全**：candidate 永不改 route，hard negative 不会造成错误路由。
- **审核效率**：Candidate Precision 0.898，89.8% 的候选是真重复，维护者扫一眼基本能确认。
- **可解释性**：前端/API 明确区分「可能相关（待确认）」vs「确认重复」，维护者一眼看懂系统为什么提示、为什么没有自动判重。

一句话：**召回交给语义，决策交给规则，确认交给人**——这是 IssueGate 作为「开发准入闸门」最正确的分工，也是 Phase 7→10.3 全部实验数据指向的唯一答案。
