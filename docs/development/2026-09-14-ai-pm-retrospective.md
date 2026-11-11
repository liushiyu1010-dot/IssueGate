# IssueGate AI 产品经理项目复盘

> 用户问题 → 产品假设 → Baseline → 技术选型 → Trade-off → Evaluation → Failure Case → Iteration → Result

## 一、用户问题

维护开源项目的人，每天面对大量 GitHub Issue，其中混着文档咨询、信息不全、重复、Feature Request 和真正该修的 Bug。如果把这些直接丢给 Coding Agent，会无效开发、重复开发、根因判断错误，浪费 Token 和工具调用。

## 二、产品假设

在 Issue 和 Coding Agent 之间加一层「开发准入层」：先用规则 + RAG + Agent 判断「这个 Issue 是否具备进入 Coding Agent 的条件」，只有证据充分、开发条件完整才输出 `ready_for_coding`，否则路由到 docs_help / needs_info / duplicate_review / decline。

## 三、Baseline

纯规则（关键词分类 + 信息完整性检查 + 历史 Issue 文本相似度）。问题：关键词匹配漏掉「同义改写」的重复 Issue，也找不到「用不同词描述」的相关文档/代码。

## 四、AI 技术选型

- **RAG**：给规则分类器喂真实检索到的证据，让它基于证据路由。
- **Hybrid 而不是纯 Vector**：代码/路径/版本号是精确关键词，BM25 天然更强；语义检索补「同义改写」的召回。两者 RRF 融合。
- **Agent**：因为「一次检索够不够」需要判断，不足时改写查询再检索，形成闭环。
- **不用 Multi-Agent**：单 Issue 分诊是线性决策，多 Agent 只增加协调成本和不确定性。
- **不一开始上 Reranker**：先用 RRF 验证 hybrid 是否真的召回不足且精度低，再决定。
- **Human-in-the-loop**：`confirmed_duplicate` 和临界准入不能自动判定，必须人工确认。
- **Embedding 选 BGE-M3**：中英多语、1024 维、本地推理不泄露 issue 内容。

## 五、Trade-off

- 语义模型（BGE-M3）重（torch GB 级）→ 放可选依赖，未装时回退词法投影，服务不阻塞。
- 向量检索把 BM25 分和余弦分融合 → 用 RRF（只依赖排名），避免分数不可比。
- 确定性证据评估 vs LLM judge → MVP 选确定性（快、可解释、零成本）。

## 六、Evaluation

A（direct）/B（fts5）/C（hybrid）/D（hybrid+agentic）四链，同一证据宇宙、同一 cutoff、同一 embedding、同一 scorer。离线结果：H1（检索优于直接分诊）成立；H3/H4（agentic 循环开销）可测；**H2（语义优于词法）未测——BGE-M3 未装**。

## 七、Failure Case / 未验证点

- ~~语义检索（H2）没真实验证~~ → **Phase 7 已用 BGE-M3 真实验证**：语义挑战集上 Recall@1 25%→87.5%。但端到端路由增益未证明（见下）。
- **新发现（诚实）**：hybrid 等权 RRF 在语义样本上被 BM25 噪声拖累（Recall@1 62.5% < 纯 Vector 87.5%）；且 `_relation` 重复检测仍是词面相似度，语义检索召回没有流入分诊路由。
- 离线评测 D 链用脚本化 planner，不代表真实 LLM 规划质量。
- 6 个评测用例太简单（相关证据总能被 BM25 命中），无法区分 B 和 C。

## 八、Iteration

V1（规则 + FTS5）→ V2（Hybrid RAG + Agentic RAG + guardrail 形式化 + human review）。下一步：装 BGE-M3 重跑 H2；构造「BM25 失败、语义成功」的 paraphrase 用例。

## 九、Result

190 个测试全绿（含 7 个语义 relation 测试 + 5 个语义 smoke）；A/B/C/D 评测可复现；sqlite-vec 在 Windows 实测可用；guardrail 形式化保证红线不破。**Phase 7** 用真实 BGE-M3 证明语义检索把低词面重叠样本 Recall@1 从 25% 提到 87.5%。**Phase 8** 把语义信号接入 `_relation`（semantic rescue），证明 Duplicate Recall 0.0→1.0、route accuracy 0.167→0.667，同时诚实发现语义相似度分不开 hard negative（precision 0.667），所以必须停在 possibly_related + 人工复核。

