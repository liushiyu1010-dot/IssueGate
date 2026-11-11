# IssueGate Hybrid RAG + Agentic RAG V2 开发报告

日期：2026-09-14

## 1. 最终系统架构

```
GitHub Issue → IssueGate（开发准入层）→ Coding Agent

                     ┌─ 规则路径（无 deepseek）：fetch→inspect→search→synthesize
IssueGateAgent ──────┤
                     └─ 模型路径（deepseek）：
                          fetch → inspect → plan → retrieve → evidence_evaluate
                              ├─ sufficient/预算耗尽 → synthesize → guardrail → human_review → END
                              └─ insufficient & replan<2 & tools<6 → replan(query_rewrite) → retrieve

检索栈：SQLite FTS5(BM25) + sqlite-vec(Vector) + RRF —— sqlite-vec 失败回退 NumpyVectorStore
Embedding：BGE-M3(1024维, 未安装) —— 回退 HashEmbeddingProvider(词法投影)
Guardrail：guardrails.py 独立校验引用真实性 + 开发准入约束 + 人工审核触发
```

## 2. 新增文件

| 文件 | 职责 |
|---|---|
| `issuegate/chunking.py` | Chunk 模型 + markdown/AST代码/config 分块 + 稳定 chunk_id/content_hash |
| `issuegate/embedding.py` | EmbeddingProvider 协议 + BgeM3 + HashEmbeddingProvider + 工厂 |
| `issuegate/vectorstore.py` | VectorStore 协议 + SqliteVecStore + NumpyVectorStore + 工厂 |
| `issuegate/retrieval.py` | HybridRetriever：BM25+Vector+RRF + content_hash 增量索引 |
| `issuegate/agentic.py` | evidence_evaluate + query_rewrite + 必需证据类型 |
| `issuegate/guardrails.py` | validate_grounding + human_review_reasons |
| `tests/test_chunking.py` `test_embedding.py` `test_vectorstore.py` `test_retrieval.py` `test_agentic.py` `test_guardrails.py` `test_migration.py` `test_evaluation_abcd.py` | 对应单测 |
| `docs/development/*.md` | 架构决策 / 评测设计 / 已知问题 / 本报告 |

## 3. 修改文件

- `issuegate/domain.py`：Evidence 新增 11 个可选字段；AnalysisResult 新增 stop_reason/needs_human_review/human_review_reasons/eval_trace/retrieval_methods_used/replan_count
- `issuegate/store.py`：`PRAGMA user_version` 迁移 + `chunks` 表 + `upsert_chunk`/`get_chunks`/`get_evidence`/`existing_content_hashes`
- `issuegate/agent.py`：retrieve→evidence_evaluate→replan 闭环 + guardrail/human_review 节点
- `issuegate/deepseek.py`：RetrievalPlan 增 needs_retrieval/retrieval_methods + PLAN_PROMPT
- `issuegate/service.py`：GitHubTools 集成 HybridRetriever；`build_hybrid_retriever`
- `issuegate/evaluation.py`：A/B/C/D 框架 + retrieval_metrics + aggregate_abcd
- `issuegate/cli.py`：`evaluate` 命令走 A/B/C/D
- `issuegate/comparison.py`：适配 _deep_synthesize/_guardrail 拆分
- `issuegate/web/{index.html,app.js,styles.css}`：stop_reason/replan/retrieval_method/human_review 展示
- `issuegate/resources/eval_cases.jsonl`：新增 retrieval_gold + code_snapshots
- `pyproject.toml`：numpy/sqlite-vec 入核心，sentence-transformers 入 [hybrid]
- `tests/test_agent.py` `test_comparison.py`：适配新契约

## 4. 数据库变化

- 新增 `chunks` 表（chunk_id/repository/source_type/path/symbol/heading_path/language/issue_number/commit_sha/chunk_index/chunk_total/content_hash/url/text/line_start/line_end/created_at），`PRAGMA user_version=1`，可重复执行、不破坏 FTS5、旧库兼容升级。
- 运行时 `vec_chunks`(vec0 float[1024]) + `vec_meta` 表（SqliteVecStore 内部）。

