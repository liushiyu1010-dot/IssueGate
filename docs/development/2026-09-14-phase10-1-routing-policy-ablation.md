# Phase 10.1 Routing Policy Ablation Report

日期：2026-09-15
方法：复用 Phase 10 已冻结的 160 条真实数据 + 已产生的 retrieval/relation/semantic_rescue 信号，只改变**路由决策策略**做离线反事实。未修改生产代码、未重跑 embedding、未调任何阈值。

## 决策表（160 条真实）

| Policy | Route Acc | Dup P | Dup R | Dup F1 | Needs P | Review Vol | False Rev Rate | Miss Rate | Rev/True Dup | 救回 37 条 |
|---|---|---|---|---|---|---|---|---|---|---|
| A（Current needs_info-first） | 0.588 | 0.842 | 0.258 | 0.395 | 0.553 | 19 | 0.158 | 0.742 | 1.2 | 0 |
| **B（Duplicate-first）** | **0.819** | 0.898 | **0.855** | **0.876** | **0.772** | 59 | 0.102 | 0.145 | 1.1 | 37 |
| C（Semantic-gated Dup-first） | 0.681 | 0.838 | 0.500 | 0.626 | 0.634 | 37 | 0.162 | 0.500 | 1.2 | 15 |
| D（Composite，路由同 B） | 0.819 | 0.898 | 0.855 | 0.876 | 0.772 | 59 | 0.102 | 0.145 | 1.1 | 37 |

## 回答 14 个问题

**1. 37 个 route-blocked duplicate 能救回多少？**
B/D 全救回（37/37）；C 救回 15（只救 semantic rescue 命中的）。

**2. 代价是多少 false duplicate review？**
B/D 的 false duplicate review rate = 0.102（59 条 review 里 6 条误报，其中 3 条来自 hard negative，3 条来自其它）。C 的 false rate 0.162（37 条里 6 条）。

**3. duplicate_review queue 增长多少？**
A 19 条 → B/D 59 条（3.1×）。但绝对量小（160 条里 59 条，37%）。

**4. 哪个 Policy 的 Duplicate F1 最好？**
B/D（0.876），远高于 A（0.395）和 C（0.626）。

**5. 哪个 Policy 的 Route Accuracy 最好？**
B/D（0.819）。

**6. 哪个 Policy 的人工审核效率最好？**
B/D 的 Reviews per True Duplicate = 1.1（略优于 A/C 的 1.2）。因为 B/D 用 3.1× 的 review 量换来了 3.3× 的 true duplicate 命中，效率不降反升。

**7. Composite Route 是否优于互斥单标签 Route？**
**是，而且数据强烈支持。** 37 个 route-blocked duplicate 全是「信息不全 + 真重复」。互斥单标签（A）把它们全压成 needs_info，Composite（D）能「先提示可能重复 #N，同时保留补充信息的请求」。这正是 37 个样本的产品需求。

**8. needs_info 与 duplicate_review 是否应该共存？**
**应该。** 数据证明 37/62 的真实 duplicate 同时满足「信息不全」和「有重复候选」。把二者设为互斥，等于系统性丢弃 37 个真重复。

**9. 当前单 route 数据模型是否成为产品限制？**
**是。** 单 route 枚举（needs_info / duplicate_review / ready_for_coding / docs_help / decline）无法表达「duplicate_review + 仍缺信息」的复合状态。这是 Phase 10 暴露的产品模型限制，不是算法限制。

**10. 推荐 V3 修改什么？**
1. **路由策略改为 duplicate-aware**：存在 possibly_related 时优先 duplicate_review（或至少 semantic rescue 命中时优先），把 missing_info 作为 secondary 动作保留（Composite）。
2. **数据模型支持复合信号**：primary_route + secondary_action / missing_info 并存。
3. （可选）收集真实「高语义不同 Bug」hard negative，补测 FP 风险。

**11. 不推荐 V3 修改什么？**
- 不动 BGE-M3 / BM25 / RRF / relation scoring（它们已不是瓶颈）。
- 不动 confirmed_duplicate 红线（仍只接受人工/平台标记）。
- 不动 Agent / Multi-Agent / Reranker。

## 五问决策（A–E）

**A. Current needs_info-first 是否应该保留？**
**不应该。** 它把 37 个真重复（占全部 duplicate 的 60%）压进 needs_info，且 Needs Precision 反而更低（0.553 vs B 的 0.772）——因为很多 needs_info 判定其实是「漏掉的 duplicate」。

**B. 纯 Duplicate-first 是否过于激进？**
**在 THIS 数据上不过激**（0 个 wrongly_changed、FalseRevRate 10%）。但必须加限定：本数据集的 hard negative 是「同首关键词」代理，语义相似度偏低，FP 风险被**低估**。真实「高语义不同 Bug」的 FP 率会更高。所以纯 duplicate-first 的安全边界还没测实。

**C. Semantic-gated Duplicate-first 是否更好？**
**作为保守默认更好**：只在 semantic rescue（高置信语义信号）命中时 override needs_info，DupF1 0.626（介于 A/B 之间），FP 风险可控。代价是只救回 15/37。

**D. Composite Route 是否最符合 IssueGate 产品定位？**
**是。** IssueGate 是「开发准入闸门」，维护者要的是「这个可能和 #N 重复，请确认；若不是，还缺 X 信息」这样的复合答复，而不是二选一。Composite（duplicate_review 为主 + missing_info 为辅）最贴这个定位。

**E. 哪种策略在效果/审核成本/可解释性/安全性之间最好？**
**推荐：Semantic-gated Composite**（= Policy C 的 gating + Policy D 的复合表达）：
- 效果：DupF1 0.626（保守）到 0.876（激进）之间，按 gating 强度可调。
- 审核成本：Review Volume 37~59，FalseRevRate 10~16%，可接受。
- 可解释性：`duplicate_review` + `semantic_rescue=true` + `missing_info=[...]` 一目了然。
- 安全性：仍只 possibly_related，confirmed_duplicate 红线不动，human review 保留。

## 典型 per-case（4 场景）

1. **duplicate 被 needs_info 挡住 → 救回**：`rw-dup-40257`（pandas）gold=duplicate_review，current=needs_info，sem=0.5915，rescue=True → B/C/D 救回。
2. **hard negative 被错误送 duplicate_review**：`rw-hardneg-35795` gold=ready_for_coding，B=duplicate_review，sem=0.4964（这是语义 gate 能挡住、纯 B 会误报的典型）。
3. **incomplete + true duplicate**：37 条（正好等于 route-blocked 数量）。
4. **incomplete + false semantic candidate**：仅 3 条（语义 gate 能进一步降低的 FP）。

## 核心结论

**Phase 10 说「瓶颈是路由策略」，Phase 10.1 验证了这个判断，并给出了量化答案：**

- 光是把路由从「needs_info-first」改成「duplicate-aware」，就能在**不碰任何检索/模型**的情况下，把 Duplicate Recall 从 0.258 提到 0.855、Route Accuracy 从 0.588 提到 0.819。
- 而且**零 wrongly_changed**、审核效率不降反升——因为真实数据上「possibly_related」本身是个高精度信号。
- 唯一要守住的安全边界是 hard negative FP 风险（本数据代理低估了），所以推荐 **Semantic-gated Composite**：semantic rescue 命中时才 override needs_info，且始终保留 missing_info 作为 secondary 动作、始终只 possibly_related 不 confirmed。

**一句话：V3 最该改的不是加模型，而是把「duplicate_review 与 needs_info 从互斥改成可共存、且 duplicate 优先」。这是零算法成本、收益最大的一步。**