---

## 十个「为什么」

1. **为什么用 RAG？** 规则分类器没有外部证据就只能是关键词猜测；RAG 让每个路由决策都有可追溯的 Evidence 支撑，降低幻觉和误路由。
2. **为什么 Hybrid 而不是纯 Vector？** 代码路径、版本号、异常名是精确匹配，纯语义向量反而可能漂移；语义向量只解决「同义改写」的长尾召回。二者互补。
3. **为什么需要 Agent？** 一次检索可能不够（首轮查询措辞和代码符号不一致）；Agent 增加「证据够不够」的判断和改写查询再检索的闭环，而不是固定跑一次。
4. **为什么不用 Multi-Agent？** 单 Issue 分诊是线性决策，多 Agent 协调增加时延和失败面，收益不明确。
5. **为什么不一开始上 Reranker？** RRF 已经能把召回融合好；只有实测「hybrid 召回高但精度低」才值得加 reranker，避免为堆技术名词加复杂度。
6. **为什么要 Human-in-the-loop？** 分诊涉及「是否重复」「是否可开发」这类高代价决策，模型只能给候选，最终确认必须有人。
7. **为什么 confirmed_duplicate 不自动判断？** 语义相似 ≠ 真重复。Phase 8 实测：BGE-M3 对 hard negative（"login timeout" vs "login page slow to load"、"Export CSV fails" vs "PDF export is slow"）给出 0.69–0.79 的相似度，与真重复相当——单一阈值分不开「同一 Bug」和「同主题不同 Bug」。误判成「确认重复」会吞掉真实 Bug，代价远高于漏召回，所以只到 possibly_related + 人工确认。
8. **如何控制幻觉？** 后端 guardrail：所有 citation_ids/affected_code.path/root_cause 引用必须命中真实检索到的 Evidence，path 还要与 code Evidence 的 path/commit_sha 一致，否则剥离；ready_for_coding 必须齐备 code+test+acceptance。
9. **如何证明 Agent 真有价值？** A/B/C/D 同测试集对比：看 D 是否在证据不足时触发 replan 且最终路由更准、stop_reason 是否可解释。当前只证明循环机制跑通，语义增益和真实 LLM 规划价值待补。
10. **如何权衡效果/成本/时延？** 离线评测 D 的时延（25ms vs 1ms）和工具调用（4.2 vs 3.0）明显更高，但绝对量级很小；真实成本取决于 DeepSeek 的 token 用量，需要真实 API 测。原则：证据不足时才多检索，证据充分就早停。

---

## 3 分钟面试版本

我做了 IssueGate，一个放在 GitHub Issue 和 Coding Agent 之间的「开发准入层」。核心问题是：Issue 里混着文档问题、信息不全、重复和真 Bug，直接交给 Coding Agent 会无效开发。

我的方案是三层：第一层确定性规则做分类和准入约束（Bug 必须版本/环境/复现/预期/实际齐全，ready_for_coding 必须有真实 code 证据 + 测试 + 验收）；第二层 Hybrid RAG（BM25 + 向量 + RRF）给规则喂真实检索证据；第三层 Agentic RAG——证据不足时改写查询再检索，直到充分或预算耗尽，带可解释的 stop_reason。最后加 guardrail 强制引用真实性，以及 human-in-the-loop 的 confirmed_duplicate 人工确认。

验证上用 A/B/C/D 四链同测试集对比，177 个测试全绿。已证明检索比直接分诊强（路由准确率 33%→100%）；语义检索比词法的增益因为 BGE-M3 没装上还待验证——我诚实地把它标为未测，而不是编数字。

## 1 分钟项目介绍

IssueGate 是 GitHub Issue 的开发准入助手：在 Issue 和 Coding Agent 之间加一道闸门，用规则 + Hybrid RAG + Agent 判断「这个 Issue 是否已具备进入开发的证据条件」，只有证据充分才放行给 Coding Agent，否则路由到补信息、查文档、人工复核重复。核心是证据可追溯、引用不幻觉、重复不自动判定。

## 简历 bullet（3–4 条）