## 5. Chunk 设计

- Markdown 按 H1–H3 切，代码块不拆；代码用 AST 切顶层函数/类；config 按 section。
- `chunk_id = {source_type}-{slug}-{locator_hash[:8]}-c{index}`（位置稳定）；`content_hash = sha256(text)`（增量去重）。

## 6. Embedding 方案

- 主：`BAAI/bge-m3`（1024 维，normalize，batch，asyncio.to_thread 惰性加载）。
- 兜底：`HashEmbeddingProvider`（确定性词法投影，明确非语义）。
- 工厂读 `ISSUEGATE_EMBEDDING`（local/hash/none；remote 保留 V2）。

## 7. sqlite-vec 实现

- `vec0` 表 + `vec_meta` 侧表（rowid 关联 chunk_id/evidence_id/repository/kind/created_at/content_hash）。
- 每连接 `enable_load_extension(True)` + `sqlite_vec.load(conn)`；KNN oversample k*3 再过滤；L2→cosine。

## 8. Hybrid Retrieval

- `HybridRetriever.search(methods=("hybrid",))`：BM25 + Vector 各 top-20 → 阈值 → RRF → top-k → hydrate Evidence（带 similarity_score + retrieval_method）。
- `index_evidence`：store.upsert + chunk + content_hash 去重 + embed + vector.add。

## 9. RRF

- `_rrf(ranked_lists, k=60)`：`1/(k+rank+1)` 累加，只依赖排名，BM25/余弦分不归一化。

## 10. Agent 新 Workflow

- 模型路径：fetch→inspect→plan→retrieve→evidence_evaluate→(replan→retrieve)×≤2→synthesize→guardrail→human_review。
- 规则路径（无 deepseek）完全保留，仅 tool 记录带 retrieval_method。

## 11. Evidence Evaluate

- 确定性：question/documentation 需 document(≥0.5)；bug/perf/test_flake 需 code(path/symbol/语义) 或 issue(≥0.35)；feature 需 issue/document。
- 产出 sufficient + stop_reason + reason，写入 eval_trace。

## 12. Replan

- 触发条件：insufficient 且 replan<2 且 tools<6 且时间够。
- 每次 replan_count+1，重写 query，选 `_replan_tool(category)` 单工具重检索。

## 13. Query Rewrite

- 规则式：并入 clues 的 symbols/paths/exceptions/versions + 中英技术同义词（崩溃→crash 等）+ query_history 去重。零成本、确定性。

## 14. Early Stop

- stop_reason ∈ {sufficient_evidence, replan_limit, budget_exhausted, timeout, no_relevant_tool}；写入 result + eval_trace。

## 15. Guardrail

- 独立 `guardrails.validate_grounding`：rationale/hypothesis 引用必须命中真实 Evidence；affected_code.path 必须匹配 code Evidence 的 path（+ commit_sha 一致）；docs_help 需文档直接相关；ready_for_coding 需 code+test_plan+acceptance_criteria。

## 16. Human Review

- `guardrails.human_review_reasons`：possibly_related、置信度<0.5、临界准入/预算停止、根因置信<0.6 → needs_human_review=True + 理由。

## 17. Evaluation Framework

- `FixtureContext`（证据宇宙唯一）+ `ScriptedDeepSeek`（离线 D 链）+ `run_abcd_evaluation` + `aggregate_abcd`。

## 18. A/B/C/D 执行链

- A direct / B fts5 / C hybrid / D hybrid+agentic，同一 context、同一 cutoff、同一 embedding、同一 scorer。

## 19. 实际测试结果

- `python -m pytest -q` → **177 passed**（Phase 0B–5 全绿）。

## 20. 实际 Evaluation 结果

> ⚠️ **Pre-semantic / lexical fallback experiment**（HashEmbeddingProvider 词法投影）。
> Phase 7 已用真实 BGE-M3 重跑，语义结果见 `2026-09-14-phase7-semantic-rag-report.md`。

内置 6 用例（`issuegate evaluate`，HashEmbeddingProvider）：

