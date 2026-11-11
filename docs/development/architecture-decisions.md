# Architecture Decisions — Hybrid RAG + Agentic RAG V2

日期：2026-09-14。记录实现过程中与 spec 基线不同的关键决策及理由。

## ADR-1：sqlite-vec 为主 VectorStore，numpy 为 fallback

- **Decision**：主用 `SqliteVecStore`（sqlite-vec 0.1.9），`get_vector_store()` 在启动 smoke test 失败时自动回退 `NumpyVectorStore`。
- **Alternative**：只用 numpy，或只用 sqlite-vec。
- **Reason**：Phase 0A 实测 sqlite-vec 在 Windows/Python 3.12/SQLite 3.53.1 直接可用（无需 `.dll` fallback）；保留 numpy 兜底满足「不阻塞服务」的红线。`VectorStore` 协议隔离两种实现，同一套契约测试覆盖两者。

## ADR-2：BGE-M3 未安装，语义检索退化为词法 hash 投影

- **Decision**：`EmbeddingProvider` 协议 + `BgeM3EmbeddingProvider`（惰性加载、`normalize_embeddings=True`、`asyncio.to_thread`）+ `HashEmbeddingProvider`（确定性词法投影兜底）。
- **Alternative**：换用 fastembed/ONNX 轻量模型，或强制安装 torch。
- **Reason**：`sentence-transformers` 安装因 torch 大文件（files.pythonhosted.org）下载超时失败，BGE-M3 模型权重也未拉取。`get_embedding_provider()` 默认 `local`，检测到 `sentence_transformers` 不可导入即回退到 hash。**语义质量因此未被评测**（见 known-issues）。

## ADR-3：chunk_id 基于「位置 + commit」稳定，content_hash 独立用于增量索引

- **Decision**：`chunk_id = {source_type}-{slug}-{locator_hash[:8]}-c{index}`，`locator_hash = sha256(path:commit:heading:symbol)`；`content_hash = sha256(text)` 单独存，用于「内容未变则跳过 re-embed」。
- **Alternative**：chunk_id 直接含 content_hash（spec 示例 `code-auth.py-<sha8>-c2` 的 sha8 含义未明确）。
- **Reason**：位置稳定 id 使「同一位置内容变更」可被 upsert 覆盖；content_hash 单独承载去重语义，二者职责分离。

## ADR-4：向量检索以「chunk 为嵌入单元、evidence 为排名键」

- **Decision**：`index_evidence` 把 Evidence 切成 chunk 逐条嵌入，但 `VectorItem` 携带 `evidence_id`；向量命中后按 evidence_id 聚合（取最高 chunk 分），RRF 在 evidence 层面融合，最终 hydrate 回 Evidence。
- **Alternative**：直接在 Evidence 全文上嵌入（无 chunk），或 chunk 层融合。
- **Reason**：LLM 引用的是 Evidence（citation_ids），不是 chunk；chunk 只提供语义粒度。此映射使 BM25（evidence 级）与向量（chunk→evidence）能在同一 id 空间融合。

## ADR-5：RRF 融合，BM25/向量分数不归一化

- **Decision**：`_rrf(ranked_lists, k=60)` 只用排名；`min_vector_score=0.35` 做向量阈值，BM25 有分即有。
- **Reason**：BM25 分与余弦分不可比，RRF 只依赖排名，是 MVP 最稳的融合方式。

## ADR-6：sqlite-vec L2 → 余弦

- **Decision**：BGE-M3/hash 输出单位向量后入库；`vec0` 返回 L2 距离，`cos = 1 - d²/2` 还原余弦。
- **Reason**：`vec0` 默认距离是 L2 而非余弦，归一化后 L2 与余弦单调等价。

## ADR-7：evidence_evaluate 用确定性打分，不用 LLM judge

- **Decision**：`evaluate_evidence()` 依 category 判定必需证据类型（code 命中 path/symbol/语义、issue 相似度≥0.35、document 相似度≥0.5），产出 `stop_reason`。
- **Reason**：MVP 快、可解释、零成本；LLM judge 留 V2。stop_reason 覆盖 sufficient_evidence / replan_limit / budget_exhausted / timeout / no_relevant_tool。

## ADR-8：ScriptedDeepSeek 供离线 A/B/C/D 评测

- **Decision**：离线评测的 D 链用 `ScriptedDeepSeek`（确定性 plan + 规则镜像的 synthesize），不接真实 API。
- **Reason**：无密钥/网络时也能跑通 agentic 循环（retrieve→evaluate→replan），测的是「检索 + 循环机制」，不是 LLM 规划质量。真实 LLM 质量在离线评测中标记 NOT_MEASURED。

## ADR-9：sqlite-vec / numpy 入核心依赖，sentence-transformers 入 [hybrid]

- **Decision**：`numpy`、`sqlite-vec` 入 `dependencies`，`sentence-transformers` 入可选 `[hybrid]` 组。
- **Reason**：sqlite-vec（289KB dll）与 numpy（12MB）轻量且是向量检索/兜底的硬依赖；sentence-transformers 拉 torch（GB 级）且可优雅降级，故隔离为可选。

## ADR-10：search_code 不做 hybrid 重排，保持「按路径/符号命中即返回」

- **Decision**：`GitHubTools.search_code` 维持现有 path/symbol 命中逻辑，不做 hybrid 过滤；`search_issues`/`search_docs` 走 hybrid。
- **Reason**：code 检索是「定位」而非「召回」，路径命中的文件本身就是答案，用 query 相似度过滤会把已定位文件误删（已有测试覆盖该行为）。
