# Known Issues / 技术债

## 1. ~~BGE-M3 未安装~~ → 已解决（Phase 7）

- **状态**：已通过国内镜像安装 torch 2.14.0+cpu + sentence-transformers 6.0.1 + BAAI/bge-m3（~2.2GB），真实语义检索已落地并评测。
- **新结果**：Semantic Challenge Set 上 BGE-M3 把 Recall@1 从 BM25 的 25% 提到 87.5%、Hit 50%→100%。详见 `2026-09-14-phase7-semantic-rag-report.md`。
- **遗留**：端到端路由增益未证明（见 #9）。

## 1b. scipy 1.18 首次导入瞬时 DLL 报错

- **现象**：安装后首次 `import sentence_transformers` 时 `scipy.stats._stats_pythran` 报 `DLL load failed`。
- **状态**：重跑即消失（安装后首次导入的瞬时问题）。如复发可 `pip install scipy==<稳定版>`。

## 1c. Hybrid(RRF 等权) 在语义样本上可能被 BM25 噪声拖累

- **现象**：Semantic Challenge Set 上 hybrid Recall@1(62.5%) 低于纯 Vector(87.5%)，因 RRF 等权融合让 BM25 的错误 top-1（常是 stopword 误命中）拖累 gold 排名。
- **根因之一**：`store.search` 的 FTS5 查询用 OR 连接 token，未过滤 "to"/"the"/"a" 等 stopword，产生噪声排名。
- **方向**：RRF 加权 / 按 query 路由 / BM25 过滤 stopword（V3）。

## 2. 离线评测 D 链用脚本化 planner，不代表真实 LLM

- **现象**：`ScriptedDeepSeek` 的 plan/synthesize 是规则镜像，不测真实 DeepSeek 的规划质量。
- **影响**：H3「agentic 增益」只测了循环机制，未测真实 LLM 的 query 规划与证据评估能力。
- **状态**：有意为之，离线可复现优先。

## 3. search_code 未做 hybrid 重排

- **现象**：`GitHubTools.search_code` 保持 path/symbol 命中即返回，未用 hybrid 重排。
- **理由**：code 检索是定位不是召回（ADR-10）。如后续评测证明需重排再补。

## 4. chunk 粒度为 MVP，长文件未精确切分

- **现象**：markdown 按 H1–H3、代码按 AST 顶层函数/类、config 按 section；超过 2000 字符按段落再切。overlap 未实现。
- **影响**：极长函数/段落可能产生超限 chunk，召回粒度不够细。

## 5. content_hash 去重为文本级，跨证据同文本会漏索引

- **现象**：两个不同 Evidence 若 chunk 文本完全相同，第二次 `index_evidence` 会因 content_hash 已存在而跳过（`vector.contains` 按 hash）。
- **影响**：极罕见（需要两处字节级相同的文本），MVP 接受。

## 6. sqlite-vec 需每连接 `enable_load_extension(True)`

- **现象**：`SqliteVecStore._connect()` 每次新连接都要 `enable_load_extension(True)` + `sqlite_vec.load(conn)`；不调用会报 `OperationalError: not authorized`。
- **状态**：已在 `SqliteVecStore` 内部封装，调用方无感。

## 7. 未实现 V2 项

- reranker（留 `Reranker` 占位未做）
- remote embedding provider（`ISSUEGATE_EMBEDDING=remote` 抛 NotImplementedError）
- LLM query rewrite（`ISSUEGATE_REWRITE=llm` 未实现，MVP 只用规则式）
- cost per issue / developer handling time 未测

## 8. 前端新字段仅增量展示，未做端到端浏览器验证

- **现象**：`stop_reason`/`replan_count`/`retrieval_method`/`needs_human_review` 已透传到 API 并在前端渲染，但本会话无浏览器环境做真实 UI 点击验证。
- **状态**：待用户启动 dev server 后用浏览器核对。

## 9. ~~语义检索未流入分诊层~~ → 已解决（Phase 8）

- **状态**：`heuristics._relation` 已引入 `similarity_score` 作为语义信号，新增 `semantic_rescue`（词面<0.35 且语义≥0.45 → possibly_related）。H2b 证明 Duplicate Recall 0.0→1.0、route accuracy 0.167→0.667。详见 `2026-09-14-phase8-product-closure.md`。
- **遗留**：语义 rescue 有 ~1/5 false positive（hard negative），因此必须停在 possibly_related + needs_human_review，不能自动确认。这是设计，不是缺陷。

## 10. 语义相似度分不开 hard negative（V3 研究方向）

- **现象**：BGE-M3 对「同一模块不同 Bug」（如 "Export CSV fails" vs "PDF export is slow" = 0.695、"login timeout" vs "login page slow to load" = 0.7+）给出与真重复相当的相似度。
- **影响**：单一相似度阈值无法区分「同一 Bug」与「同主题不同 Bug」，duplicate precision 上限 ~0.67。
- **方向**：reranker / 更细的 root-cause 匹配（exception/path/symbol 重叠）可作为 V3 提升 precision 的手段；当前靠 human review 兜底。
