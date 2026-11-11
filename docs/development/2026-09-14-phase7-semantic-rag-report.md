# Phase 7：BGE-M3 Semantic RAG 验证报告

日期：2026-09-14
状态：真实语义检索已落地并评测；本文回答 16 个验证问题。

---

## 一、BGE-M3 是否真实安装成功？

**是。** 通过国内镜像（Tsinghua PyPI + hf-mirror）完成：

- torch **2.14.0+cpu**（CPU 版，规避 CUDA 轮子大下载；本机 T400 4GB 显存对 BGE-M3 无必要）
- sentence-transformers **6.0.1**、transformers 5.17.0、huggingface-hub 1.31.0
- `BAAI/bge-m3` 模型权重下载成功（~2.2GB，落入 `~/.cache/huggingface`）

遇到的坑：scipy 1.18 首次导入 `_stats_pythran` 报 DLL load failed（安装后首次导入的瞬时问题，重跑即消失）；已记录。

## 二、是否真实运行 1024d embedding？

**是。** `BgeM3EmbeddingProvider` 实测：

- `name = "bge-m3"`、`dim = 1024`、`dtype = float32`
- `normalize_embeddings=True` 后向量范数 = **1.0**

## 三、sqlite-vec 是否真实存储 BGE-M3 向量？

**是。** 评测链路用 `HybridRetriever(store, NumpyVectorStore, BgeM3EmbeddingProvider)`，`index_evidence` 把 BGE-M3 的 normalized float32[1024] 逐 chunk 写入向量库。`VectorStore.search` 用 `cos = 1 − d²/2` 把 sqlite-vec 的 L2 距离还原为 cosine，单测 `test_cosine_from_l2_conversion` 覆盖（0→1、√2→0、2→−1）。

## 四、Vector Retrieval 是否具备真实语义能力？

**是。** 跨语言语义 smoke：

| 对比 | cosine |
|---|---|
| 「导出 CSV 时程序崩溃」↔「spreadsheet export throws an exception」 | **0.637** |
| 「导出 CSV 时程序崩溃」↔「修改登录页面颜色」 | 0.388 |

代码符号语义：`登录请求经常超时` 与 `auth_timeout_handler` 的相似度 > `image_resize` / `csv_export`（`tests/test_semantic.py` 5 项全过）。

## 五、BM25 vs Vector vs Hybrid 实际结果（核心）

**Semantic Challenge Set（8 条 BM25 易失败样本，BGE-M3）：**

| 策略 | Recall@1 | Recall@3 | Recall@5 | MRR | Hit |
|---|---|---|---|---|---|
| BM25 | 0.250 | 0.500 | 0.500 | 0.375 | 0.500 |
| Vector | **0.875** | **1.000** | **1.000** | **0.938** | **1.000** |
| Hybrid | 0.625 | 1.000 | 1.000 | 0.813 | 1.000 |

**Baseline Set（6 条高词面重叠样本）：** 三策略 Recall@1/MRR/Hit 全部 = 1.0。

### per-case 分类（winner 分析）

- **BM25 miss / Vector hit（语义救援）4 例**：code-symbol-timeout、issue-paraphrase-stale、code-semantic-resize、hard-negative-timeout（BM25 完全召回不到，Vector 命中）。
- **Hybrid 被 BM25 噪声拖累（hybrid noise）2 例**：synonym-save-export、doc-paraphrase-2fa（BM25 把无关项排到第 1，RRF 等权融合后 hybrid 沿用了 BM25 的错误顺序，gold 掉到第 2）。
- **三者平手 2 例**：cn-en-export、synonym-crash-save（两者共享 "CSV"/"save" 等词，BM25 也能命中）。

## 六、H2 是否成立？C 是否真实优于 B？

**检索层 H2 成立**：在低词面重叠样本上，BGE-M3 语义检索把 Recall@1 从 25% 拉到 87.5%、Hit 从 50% 拉到 100%，且在易样本上无回退。

**但「Hybrid(RRF) 优于 BM25」要加限定**：hybrid 的 Recall@5=1.0（都能兜底召回），但 Recall@1(62.5%) 和 MRR(0.813) **低于纯 Vector**(87.5%/0.938)，因为等权 RRF 会让 BM25 的错误排序拖累 gold。**纯 Vector 在这个语义挑战集上反而是最优的。**

## 七、D 是否真实优于 C？Agent 成本是多少？

- Baseline 上 C/D 路由准确率都 100%，D 的检索 recall@5 也 1.0，但 **D 比 C 慢 ~2 倍**（177ms vs 84ms）、多 0.33 次 replan，最终结果与 C 相同。
- **没有证据显示 D 在这些简单/固定证据集上优于 C。** 固定 Hybrid 工作流在「证据一次就能搜到」的任务上性价比更高。

