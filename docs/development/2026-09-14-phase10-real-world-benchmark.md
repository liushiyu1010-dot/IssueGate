# Phase 10 Real-world Benchmark Report

日期：2026-09-14
目标：构建独立的、多仓库、真实 GitHub Issue Benchmark，验证 V2 是否泛化到真实项目，**不混入合成数据**。

---

## 1. 实际多少条真实 Issue？

**160 条**，全部 `is_real=true`，无合成补量。

## 2. 来自几个 repository？

**4 个**：`pandas-dev/pandas`（89）、`pydantic/pydantic`（45）、`scikit-learn/scikit-learn`（19）、`huggingface/transformers`（7）。

## 3. 数据分布？

| 类别 | 数量 |
|---|---|
| true duplicate | 62 |
| hard negative（同关键词代理） | 20 |
| needs_info | 30 |
| feature | 23 |
| question/doc | 25 |

## 4. Gold 如何获得？

- **duplicate**：GitHub 维护者明确「duplicate of #N」标记（body/comment 正则），非 embedding 相似度自标。
- **needs_info / feature / question**：GitHub 标签（`needs info`/`enhancement`/`question`/`documentation`）。
- **hard negative**：同 repository + 同标题首关键词 + 不同 issue + 无 duplicate 交叉引用的代理（已如实标注，可能含噪声）。

## 5. B / C-old / C-new / D（160 条真实）

| 策略 | Route Acc | Dup P | Dup R | Dup F1 |
|---|---|---|---|---|
| B（BM25+lexical） | 0.506 | 0.600 | 0.048 | 0.090 |
| C-old（Hybrid+lexical） | 0.506 | 0.600 | 0.048 | 0.090 |
| C-new（Hybrid+semantic-aware） | **0.588** | 0.842 | **0.258** | **0.395** |
| D（Agentic+semantic-aware） | 0.575 | 0.875 | 0.226 | 0.359 |

Retrieval（62 dup）：BM25 R@1=0.919 → Hybrid **R@1=0.984**。

## 6. H2a 在真实数据上是否成立？

**成立。** Hybrid Recall@1 0.984 vs BM25 0.919——语义检索在真实 duplicate 上仍稳健（且这 62 条真实 dup 里只有 1 条 retrieval miss）。

## 7. H2b 在真实数据上是否成立？

**成立但较弱。** C-new dup_R 0.258 vs C-old 0.048（5.4 倍）。但绝对 recall 只有 26%，因为**大部分已检索到+已判相关的 duplicate 被路由策略挡在了 needs_info**（见 #11）。

## 8. Semantic Rescue Precision？

**0.875**（32 次 = 28 对 + 4 错）。比合成 hard negative 的 0.62 高很多（见 #9 的方法学说明）。

## 9. Hard-negative FP Rate？

**15%**（3/20）。但要注意方法学：真实 hard negative 是「同首关键词」代理，语义相似度通常**低于**我合成的 hard negative（后者刻意造了「login timeout vs login page slow to load」这种语义 0.7+ 的难例）。所以：

- 合成 hard negative FP 率 89% → **高估**了真实语义 FP 风险。
- 真实代理 hard negative FP 率 15% → **低估**了真实语义 FP 风险。
- **真相在这两者之间**。要得到真实数字，需要「高语义相似但不同 Bug」的 curated 对，这是 V3 该做的数据工作。

## 10. real duplicate Recall？

**0.258**（62 条里 C-new 抓到 16 条）。远低于合成 dup 的 0.773。

## 11. 为什么漏掉 duplicate？（FN 归因，46 条）

| 原因 | 数量 |
|---|---|
| A: retrieval miss | 1 |
| B: retrieved but relation miss | 8 |
| **C: relation OK but route blocked（needs_info-first）** | **37** |
| D/E: 其它 | 0 |

**核心发现**：80%（37/46）的 duplicate 漏判，不是检索问题（R@1 0.984），也不是语义 relation 问题（已触发 rescue/lexical），而是**路由策略的 `needs_info` 优先级把「信息不全的 bug」先路由走了**，根本没轮到 duplicate_review 分支。

