# IssueGate Hybrid RAG 升级 — 技术实施设计

- 日期：2026-09-14
- 状态：待确认（设计文档，未改任何业务代码）
- 关联设计：`2026-09-10-evidence-driven-maintenance-design.md`、`2026-09-10-deepseek-model-selection-design.md`

## 0. 背景与目标

当前 IssueGate 的检索增强主要基于关键词与 FTS5/BM25，缺少 Embedding、向量数据库和真正的语义检索。本次升级的目标是：在**不改变「Coding Agent 上游开发准入层」产品定位**的前提下，引入 Hybrid RAG 提升 Evidence Recall 与语义相关性，并将 Agent 从「顺序执行」升级为「检索—证据评估—查询改写—再次检索—停止」的闭环。

核心约束（不扩大范围）：

- RAG **只负责**提升 Evidence Recall 和语义相关性；
- 确定性分类、准入规则、引用校验保持不变；
- Agent 保持单 Agent，不做 Multi-Agent；
- 所有效果必须通过真实 Evaluation 验证，不预设、不伪造实验结果。

## 1. 三条不可破坏的产品红线

以下三条在本升级中**不得改变**，任何实现都不能绕过：

1. **确定性分类与开发准入**：`heuristics.classify_issue` / `analyze_issue` 与 `domain.py` 的准入约束（`ready_for_coding` 必须齐备真实 code Evidence + implementation_steps + test_plan + acceptance_criteria）保持确定性，不由模型或向量检索决定。
2. **引用真实性校验**：所有 `citation_ids`、`related_issues[].evidence_id`、`root_cause_hypotheses[].evidence_ids`、`affected_code[].evidence_id` 必须指向已检索到的真实 Evidence；`affected_code[].path` 必须与已校验的 code Evidence 的 `path` 一致（现有 `AnalysisResult.model_validator` + `agent._deep_synthesize` 已实现，升级后继续保留并强化）。
3. **`confirmed_duplicate` 人工确认**：语义相似度只能产生 `possibly_related` 候选，**永远不能**自动升级为 `confirmed_duplicate`；该关系只接受结构化人工/平台标记（`evidence_flags.verified_duplicate`）。

## 2. sqlite-vec 可行性结论与回退方案

**本地环境**：Python 3.12.14 + SQLite 3.53.1（`threadsafety=3`），满足 sqlite-vec 要求。

**sqlite-vec 现状**（2026-09）：当前 `0.1.6`，提供 Windows 预编译 wheel，社区实测可与 bge-m3（1024 维）配合工作。但 Windows 上有已知加载摩擦：

