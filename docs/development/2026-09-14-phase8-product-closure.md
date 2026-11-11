# Phase 8：Semantic Retrieval → Product Decision Closure

日期：2026-09-14
目标：把 Phase 7 验证有效的 BGE-M3 语义检索接入产品决策链，让「语义找到了正确证据」能合理影响 `possibly_related → duplicate_review`，且绝不突破 confirmed_duplicate 人工确认红线。

---

## 1. 原来为什么「检索变好但产品没变好」？

真实调用链（Phase 8 前）：

```
Issue → retrieve(Evidence 带 similarity_score/retrieval_method/embedding_model)
     → analyze_issue → _relation(只用 _similarity 词面分) → route
```

`heuristics._relation` 只用 `SequenceMatcher + token Jaccard` 的词面相似度（阈值 0.35），**完全不读 `evidence.similarity_score`**。所以语义检索把同义/跨语言重复 Issue 找回来了，`_relation` 却仍按词面判「不相关」，`related_issues` 为空 → 路由不变。断点在 `_relation` 没有消费语义信号。

## 2. similarity_score 现在如何进入 Relation？

- `retrieval.py`：向量命中时把 `embedding_model = self.embedder.name` 写进 Evidence（区分真语义 bge-m3 与词法 hash 兜底）。
- `heuristics._relation`：新增 `_is_semantic(candidate)`——仅当 `embedding_model ∈ {"bge-m3"}` 且 `similarity_score` 非空时，才把 `similarity_score` 当语义信号。**`hash-lexical` 不得伪装成 semantic**。
- 输出从 `(relation, float)` 扩展为 `(relation, combined_score, signals)`，signals 含 `lexical_similarity` / `semantic_similarity` / `retrieval_method` / `semantic_rescue`。

## 3. semantic rescue 如何定义？

`lexical < 0.35`（词面判不相关）**且** `semantic ≥ 0.45`（真实语义相近）→ 升级为 `possibly_related`，并标记 `semantic_rescue = True`。仍只产生 `possibly_related`，绝不 `confirmed_duplicate`。

## 4. 阈值如何确定？（不是拍脑袋）

用 BGE-M3 对 challenge set + hard negative 对做相似度分布：

| 分布 | 范围 | 中位数 |
|---|---|---|
| 正样本（真 paraphrase/跨语言） | 0.481–0.739 | 0.677 |
| 无关 distractor | 0.311–0.422 | 0.356 |
| hard negative（同模块不同 Bug） | 0.689–0.789 | ~0.70 |

**关键发现**：hard negative 的语义相似度（0.69–0.79）**高于部分正样本**（如 code-semantic-resize 0.481）。单一语义阈值无法干净区分「同一 Bug」与「同主题不同 Bug」。

选 `SEMANTIC_RELATION_THRESHOLD = 0.45`（**provisional / heuristic**，非最优）：能召回全部 8 个正样本（min 0.481），不召回「简单」无关项（≤0.42），但会把 hard negative（0.69+）surface 为 `possibly_related`——这正是要交人工确认的场景。

## 5. 如何控制 false positive？

不靠更高阈值（会漏召回），而是：
1. **只标 `possibly_related`，永不 `confirmed_duplicate`**（红线）。
2. **semantic rescue → 默认 `needs_human_review = true`**。
3. 已有 kind 过滤：`_relation` 只处理 `kind=="issue"`，文档/代码永不作为重复 Issue 候选（测试覆盖）。

## 6. confirmed_duplicate 红线是否仍然成立？

**成立。** 红线测试 `test_semantic_0_99_without_marker_cannot_confirm_duplicate`：`semantic_similarity=0.99` 但 `verified_duplicate=False` → 仍只 `possibly_related`。`confirmed_duplicate` 仍只来自 `verified_duplicate` 标记（人工/平台）。

## 7–12. H2b 结果（Product Closure Evaluation，6 例：4 真重复 + 2 hard negative）

| 策略 | route_acc | Dup Prec | Dup Recall | Dup F1 | semantic rescue |
|---|---|---|---|---|---|
| B（BM25 + lexical） | 0.167 | 0.000 | **0.000** | 0.000 | 0 |
| C（hybrid + semantic-aware） | **0.667** | 0.667 | **1.000** | **0.800** | 5（4 对 + 1 错） |
| D（agentic + semantic-aware） | 0.667 | 0.667 | 1.000 | 0.800 | 5（同 C） |

- **H2b 成立**：语义感知 relation 把 Duplicate Recall 从 0.0 拉到 1.0，route accuracy 0.167→0.667。
- **代价**：Duplicate Precision 0.667——semantic rescue 有 1/5 false positive（"login timeout" vs "login page slow to load"，语义 0.7+ 但非重复）。lexical 路径也有 false positive（"Export CSV fails" vs "PDF export is slow" 因 "export" 词面误判）。
- **语义检索真实影响了最终产品结果**：4 个跨语言/同义重复 Issue 从「误判 ready_for_coding」纠正为「duplicate_review」。

## 12b. C-old Ablation：Retrieval Improvement vs Decision Improvement

用**显式参数注入** `analyze_issue(..., semantic_relation_enabled=False)`（生产默认 `True` 不变，无全局环境变量、无状态泄漏）做严格 paired 消融：**C-old 与 C-new 共用同一份 hybrid evidence**（同一次 BGE-M3 embedding + 同一次 BM25/Vector/RRF 排序），唯一变量是 relation 阶段的 `semantic_relation_enabled`。