## 12. needs_info-first 影响多大？

**决定性。** 它是真实 duplicate recall 只有 0.258 的首要原因。修复路由顺序（例如：即使信息不全，若发现高置信 duplicate 候选也优先提示 duplicate）比任何 retrieval/embedding 优化更能提升真实 recall。

## 13. 当前 semantic relation 是否适合作为默认 route？

**适合作为 candidate generation，不适合作为「自动路由到 duplicate_review」的默认判据。** 理由：
- 它能把 recall 从 0.048 提到 0.258（真实且无回归）。
- 但绝对 recall 仍低，且语义 FP 风险在真实难例上未充分测出（见 #9）。
- 更稳妥：semantic rescue → possibly_related + needs_human_review，人工确认后再决定。

## 14. 是否只能作为 candidate generation？

**是。** 真实数据上 semantic rescue precision 0.875（当前代理口径），但真实难例（高语义不同 Bug）的 FP 率未知且可能更高。作为 candidate + 人工复核是最稳妥的产品定位。

## 15. Human Review 工作量是否可接受？

**可接受。** 真实数据上 semantic rescue 只有 32 次（160 条里 20%），其中 28 次是对的、4 次是误报。也就是说：每 5 条 issue 约 1 条需要人工复核，且 87.5% 的复核是「确认重复」（有价值）。这个工作量对一个「开发准入闸门」是合理的。

## 16. D 的失败有多少来自 Agent 本身，多少来自 scripted evaluation harness？

**主要是 scripted harness 限制，不是 Agent 本质缺陷。** D dup_R 0.226 < C-new 0.258，差值来自 ScriptedDeepSeek 无法在无 code 证据时产出 maintenance_plan，导致 ready 用例被 guardrail 降级。**当前 D 未使用真实 DeepSeek/LLM planner，不能据此得出「Agentic RAG 本质更差」的结论**——只能得出「离线脚本化 harness 下 D 不优于 C-new」。

## 17. 哪些指标现在可以真实写进简历？

- **真实 GitHub（4 仓库、160 条）**：Hybrid 语义检索 Recall@1 0.984（BM25 0.919）。
- 语义感知 relation 把真实 duplicate recall 从 0.048 提到 0.258（5.4×），且 semantic rescue precision 0.875。
- 错误归因：80% 的真实 duplicate 漏判源于路由策略 needs_info-first，而非检索——这是有产品洞察力的发现。
- 48→160 条真实 GitHub duplicate gold（pandas/pydantic/sklearn/transformers）。

**不能写的**：合成集的 0.773 dup recall（高估）、D 的 route_acc（scripted harness artifact）、绝对「语义 FP 率」（真实难例未测）。

---

## 最终结论

真实数据把 V2 的结论收敛到了一个更诚实、也更有产品价值的结论：

1. **语义检索（H2a）在真实数据上稳健**：R@1 0.984。
2. **语义感知 relation（H2b）确实把召回转成路由**：dup_R 0.048→0.258，且无回归（precision 还从 0.60 提到 0.84）。
3. **但真正的瓶颈不再是检索或 relation，而是路由策略**：needs_info-first 挡掉了 80% 的 duplicate 增益。这是 Phase 10 最重要的发现——**下一轮最该改的不是 embedding/reranker，而是「信息不全但发现高置信重复时，优先提示重复」的路由顺序**。
4. **hard negative 的真实 FP 风险仍未测准**：合成高估（89%）、代理低估（15%），需要 curated「高语义不同 Bug」对（V3 数据工作）。
5. **Agentic 在离线 harness 下不优于固定 Hybrid**，且其「更差」主要是脚本化 planner 限制，不是本质缺陷。

一句话：**Hybrid RAG + semantic-aware relation 在真实 GitHub 上确实有价值（recall 5.4×、precision 0.84），但它当前的上限被路由策略卡住了；而语义 FP 的真实风险还需要更好的 hard negative 数据才能说清。**
