# V3 Side Candidate + HITL 设计文档

日期：2026-09-15
结论：GO-A（Primary Route + Side Candidate + Human Review + missing_info 共存）

---

## 为什么 V2 的单 route 模型有问题

V2 把「重复候选展示」和「主处理动作」耦合在同一个 `route` 枚举里：

- 一个 Issue 信息不全但又有高相似历史 Issue，只能二选一：`needs_info`（丢掉了重复提示）或 `duplicate_review`（丢掉了补信息请求）。
- Phase 10 真实数据证明：62 个真实 duplicate 里，37 个（60%）因为「信息不全 → needs_info-first」被路由到 needs_info，重复提示被系统性丢弃。
- Phase 10.2 证明：反过来把 possibly_related 直接路由成 duplicate_review，在真实高语义 hard negative 上 FP 高达 99%——因为 BGE-M3 similarity 分不开「同一 Bug」和「同主题不同 Bug」。

所以 V2 的「单 route」无法同时满足「召回」和「安全」。

## 为什么没有采用 duplicate-first

Phase 10.1 的乐观结果（duplicate-first 零 wrongly_changed）建立在弱 hard-negative 代理上。Phase 10.2 用真实高语义 hard negative 证明：duplicate-first 的 FP 是 99%，完全不可用。因此「改优先级」不是答案。

## 为什么 Semantic Retrieval 被定义为 Candidate Generator

Phase 7→10.3 的完整证据链：

- Strong duplicate 相似度 median 0.727（能召回真重复）。
- Strong hard negative 相似度 0.56（也落在同一区间，会误判）。
- 两者分布重叠 → similarity 只适合「召回候选」，不适合「下决策」。

所以 BGE-M3 / Hybrid Retrieval 的角色是 **Candidate Generator**，不是 **Duplicate Decision Maker**。

## Human Review 为什么必要

语义相似度分不开「同一 Bug」和「同主题不同 Bug」（Phase 8 阈值分析 + Phase 10.2/10.3 strong gold 都证明）。因此高相似候选必须由维护者确认，不能自动 confirmed_duplicate。

## 最终产品模型

```
Primary Route          Side Candidate           Secondary Action        Human Review
(确定性)               (语义召回)              (信息续接)              (人工确认)
ready_for_coding   +   possibly_related     +   review_related_issue  +  needs_human_review
needs_info                                             request_more_info
docs_help
duplicate_review   ←   只由 confirmed_duplicate（verified marker）触发
decline
```

三个概念彻底分离：

1. **Primary Route**：确定性规则决定主处理动作，语义不直接改它。
2. **Related Candidate**（`possibly_related: list[RelatedCandidate]`）：语义检索发现的可能相关 Issue，永远 possibly_related，绝不 confirmed。
3. **Human Review**：`needs_human_review` + `human_review_reasons`，让维护者确认 candidate 是否真重复。

## 三条红线保持不变

1. ready_for_coding 仍由确定性 Guardrail 决定（不靠 LLM/Embedding）。
2. 所有 candidate 必须引用真实 Evidence（`RelatedCandidate.evidence_id` 纳入 model_validator 校验）。
3. possibly_related 永不自动升级 confirmed_duplicate（测试锁定：semantic 0.99 无 marker 仍只 possibly）。

## V3 指标（Phase 10 真实 160 条）

| 指标 | 值 |
|---|---|
| Candidate Recall | 0.855 |
| Candidate Precision | 0.898 |
| Candidate Review Volume | 37% of issues |
| Blocked Duplicate Candidate Recovery | 1.000（37/37） |
| Wrong Route Caused by Candidate | 0 |