| 策略 | route_accuracy | dup_f1 | recall@k | mrr | hit | avg_tools | avg_replans | avg_ms |
|---|---|---|---|---|---|---|---|---|
| A direct | 33.3% | 0.000 | 0.000 | 0.000 | 0% | 1.0 | 0.0 | 0 |
| B fts5 | 100% | 1.000 | 1.000 | 1.000 | 100% | 3.0 | 0.0 | 1 |
| C hybrid | 100% | 1.000 | 1.000 | 1.000 | 100% | 3.0 | 0.0 | 1 |
| D agentic | 100% | 1.000 | 1.000 | 1.000 | 100% | 4.2 | 1.7 | 25 |

## 21. Latency

- 单用例（离线、6 证据）：A/B/C ≈ 1ms，D ≈ 25ms（含脚本化 plan/synthesize 与 replan 轮次）。真实 DeepSeek + 真实 GitHub 需线上测，未测。

## 22. Cost

- 未测（离线无 API 调用）。真实 cost 依赖 DeepSeek token 用量，未测。

## 23. 已知问题

见 `docs/development/known-issues.md`。核心：BGE-M3 未安装 → 语义检索未真实验证。

## 24. 技术债

- reranker / remote embedding / LLM query rewrite / cost 指标 未实现；chunk overlap 未做。

## 25. V3 候选方向

- 装 BGE-M3 重跑 H2；加 reranker（若 hybrid 高 recall 低 precision）；真实 DeepSeek 的 LLM query rewrite；chunk overlap + 分级分块；真实 GitHub 冒烟与 cost 测算。

## 26. git diff --stat

（工作区存在混合 staged/modified/untracked；以下为本会话新增与修改的关键文件）

```
新增：issuegate/{agentic,chunking,embedding,guardrails,retrieval,vectorstore}.py
      tests/{test_agentic,test_chunking,test_embedding,test_guardrails,test_migration,test_retrieval,test_vectorstore,test_evaluation_abcd}.py
      docs/development/{architecture-decisions,evaluation-design,known-issues,2026-09-14-v2-development-report}.md
修改：issuegate/{agent,deepseek,domain,evaluation,service,store,cli,comparison}.py
      issuegate/web/{index.html,app.js,styles.css}
      issuegate/resources/eval_cases.jsonl
      pyproject.toml  tests/{test_agent,test_comparison}.py
```

---

## 关键问答（A–F）

**A. 当前项目是否已经真正使用 RAG？**
是。检索→证据→分诊的链路已打通：BM25(FTS5) + 向量(sqlite-vec) + RRF 融合，检索结果注入 `analyze_issue`/`synthesize` 并受引用校验约束。

**B. 是否属于 Hybrid RAG？**
是。BM25 + Vector 双通道 RRF 融合，`HybridRetriever` 支持 bm25/vector/hybrid 三模式。但**语义通道当前是词法 hash 投影**，非真正语义模型。

**C. 是否属于 Agentic RAG？**
是。模型路径有 retrieve→evidence_evaluate→replan(query_rewrite)→retrieve 的闭环 + 早停，单 Agent。

**D. Agent 相比固定 Hybrid RAG 实际增加了什么能力？**
证据充分性判断（evidence_evaluate）、不足时改写查询再检索（replan + query_rewrite）、带 stop_reason 的早停。离线评测显示 D 比 C 多 1.2 次工具调用 + 1.7 次 replan，但简单 fixture 上最终路由一致。

**E. 这些能力是否被真实 Evaluation 验证？**
部分。H1（检索优于直接分诊）已测成立；D 的循环机制已测（replan/stop_reason 有产出）；**H2（语义优于词法）未测**——缺 BGE-M3；真实 LLM 规划质量未测（D 用脚本化 planner）。

**F. 哪些结果已经实测，哪些仍只是设计？**
已实测：sqlite-vec 可行性（Phase 0A）、chunk/vectorstore/retrieval/agentic/guardrail 全部单测、A/B/C/D 离线评测（177 tests + 6 用例）、H1/H3/H4。
仅设计：H2 语义增益、真实 LLM 规划质量、cost、reranker、真实 GitHub 冒烟。