- 旧版在 Win11 报 `The specified module could not be found`（[asg017/sqlite-vec#45](https://github.com/asg017/sqlite-vec/issues/45)）；
- 需 `load_extension` 去 `.dll` 后缀 retry 的修复（[openclaw/openclaw#69059](https://github.com/openclaw/openclaw/pull/69059)）；
- 扩展未加载时报 `no such module: vec0`（[basicmachines-co/basic-memory#652](https://github.com/basicmachines-co/basic-memory/issues/652)）；
- 2026-08 实测 `Python 3.10.18 / sqlite-vec 0.1.6 / bge-m3 1024维` 可跑通（[wikidocs](https://wikidocs.net/389803)）。

**决策**：主选 `SqliteVecStore`（sqlite-vec），但必须满足：

- `VectorStore` 用协议/抽象隔离两种实现；
- 服务启动时执行 **smoke test**：建 `vec0` 表 → 插入 1 条向量 → KNN 查询；
- smoke test 抛异常 → 记录警告并**自动回退 `NumpyVectorStore`**（内存 numpy 矩阵 + 暴力余弦，单仓库 <5 万 chunk 足够），不阻塞服务。

**最终架构**：

```
SQLite FTS5（BM25） + sqlite-vec（Vector） + RRF（Fusion）
                      └─ 失败时回退 NumpyVectorStore
```

## 3. 新增文件清单

| 文件 | 职责 |
|---|---|
| `issuegate/chunking.py` | 文本分块：Markdown 按标题、代码按函数/类、配置整段；产出 `Chunk` |
| `issuegate/embedding.py` | `EmbeddingProvider` 协议 + `BgeM3EmbeddingProvider` + 工厂 |
| `issuegate/vectorstore.py` | `VectorStore` 协议 + `SqliteVecStore` + `NumpyVectorStore`（兜底） |
| `issuegate/retrieval.py` | `HybridRetriever`：BM25 + Vector + RRF + 阈值 + 索引编排 |
| `tests/test_chunking.py` | 分块单测 |
| `tests/test_embedding.py` | Embedding 协议（用假 provider 测接口，不真跑 BGE） |
| `tests/test_vectorstore.py` | sqlite-vec / numpy 两实现的同接口契约测试 |
| `tests/test_retrieval.py` | HybridRetriever + RRF 单测 |

> `reranker` MVP 不建文件，只在 `retrieval.py` 留 `Reranker` Protocol 占位（空实现），V2 再填。

## 4. 修改文件清单

| 文件 | 改动 |
|---|---|
| `issuegate/domain.py` | 扩展 `Evidence`；新增 `RetrievalMethod`/`EvidenceSource` 枚举；`RetrievalPlan` 增 `needs_retrieval` + 每工具 `retrieval_method`；`AnalysisResult` 增 `stop_reason`/`needs_human_review` |
| `issuegate/store.py` | 新增 `chunks` 元数据表（content_hash/路径/符号/chunk 信息），`PRAGMA user_version` 迁移，`upsert_chunk`/`get_chunk_meta` |
| `issuegate/github.py` | `fetch_markdown_docs` 返回完整文本供分块（不截 4000 字入库）；新增 `fetch_config_files`；`fetch_code_file` 保留全文供分块 |
| `issuegate/service.py` | `GitHubTools` 持有 `HybridRetriever`，fetch 后调 `index_evidence` 入库再检索；`search_code` 走 hybrid 重排 |
| `issuegate/agent.py` | 新增 `evidence_evaluate`/`replan` 节点 + `query_rewrite` + 早停；`AgentState` 扩字段；trace 记录停止原因 |
| `issuegate/deepseek.py` | `RetrievalPlan` 结构扩展（`needs_retrieval`、`retrieval_methods`）；`PLAN_PROMPT` 增「每查询指定检索方式」指令 |
| `issuegate/evaluation.py` | 新增 `retrieval` 指标与 `strategy∈{A,B,C,D}` 执行链 |
| `issuegate/api.py` | `AnalysisResult` 新字段透传（响应模型自动带）；`/api/models` 不变 |
| `issuegate/web/app.js` + `index.html` | 展示 `stop_reason`、检索方式、`needs_human_review` 标记 |
| `pyproject.toml` | 新增依赖 `sqlite-vec`、`sentence-transformers`、`numpy`（可选分组 `[hybrid]`） |

## 5. 新模块职责

- **chunking.py**：把任意来源文本切成「语义完整、可独立引用、可追溯位置」的 `Chunk`，是语义检索的粒度来源。
- **embedding.py**：统一文本→向量，隔离 BGE-M3 本地推理细节，未来可换远程 API。
- **vectorstore.py**：统一向量写入/近邻查询/元数据过滤，隔离 sqlite-vec 与 numpy 两种实现。
- **retrieval.py**：把 BM25、Vector、RRF、阈值、Top-K 串成单一 `retrieve()` 入口，是 Hybrid RAG 的落点。

## 6. 核心类与接口设计

```python
# chunking.py
@dataclass
class Chunk:
    id: str                 # 确定性 id，如 code-auth.py-<sha8>-c2
    repository: str
    source_type: Literal["readme","docs","issue","comment","discussion","code","config"]
    text: str
    path: str | None
    commit_sha: str | None
    issue_number: int | None
    heading_path: str | None
    symbol: str | None
    language: str | None
    chunk_index: int
    chunk_total: int
    content_hash: str
    url: str
    created_at: datetime | None

def chunk_markdown(text: str, path: str, **kw) -> list[Chunk]
def chunk_code(text: str, path: str, language: str) -> list[Chunk]   # .py 用 ast 切函数/类
def chunk_config(text: str, path: str) -> list[Chunk]
def chunk_text(text: str, source_type: str, **kw) -> list[Chunk]      # 分发器
```

```python
# embedding.py
class EmbeddingProvider(Protocol):
    name: str
    dim: int
    async def embed(self, texts: list[str]) -> list[list[float]]   # 归一化后输出

class BgeM3EmbeddingProvider:
    # 惰性加载 BAAI/bge-m3，normalize_embeddings=True，asyncio.to_thread 包裹
    def __init__(self, model_name="BAAI/bge-m3", batch_size=32): ...
    async def embed(self, texts): ...

def get_embedding_provider() -> EmbeddingProvider   # 读 env ISSUEGATE_EMBEDDING=local|remote
```

```python
# vectorstore.py
@dataclass
class VectorItem:
    chunk_id: str; repository: str; kind: str
    created_at: datetime | None; content_hash: str; vector: list[float]

@dataclass
class VectorHit:
    chunk_id: str; score: float   # cosine 相似度

class VectorStore(Protocol):
    def add(self, items: list[VectorItem]) -> None
    def search(self, query: list[float], *, repository: str, kind: str | None,
               cutoff: datetime | None, k: int = 20) -> list[VectorHit]
    def contains(self, hashes: set[str]) -> set[str]
    def smoke_test(self) -> bool    # 启动期自检，失败返回 False

class SqliteVecStore:   # vec0 表 + vec_meta 元数据表，rowid 关联
class NumpyVectorStore: # 内存 numpy 矩阵 + 暴力余弦
```

## 7. Evidence 数据模型修改

`Evidence` 现有字段全部**保留**，**只新增可选字段**（`default=None`，保证向后兼容、现有测试不破）：

```python
class Evidence(BaseModel):
    # ...现有字段不动...
    source: Literal["github_search","fts5","vector","hybrid","direct"] | None = None
    chunk_index: int | None = None
    chunk_total: int | None = None
    heading_path: str | None = None
    symbol: str | None = None          # 代码/函数符号
    language: str | None = None
    content_hash: str | None = None
    similarity_score: float | None = None
    retrieval_method: Literal["bm25","vector","hybrid","direct"] | None = None
    embedding_model: str | None = None
```

`AnalysisResult` 追加：`stop_reason: str | None = None`、`needs_human_review: bool = False`。

## 8. HybridRetriever 接口

```python
class HybridRetriever:
    def __init__(self, store: EvidenceStore, vector: VectorStore,
                 embedder: EmbeddingProvider, *, rrf_k=60, min_vector_score=0.35,
                 top_k=5): ...

    async def search(self, *, issue: Issue, query: str, kind: str | None = None,
                     methods: tuple[str, ...] = ("hybrid",), k: int = 5,
                     cutoff: datetime | None = None) -> list[Evidence]

    async def index_evidence(self, items: list[Evidence]) -> None   # chunk+embed+入库（content_hash 去重）
    async def _bm25(self, repo, query, kind, cutoff, k=20) -> list[Evidence]
    async def _vector(self, repo, query, kind, cutoff, k=20) -> list[Evidence]
    def _rrf(self, *ranked_ids: list[str], k=60) -> dict[str, float]
```

**融合流程**：`bm25` 与 `vector` 各取 top-20 → 各自先过自身阈值（BM25 有分即有、向量 `min_vector_score=0.35`）→ RRF 融合 → top-K → 用 `chunks` 表 + FTS 元数据 hydrate 回 `Evidence`（带 `similarity_score` + `retrieval_method`）。

## 9. EmbeddingProvider 接口

见第 6 节。要点：`dim=1024`（bge-m3）、输出归一化、批量、线程池包裹避免阻塞事件循环；工厂支持 `local`（BGE-M3）与 `remote`（OpenAI 兼容，V2 再实现）。

## 10. VectorStore 接口

见第 6 节。`SqliteVecStore` 内部：

```sql
CREATE VIRTUAL TABLE vec_chunks USING vec0(embedding float[1024]);
CREATE TABLE vec_meta(rowid INTEGER PRIMARY KEY, chunk_id TEXT, repository TEXT,
                      kind TEXT, created_at TEXT, content_hash TEXT);
```

写入：`INSERT INTO vec_chunks(rowid, embedding) VALUES (?, ?)`（float32 小端 blob）；查询：`SELECT rowid, distance FROM vec_chunks WHERE embedding MATCH ? AND k = ?`，再 JOIN `vec_meta` 做 `repository/kind/cutoff` 过滤。**注意**：KNN 后过滤可能把结果数压到 k 以下，故先取 `k*2` 再过滤取 k。

## 11. RRF 实现

```python
def _rrf(self, *ranked_ids: list[str], k=60) -> dict[str, float]:
    scores: dict[str, float] = {}
    for ranked in ranked_ids:
        for rank, chunk_id in enumerate(ranked):
            scores[chunk_id] = scores.get(chunk_id, 0.0) + 1.0 / (k + rank + 1)
    return scores
```

融合后 `sorted(scores.items(), key=lambda x: -x[1])[:top_k]`。**理由**：BM25 分与余弦分不可比，RRF 只依赖排名，无需分数归一化，是最稳的 MVP 选择。

## 12. LangGraph 新 Workflow

```
START → fetch → inspect
              ├─ 无 deepseek（规则路径，保留不动）→ search_docs/search_issues → synthesize → END
              └─ 有 deepseek →
                 plan（RetrievalPlan + needs_retrieval + 每查询 retrieval_method）
                 → retrieve（按 method 走 bm25/vector/hybrid，记录 trace）
                 → evidence_evaluate（NEW：充分性判定 + stop_reason）
                       ├─ sufficient / 已耗尽 → synthesize
                       └─ insufficient 且 replan<2 且 tools<6 且时间够 → replan → retrieve（循环）
                 → synthesize（deepseek.synthesize，现有）
                 → guardrail（形式化现有 _deep_synthesize 的后端准入+引用校验）
                 → human_review（NEW：低置信/临界准入打 needs_human_review）→ END
```

规则路径（无模型）**完全保留**，只在其上新增语义检索作为可选增强，避免破坏现有 `/api/demo` 与离线评测。

## 13. AgentState 新增字段

现有字段不动，新增：

```python
class AgentState(TypedDict, total=False):
    # ...现有...
    replan_count: int
    query_history: list[str]              # 归一化去重，防重复查询
    stop_reason: str | None               # sufficient_evidence / budget_exhausted / replan_limit / timeout / no_relevant_tool
    eval_trace: list[dict]                # 每轮 evidence_evaluate 的结果与理由
    retrieval_methods_used: list[str]     # bm25/vector/hybrid 的使用记录
    needs_human_review: bool
```

`tool_records` 每个条目追加 `retrieval_method`、`stop_reason`、`relevance_scores`，保证**每个决策和停止原因可入 trace**（用于评测与前端展示）。

## 14. evaluate / replan 判断逻辑（确定性，MVP 不引入 LLM 评估）

**evidence_evaluate**（确定性打分，快且可解释）：

1. 依 `category` + `clues` 得到「必需证据类型」：
   - question/documentation → `document`（语义相似度 ≥ 0.5）
   - bug/perf/test_flake → `code`（path/symbol 命中 clues）或 `issue`（相似度 ≥ 阈值，走重复复核）
   - feature → `issue`（相似提案）或 `document`（扩展点）
2. 判定 `sufficient`：存在任一必需类型且过阈值。
3. 产出 `stop_reason`：
   - `sufficient` → `"sufficient_evidence"`
   - 否则依次：`replan_count>=2` → `"replan_limit"`；`tool_calls>=6` → `"budget_exhausted"`；近总时限 → `"timeout"`；无可新查询 → `"no_relevant_tool"`；否则进入 replan。
4. 结果写入 `eval_trace`（含分数、阈值、理由）。

**replan / query_rewrite**：

```python
def query_rewrite(prev_query, clues, category, query_history) -> str:
    # 规则式改写（MVP 默认，零成本）：
    #  1) 并入 clues.symbols/paths/exceptions/versions（去重）
    #  2) 中英同义映射（小词典，如 崩溃/超时/导出 → crash/timeout/export）
    #  3) 去掉已尝试过的 token，避免重复
    # 可选：LLM 改写（ISSUEGATE_REWRITE=llm 时启用，一次小结构化调用）
```

`replan` 节点：`replan_count += 1`，生成 `new_query`，更新 `retrieval_plan` 待执行的工具+查询，跳回 `retrieve`。归一化后的查询进 `query_history` 去重。

## 15. Evaluation 数据格式

沿用 `eval_cases.jsonl`，**新增检索金标字段**：

```json
{
  "case_id": "dup-bug-semantic",
  "cutoff": "2026-02-01T00:00:00Z",
  "issue": { "...": "同现有" },
  "historical_issues": [ "...": "同现有" ],
  "documents": [ "...": "同现有" ],
  "comments": [],
  "code_snapshots": [ {"path":"src/export.py","commit_sha":"...","text":"..."} ],
  "retrieval_gold": {
    "relevant_ids": ["issue-3"],       // 用于 Recall@K / MRR / Hit
    "expected_paths": ["src/export.py"] // 用于 path 准确率 / hallucination
  },
  "gold": {"category":"bug","route":"duplicate_review","duplicate":true}
}
```

`retrieval_gold.relevant_ids` 是检索层指标的关键；没有它的旧用例只跑分诊指标，向后兼容。

## 16. A/B/C/D 四条评测链与同一测试集原则

```python
STRATEGIES = ("A", "B", "C", "D")   # A=direct, B=fts5, C=hybrid, D=hybrid+agent

def load_fixture(case) -> FixtureContext:      # 唯一的证据「宇宙」
    # 从 case 里把 issue/historical_issues/documents/comments/code_snapshots
    # 全部装入内存 + 建索引（BM25 入库、向量 embedding 一次生成并缓存）
    ...

async def run_strategy(case, strategy, ctx) -> Record:
    # A: analyze_issue(issue, [])  → 直接 LLM/规则
    # B: analyze_issue(issue, fts5_fixed(ctx))  → FTS5 固定检索
    # C: analyze_issue(issue, hybrid_fixed(ctx)) → Hybrid 固定检索
    # D: IssueGateAgent(DemoTools(ctx), deepseek, hybrid).analyze()  → 动态+评估+重规划
    ...

def score(record, case, ctx) -> Record:
    # 同一套：adoption/citation/dup-F1 + 新增 retrieval(Recall@K/MRR/Hit) + hallucination + latency + cost
```

**保证四条链用同一测试集的三条铁律**：

1. **证据宇宙唯一**：四条链都只从 `ctx` 取证据，不访问真实 GitHub，消除网络/时序差异；
2. **Embedding 一次生成**：`ctx` 构建时对全部 fixture chunk 算好向量并缓存，四条链复用同一份向量，避免模型随机性；
3. **同截止时间过滤**：所有检索都套用 `case.cutoff`，四条链看到的历史一致。

## 17. 实施顺序（Phase 0–6）

| Phase | 目标 | 验收标准 | 主要风险 |
|---|---|---|---|
| **0** | 环境与可行性：装 `sqlite-vec`、跑 `smoke_test`、决定 vec/numpy；建 `chunks` 表迁移 | `sqlite_vec.load(conn)` 在临时库上「建 `vec0`→插入→KNN 查询」成功；失败则 `NumpyVectorStore` 通过同一契约测试；`chunks` 表 `user_version` 迁移无报错 | sqlite-vec Windows 加载失败 → 自动降级 numpy |
| **1** | `domain.py` 扩展 + `chunking.py` + `store.py` 的 chunk 元数据 | Markdown/代码/配置分块单测通过；`Evidence` 新字段向后兼容（`tests/test_domain.py` 全绿） | 分块粒度不合理影响召回；新字段破坏旧校验 |
| **2** | `embedding.py` + `vectorstore.py` + `retrieval.py`（HybridRetriever + RRF） | `SqliteVecStore` 与 `NumpyVectorStore` 过同一套接口契约测试；HybridRetriever 在「措辞不同但语义相同」fixture 上 `Recall@5` 显著高于纯 BM25（阈值待实测，不预设） | bge-m3 依赖重、CPU 延迟；向量阈值调参 |
| **3** | `agent.py` 加 `evidence_evaluate`/`replan`/`query_rewrite`/early_stop + trace | 证据不足 fixture 上触发 replan 且 `stop_reason` 正确写入 trace；`max_replans=2`、`max_tool_calls=6` 生效；规则路径（无 deepseek）行为与升级前一致 | 新条件边破坏旧编排；死循环/预算失控 |
| **4** | `evaluation.py` 扩展：retrieval 指标 + A/B/C/D 执行链 | 同一份用例稳定跑出 A/B/C/D 四组指标；`retrieval`、`hallucination_rate`、`invalid_tool_call_rate`、`cost`、`latency` 全部有产出 | 评测口径不一致、无法复现 |
| **5** | Guardrail 加固 + `human_review` 节点 + 前端展示新字段 | 低置信/临界准入样本正确打 `needs_human_review`；前端显示 `stop_reason` 与检索方式；`/api/analyze` 契约向后兼容 | 前端渲染回归；旧字段丢失 |
| **6** | 全量回归 + 文档 + 一条真实 Issue 冒烟 | `python -m pytest -q` 全绿；`cli demo`/`cli evaluate` 可用；README 更新 | 线上匿名 GitHub 限流干扰冒烟 |

## 18. 可能破坏现有功能的改动与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| `Evidence` 加字段 | 现有 `model_validator` 引用校验可能误判 | 全部新字段可选；validator 只校验新增「存在性」约束，不改旧逻辑 |
| `store.py` 建 `chunks` 表 | 旧 `issuegate.db` 无此表 | `PRAGMA user_version` + `CREATE TABLE IF NOT EXISTS`，不删旧 FTS |
| `github.fetch_markdown_docs` 改返回全文 | 依赖 4000 字截断的旧行为 | 保留 `Evidence.excerpt` 预览截断，仅把全文存 chunk，不改 `search_docs` 返回结构 |
| `agent.py` 加节点/条件边 | 规则路径（无模型）或旧评测 | 规则分支图不动；旧 `evaluation.py` 的 `direct/fixed/agent` 保留，新增 C/D 作为独立策略 |
| sqlite-vec Windows 加载失败 | 服务起不来/检索报错 | 启动 smoke test + 自动降级 numpy，`VectorStore` 抽象隔离 |
| 依赖变重（sentence-transformers 拉 torch） | 安装变慢/体积大 | 依赖放 `[hybrid]` 可选组；`EmbeddingProvider` 未配置时退化为纯 BM25 |
| `AnalysisResult` 加字段 | 前端旧字段展示 | 响应是**增量**的，前端只加渲染，不去旧字段 |

## 19. 参考资料

- [asg017/sqlite-vec#45 — Windows 加载问题](https://github.com/asg017/sqlite-vec/issues/45)
- [openclaw/openclaw#69059 — Windows .dll 后缀 retry 修复](https://github.com/openclaw/openclaw/pull/69059)
- [basicmachines-co/basic-memory#652 — vec0 未加载报错](https://github.com/basicmachines-co/basic-memory/issues/652)
- [wikidocs — sqlite-vec 0.1.6 + bge-m3 1024 维实测](https://wikidocs.net/389803)
