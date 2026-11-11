# Phase 10.2 Real Hard-Negative Safety Report

日期：2026-09-15
目标：验证「duplicate-first / composite」在真实高语义相似但非重复 Issue 上的安全性。未修改任何生产算法或 route policy，纯离线模拟。

---

## 数据

**114 条真实 hard-negative pair**（`eval_real_hardneg.jsonl`，sha256 `851c3e48...`），来自 `pandas-dev/pandas`（25）+ `scikit-learn/scikit-learn`（89）。

- 采集方式：同标题首关键词分组的 closed bug issue，两两 BGE-M3 相似度 ≥ 0.40，排除「duplicate of #对方」交叉引用。
- **Gold 分级：全部 weak_gold**。原因是 closing-PR/独立修复证据未能在 timeline API 可靠解析，无法确认「两个 issue 分别独立修复」。因此本文 FP 率是**上界估计**（weak gold 里可能混入少量「未在 body 标记、但实为 duplicate」的对）。

## 语义相似度分布（真实同关键词 issue 对）

| bucket | 数量 | possibly_related | semantic rescue |
|---|---|---|---|
| 0.40–0.45 | 1 | 0% | 0% |
| 0.45–0.55 | 20 | 100% | 95% |
| 0.55–0.65 | 37 | 100% | 84% |
| 0.65–0.75 | 33 | 100% | 27% |
| >0.75 | 23 | 100% | 4% |

**关键发现**：真实「同关键词」issue 对能达到 0.55–0.75 甚至 >0.75 的语义相似度，且**在 0.45 以上几乎 100% 触发 possibly_related**。semantic rescue 在 0.45–0.65 区间触发最猛（84–95%），>0.65 后转为 lexical 触发（同关键词，lexical≥0.35 接管）。

## Route Policy 在真实 hard negative 上的 FP 率（114 对）

| Policy | FP rate（误送 duplicate_review） |
|---|---|
| A（needs_info-first） | **14.0%** |
| B（duplicate-first） | **99.1%** |
| C（semantic-gated） | 52.6% |
| D（composite，路由同 B） | 99.1% |

False Reviews per 100 issues：A=14%、C=52.6%、B/D=99.1%。

## 回答 8 个问题

**1. 当前 duplicate-first 在真正高语义 hard negative 上 FP 多高？**
**99.1%**。几乎每个「同关键词 + 高相似」的非重复 issue 对都会被送进 duplicate_review。

**2. Phase 10.1 的 10.2% False Review Rate 是否被低估？**
**是，严重低估。** Phase 10.1 的 hard negative 是「同首关键词」弱代理，语义相似度低，FP 只有 10.2%；Phase 10.2 用真实高语义 hard negative，纯 duplicate-first 的 FP 是 99.1%。**Phase 10.1 的「duplicate-first 零 wrongly_changed」是伪结论**，建立在弱代理上。

**3. semantic similarity 越高是否反而更危险？**
**是。** 0.45 以上几乎 100% 触发 possibly_related。所以「提高 semantic threshold」无法安全地挡住 FP——因为真实 hard negative 的相似度分布和真 duplicate 高度重叠（这正是 Phase 8 阈值分析的结论在真实数据上的复现）。

**4. semantic-gated 是否真的更安全？**
**比纯 duplicate-first 安全（52.6% vs 99.1%），但仍过高。** semantic-gated 在 0.45–0.65 区间仍有 84–95% 的 rescue 触发，挡不住大量 hard negative。

**5. Composite 相比纯 duplicate-first 的实际产品价值是什么？**
不是「更少误报」（路由同 B，FP 也 99%），而是**误报后的可续接性**：113 个 possibly_related 候选里 97 个（86%）是 incomplete，意味着「如果人工判定为非重复，系统已保留了 missing_info，可以直接续接 request_more_info 而无需重新分诊」。这个 Fallback Continuity Rate = 86% 是 Composite 的真实价值——但它解决的是「误报后的体验」，不是「误报本身」。

**6. 是否已经有足够证据进入 V3 修改生产路由？**
**是，且结论方向明确：不要做 naive duplicate-first。** 证据链完整：Phase 10（瓶颈是 route policy）→ Phase 10.1（duplicate-first 召回大涨但基于弱代理）→ Phase 10.2（真实 hard negative 上 duplicate-first FP 99%）。

**7. 如果可以，V3 应具体采用哪种 Route Policy？**
**不是四个选项里的任何一个「自动路由」方案，而是「保留 needs_info 为 primary + 把 possibly_related 作为 secondary candidate（人工确认）+ 保留 missing_info」**。即：
- primary_route = needs_info（维持 FP 14% 的安全边界）
- 附加 `possibly_related_candidates = [#N]`（semantic rescue 命中的，供维护者一键确认）
- 附加 `missing_info = [...]`（供非重复时续接）
这本质上是把 Phase 10.1 的 D（Composite）**反过来**：duplicate 不抢占 primary route，而是成为需要人工确认的 side signal。这正好和「possibly_related 永不自动 confirmed_duplicate」的红线一致。

**8. 如果不可以，还缺什么证据？**
缺 **strong-gold hard negative**：有确凿「独立修复（不同 PR/commit）」证据的「高语义相似但非重复」对。当前全 weak gold，FP 率是上界估计。要精确量化，需要更强的 gold 信号（closing PR / root cause 组件 / 维护者明确说明）。

---

## 最终产品决策

结合 Phase 10 + 10.1 + 10.2：

| 维度 | A needs_info-first | B duplicate-first | C semantic-gated | D composite |
|---|---|---|---|---|
| Duplicate Recall | 0.258（低） | **0.855（高）** | 0.500（中） | 0.855（高） |
| Precision / Safety | **14% FP（安全）** | 99% FP（危险） | 52.6% FP（中） | 99% FP（危险） |
| Review Burden | 低 | 高（爆炸） | 中 | 高 |
| Explainability | 好 | 中 | 中 | 好 |
| Workflow Continuity | 无 | 无 | 无 | 86% |

**结论：四个选项都不是最优。正确方案是「needs_info 为 primary route + possibly_related 为人工确认的 side candidate + missing_info 保留」**——把 duplicate 从「自动路由」降级为「候选 + 人工确认」，既保住 needs_info-first 的 14% FP 安全边界，又通过 side candidate 把 Phase 10.1 证明的 37 个真重复「呈现」给维护者（而不是自动路由）。

**这才是 IssueGate 的定位闭环**：召回靠语义（Phase 7–10 证明 R@1 0.984），安全靠「不自动确认 duplicate」（Phase 10.2 证明自动确认会 99% FP），效率靠「side candidate + 一键确认 + missing_info 续接」（Phase 10.1 + 10.2 的 Composite 价值）。

---

## 一句话结论

Phase 10.2 把 Phase 10.1 的乐观拉回现实：**naive duplicate-first 在真实高语义 hard negative 上会 99% 误报，完全不可用**。但这不否定 Phase 10.1 的核心发现（37 个真重复确实被 needs_info 挡住了）——正确的解法不是「改优先级」，而是「把 duplicate 从自动路由降级为人工确认的 side candidate」。红线「possibly_related 永不自动 confirmed_duplicate」再次被真实数据证明是产品正确性而非保守。

**注**：本 benchmark 全 weak gold（缺独立修复证据），FP 率是上界估计；strong-gold hard negative 是进入 V3 前唯一还缺的数据。