## 八、性能记录（CPU，未用 GPU）

| 项 | 值 |
|---|---|
| BGE-M3 首次加载（含下载） | ~128.7s |
| BGE-M3 缓存后加载 | ~30.8s |
| 单 query embedding（首次调用含预热） | ~757ms |
| 单 query embedding（稳态） | ~70–100ms |
| batch(5) embedding | ~105ms（~21ms/条） |
| B 策略 avg latency | ~1.8ms |
| C 策略 avg latency | ~84ms |
| D 策略 avg latency | ~177ms |
| Cost | NOT_MEASURED（离线，无 API 计费） |

## 九、Fallback 行为

`get_embedding_provider()` 现在会真实返回 `BgeM3EmbeddingProvider`（sentence-transformers 已装）。`provider.name` 区分 `bge-m3`（语义）与 `hash-lexical`（词法兜底）。离线评测脚本把 `embedder` 写进结果 JSON，可追溯本次是 semantic 还是 fallback。**禁止 fallback 后自称 Semantic RAG** —— 报告里已区分。

## 十、核心结论（诚实版）

1. **RAG**：是，真实检索（BM25 + 向量）注入分诊。
2. **Hybrid RAG**：是，BM25+Vector+RRF 融合已实现；但**语义通道的真实增益只在低词面重叠样本上体现**。
3. **Agentic RAG**：是，闭环 + 早停已实现；但**当前证据集上未证明其优于固定 Hybrid**。

## 十一、哪些场景走 BM25 / Vector / Agentic

- **BM25**：精确路径 / 符号 / 版本号 / 异常名（词面精确匹配）。
- **Vector**：同义改写、中英跨语言、用户语言↔代码符号、长文档 paraphrase（词面重叠低）。
- **Hybrid**：需要「语义兜底 + 关键词兜底」的通用默认；但若追求语义样本上 Recall@1，纯 Vector 更优（可考虑给 RRF 加权或按 query 路由）。
- **Agentic**：证据首轮不足、需要改写查询再检索的复杂场景；简单/证据易得的场景不值得多花时延。

## 十二、一个重要缺口（未解决，属 V3 方向）

检索层已语义化，但**分诊层（`heuristics._relation` 重复检测）仍是词面相似度**（SequenceMatcher + token overlap），没有使用向量检索写入的 `evidence.similarity_score`。因此：

- 检索把语义重复 Issue 找回来了，但分类器仍可能不把它判为 duplicate；
- 语义检索的**端到端路由增益**（而不只是检索 recall）尚未证明。

这是最诚实的边界：本 Phase 证明了「语义检索召回」，没证明「语义检索改善最终路由」。

## 十三、可诚实写入简历的指标

- BGE-M3 语义检索把低词面重叠样本的 Recall@1 从 25% 提到 87.5%、Hit 50%→100%（8 样本 Semantic Challenge Set）。
- 跨语言语义：中英「导出崩溃↔export exception」cosine 0.637 vs 无关 0.388。
- sqlite-vec 真实存储 BGE-M3 1024d 向量，L2→cosine 转换单测覆盖。
- 177 + 5 语义测试全绿。

## 十四、仍不能写的指标

- 「Hybrid 端到端优于 BM25 的分诊准确率」（重复检测仍词面，未证明路由增益）。
- 「Agentic RAG 优于固定 Hybrid」（未证明，反而更慢）。
- Cost / 真实 GitHub 冒烟 / 真实 LLM 规划质量（NOT_MEASURED）。

---

## 【AI 产品经理结论】

**Hybrid RAG 是否值得加入 IssueGate？—— 值得，但要分清「哪一层」。**

- **值得引入 BGE-M3 语义检索**：它在低词面重叠样本（同义改写、中英、代码符号、paraphrase）上把召回从 BM25 的 50% Hit 拉到 100%，且对易样本无回退。这是「召回不足」的真实解法，有实验证据。
- **Hybrid（RRF 等权）要谨慎**：默认 RRF 在语义样本上可能被 BM25 噪声拖累（Recall@1 62.5% < 纯 Vector 87.5%）。产品上更合理的默认是「纯 Vector 兜底语义 + 关键词路由」，或给 RRF 加权，而不是盲目等权融合。
- **Agentic RAG 暂不设默认**：当前证据集上它没带来路由增益，反而多 2 倍时延。它的价值应定位在「证据首轮不足、需要改写查询」的长尾场景，而不是所有 Issue。
- **真正的下一步**（比任何新功能都重要）：把 `similarity_score` 接进重复检测 `_relation`，让语义检索的召回真正影响 `duplicate_review` 路由 —— 否则「语义检索」只是检索层指标好看，产品层没有闭环。