- 独立设计并实现 GitHub Issue「开发准入层」，用确定性规则 + Hybrid RAG（SQLite FTS5 BM25 + sqlite-vec 向量 + RRF）+ 单 Agent（证据评估 + 查询改写 + 早停）做分诊路由，A/B/C/D 同测试集离线评测，路由准确率 33%→100%。
- 落地 Evidence Grounding guardrail：模型所有引用（citation/affected_code/root_cause）必须命中真实检索证据、path 与 commit_sha 一致，否则剥离；`confirmed_duplicate` 只接受人工确认。
- 设计 chunk 化（Markdown/AST 代码/config）+ content_hash 增量索引 + sqlite-vec/numpy 双实现向量存储，Windows/Python 3.12/SQLite 3.53 实测可用。
- 用 LangGraph 实现 retrieve→evaluate→replan 闭环与可解释 stop_reason，177 个单元/契约测试全绿。

## 20 个高概率面试追问（基于真实实现）

1. **你用的 embedding 是什么？维度多少？** BAAI/bge-m3，1024 维，normalize 后入库。（诚实补一句：本地没装上，当前回退到词法 hash 投影，语义增益未测。）
2. **BM25 和向量分数怎么融合？** RRF（1/(k+rank+1) 累加），因为 BM25 分和余弦分不可比，RRF 只依赖排名。
3. **sqlite-vec 的 distance 是什么？怎么得到 cosine？** vec0 默认 L2 距离；单位向量下 cos = 1 − d²/2。
4. **为什么不用 Milvus/Qdrant？** 单仓库 <5 万 chunk，SQLite 内嵌、零运维、和 FTS5 同一文件，够用；协议隔离，未来可换。
5. **chunk 怎么切的？** Markdown 按 H1–H3 且代码块不拆；Python 用 AST 切函数/类保留 symbol + 行号；config 按 section。稳定 chunk_id + content_hash 增量索引。
6. **证据评估是 LLM 判断的吗？** 不是，MVP 用确定性打分（code 命中 path/symbol/语义、issue 相似度阈值、document 相似度阈值），快、可解释、零成本。
7. **replan 什么时候触发、最多几次？** 证据不足且 replan<2、工具调用<6、时间够；最多 2 次，否则 stop_reason=replan_limit。
8. **怎么防止死循环？** replan_count 上限 + tool_calls 上限 + 总时限三重约束 + query_history 去重。
9. **怎么控制模型幻觉引用？** guardrail：所有 citation_id 必须命中真实 Evidence，affected_code.path 必须等于 code Evidence 的 path 且 commit_sha 一致，不满足就剥离。
10. **confirmed_duplicate 为什么不自动判定？** 语义相似 ≠ 真重复，误判会吞掉真 Bug；红线约束只能人工/平台结构化标记确认。
11. **A/B/C/D 分别是什么？** direct / fts5 / hybrid / hybrid+agentic，同一证据宇宙、同一 cutoff、同一 embedding、同一 scorer。
12. **你的评测结论是什么？** H1 成立（检索优于直接分诊）；H2 未测（缺 BGE-M3）；H3/H4 测了循环开销但简单用例上最终路由一致。
13. **为什么评测用例只有 6 个？** 当前内置用例少且太简单，是已知技术债；需要补「BM25 失败、语义成功」的 paraphrase 用例才能真正测 H2。
14. **Agent 相比固定 hybrid 增加了什么？** 证据充分性判断 + 查询改写再检索 + 可解释早停；多花 1.2 次工具调用 + 1.7 次 replan。
15. **时延怎么控制？** 总时限（模型路径 180s）、阶段超时（检索 30s/合成 100s）、evidence_evaluate 的 budget/timeout 早停。
16. **为什么 single Agent 不是 multi-agent？** 单 Issue 分诊是线性决策，multi-agent 只加协调成本和失败面。
17. **embedding 会阻塞事件循环吗？** BgeM3 用 asyncio.to_thread 包裹 encode，避免阻塞 FastAPI/LangGraph event loop。
18. **content_hash 怎么用？** 内容没变就跳过 re-embed，变了重新 embed，实现增量索引。
19. **数据库迁移怎么做？** PRAGMA user_version + 幂等 CREATE TABLE IF NOT EXISTS，不破坏旧 FTS5，旧库兼容升级。
20. **没实测的数据你怎么处理？** 明确标 NOT_MEASURED / 未测，绝不虚构（如 H2 语义增益、真实 LLM 规划质量、cost）。