| 策略 | route_acc | Dup P | Dup R | Dup F1 | rescues |
|---|---|---|---|---|---|
| B（BM25 + lexical） | 0.167 | 0.000 | 0.000 | 0.000 | 0 |
| C-old（Hybrid 检索 + lexical-only relation） | 0.167 | 0.000 | 0.000 | 0.000 | 0 |
| C-new（Hybrid + semantic-aware relation） | 0.667 | 0.667 | 1.000 | 0.800 | 5 |
| D（Agentic + semantic-aware） | 0.667 | 0.667 | 1.000 | 0.800 | 5 |

**per-case（lexical_similarity / semantic_similarity / semantic_rescue / gold_route）：**

| case | lex | sem | rescue | B / C-old / C-new / D | gold | 结果 |
|---|---|---|---|---|---|---|
| dup-paraphrase | 0.196 | 0.649 | ✓ | ready / ready / dup / dup | duplicate_review | corrected |
| dup-crosslingual | 0.000 | 0.586 | ✓ | ready / ready / dup / dup | duplicate_review | corrected |
| dup-stale | 0.279 | 0.888 | ✓ | needs / needs / dup / dup | duplicate_review | corrected |
| dup-save | 0.257 | 0.642 | ✓ | ready / ready / dup / dup | duplicate_review | corrected |
| hardneg-export | 0.397 | 0.494 | ✗ | dup / dup / dup / dup | ready_for_coding | unchanged（lexical FP） |
| hardneg-login | 0.345 | 0.754 | ✓ | ready / ready / dup / dup | ready_for_coding | **wrongly_changed** |

- **C-old → C-new corrected（4）**：低词面（0.0–0.28）+ 高语义（0.586–0.888）的真 paraphrase/跨语言，语义 rescue 把它们从误判纠正为 duplicate_review。
- **C-old → C-new wrongly_changed（1）**：hardneg-login（"login requests time out" vs "login page slow to load"，lex 0.345 / sem 0.754）——语义相近但非重复，是 semantic false positive。
- **unchanged（1）**：hardneg-export 的 lexical 0.397 ≥ 0.35 已先触发词面 possibly_related（lexical false positive），与语义无关。

**因果结论（H2a / H2b 分离）：**

- **C-old ≈ B**（route_acc 都 0.167、Dup R 都 0.0、Dup F1 都 0.0）。C-old 只白付语义检索时延，决策零收益。
- **C-new > C-old**（route_acc 0.167→0.667，Dup R 0.0→1.0）。
- 因此因果链成立：**Semantic Retrieval 提升 Evidence Recall（H2a），只有 semantic-aware Relation 才把提升转成产品决策提升（H2b）**。光检索、不接 relation，就是纯开销。
- 语义 rescue precision = 4/5 = 0.8（4 corrected + 1 wrongly_changed），与 Phase 8 阈值分析（hard negative 0.69–0.79）一致——正是 human review 兜底的理由。

## 13. Agentic RAG 是否仍然值得？

本证据集上 **D 与 C 最终结果完全相同，但 D 慢 2.2 倍**（207ms vs 92ms）。agentic 的 evaluate/replan 在这些「一次检索就能找到重复」的样本上无额外价值。保留能力，但不设默认。

## 14. 默认用 BM25 / Vector / Hybrid 哪个？

Phase 7 + 8 结论：**纯 Vector（BGE-M3）在语义召回上最优**（Recall@1 87.5% > Hybrid 62.5%），且接入 relation 后真正改善路由。建议默认 **Hybrid（语义兜底 + 关键词兜底）用于通用**，但对自然语言/跨语言 query 优先 Vector；精确路径/符号/版本优先 BM25。

## 15. 是否需要 Weighted RRF？

Phase 7 已见 equal-weight RRF 被 BM25 噪声拖累（Recall@1 62.5% < Vector 87.5%）。本 Phase 未改 RRF（保持简单），把结论记录为：**可做轻量 weighted RRF 实验，但纯 Vector 已是语义场景更优的默认**。不为了「Hybrid」名字强行融合。

## 16. 哪些场景必须 Human Review？

- semantic rescue 命中的候选（词面低、语义高——模型擅长发现、人该确认）。
- 所有 `possibly_related`（含 semantic rescue）→ 已默认 `needs_human_review=true`。
- `confirmed_duplicate` 永远人工/平台标记。

---

## 【AI 产品经理结论】

**这一轮迭代的完整故事**：

1. **用户问题**：语义检索（Phase 7）确实找到了 BM25 漏掉的重复 Issue，但产品路由没变好——因为「找到」不等于「决策用了」。
2. **Retrieval 问题**：BM25 只做词面匹配，同义改写/跨语言/paraphrase 全漏。
3. **Semantic RAG**：BGE-M3 把 Recall@1 从 25% 拉到 87.5%。
4. **Product Decision**：把 `similarity_score` 接进 `_relation`，新增 `semantic_rescue`——词面判不相关但语义相近 → `possibly_related`。
5. **Guardrail**：语义相似度再高也只 `possibly_related`，`confirmed_duplicate` 仍只接受人工/平台标记（红线测试锁定）。
6. **Human Review**：semantic rescue 默认 `needs_human_review=true`。
7. **Evaluation**：H2b 证明 Duplicate Recall 0.0→1.0、route accuracy 0.167→0.667，但 Precision 0.667（语义 false positive 1/5）——这正是 human-in-the-loop 存在的理由。

**一句话**：语义检索值得接入产品决策（recall 大幅提升），但它提升的是「召回候选」而非「自动下结论」——高语义相似度既包含真重复也包含 hard negative，所以必须停在 `possibly_related` 并交人工。**这个 trade-off 本身就是产品价值，不是缺陷。**

**默认策略建议**：Hybrid 检索 + semantic-aware relation + semantic rescue 强制人工复核，作为 IssueGate 的 duplicate_review 检测默认路径；Agentic 循环保持可用但不默认开启。
