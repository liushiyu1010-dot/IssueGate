# Codex Return Takeover Audit

日期：2026-09-15  
审计对象：IssueGate 当前工作区  
审计结论：**V3 STABLE（修复 1 个红线缺口后）**

## 1. 原 Codex V1 架构基础

V1 已具备 FastAPI API、LangGraph 单 Agent、GitHub 只读工具、SQLite FTS5、规则分类与完整性检查、DeepSeek 两阶段调用、证据引用、维护方案、Web 工作台和基础评测。当前 Git 历史没有可靠 clean baseline，因此本结论来自现有 staged 基础与代码结构，不能精确归属每一行历史实现。

## 2. Claude 实际增加的内容

当前代码中真实存在并通过测试的增量包括：结构化 chunk、BGE-M3 provider、sqlite-vec 与 numpy fallback、BM25/Vector/Hybrid/RRF、语义 relation、Agentic evidence evaluate/query rewrite/replan/early stop、确定性 grounding guardrail、A/B/C/D 离线评测、真实 GitHub 数据集、`RelatedCandidate`、`secondary_actions`、HITL 标志与前端候选展示。

## 3. Claude 实际修改的内容

`domain.py` 扩充 Evidence、AnalysisResult 与维护方案模型；`heuristics.py` 将“可能相关”从主路由拆到 side candidate；`agent.py` 加入模型规划、动态检索、证据评估、重规划、Guardrail 和人工复核节点；`service.py` 接入 Hybrid RAG；`store.py` 增加 chunk schema；`evaluation.py` 增加 A/B/C/D 与检索指标；Web 增加候选、人工复核、Agent trace 和检索方式展示。测试断言相应从旧的 `related_issues/POSSIBLY_RELATED` 调整为 `possibly_related`。

## 4. 当前完整架构

主链路为：GitHub Issue → GitHub 只读读取 → 确定性分类与线索抽取 → DeepSeek 检索规划 → GitHub history/docs/discussion/code → chunk/index → BM25 与 BGE-M3 Vector → RRF → Evidence → relation/RelatedCandidate → DeepSeek synthesis → deterministic Guardrail → primary route + human review → FastAPI → Web。

无模型密钥时走：fetch → inspect → 固定 docs/history 检索 → 规则合成。

## 5. 当前数据模型

`Evidence` 支持 path、line、commit SHA、chunk、similarity、retrieval method 和 embedding model；`RelatedCandidate` 保存 Issue、词面/语义分数、召回方式、Evidence ID 和人工复核要求；`AnalysisResult` 支持 `possibly_related`、`secondary_actions`、`needs_human_review`、`human_review_reasons`、`stop_reason`、`eval_trace`、`retrieval_methods_used` 与 `replan_count`。旧 JSON 缺少新字段时依靠默认值兼容。所有候选 Evidence ID 已纳入 Pydantic 引用真实性校验。

## 6. 当前调用链

模型路径的 LangGraph 为：`fetch → inspect → model_plan → retrieve → evidence_evaluate → replan（最多预算）→ deep_synthesize → guardrail → human_review → END`。规则路径为：`fetch → inspect → search_docs/search_issues → synthesize → END`。最大工具调用默认 6；模型工作流总时限默认 180 秒，规则路径 45 秒。

## 7. RAG 当前真实状态

- BGE-M3 已在 `HF_HUB_OFFLINE=1`、`TRANSFORMERS_OFFLINE=1` 下真实加载并推理：1024 维，范数 1.00000008，首次加载加单条推理 2235 ms。
- sqlite-vec 可加载，`vec0 float[1024]` smoke test 通过；初始化失败时降级到 numpy。
- 默认 embedding 为本地 BGE-M3；缺少 sentence-transformers 时降级为 `hash-lexical`；显式 `none/bm25` 时只使用 BM25。
- Hybrid 模式分别取 BM25 和 Vector 排名，再以 `1/(60+rank+1)` 做 RRF；Vector 最低分默认 0.35。
- `similarity_score` 只在真实 vector 命中时写入 Evidence；只有 `embedding_model == bge-m3` 才能触发 semantic relation，hash fallback 不冒充语义模型。
- 当前 `issuegate.db` 有 FTS、chunk、vec 表，schema version 为 1；审计时 evidence 42 行、chunk 0 行、vector 0 行。运行能力已验证，但该数据库没有可用于证明历史索引规模的持久数据。

## 8. Agent 当前真实状态

动态 Agent 能按类别选择工具，执行 evidence evaluate，证据不足时 query rewrite 并 replan，达到充分证据、两次重规划、工具预算或时限时停止。`eval_trace`、`tool_trace`、`stop_reason` 与耗时拆解均回传 API。离线 D 组用 `ScriptedDeepSeek`，它只验证编排逻辑，不等价于真实 DeepSeek。

## 9. Relation 当前真实状态

词面相似度 ≥0.35 产生 `possibly_related`；真实 BGE-M3 相似度 ≥0.45 可 semantic rescue；`confirmed_duplicate` 还必须满足词面 ≥0.58、版本匹配且 Evidence 带 `verified_duplicate=True`。候选只进入 `possibly_related`，不会改变 primary route。信息不足可同时返回 `route=needs_info`、候选、`review_related_issue` 与 `request_more_info`。

## 10. Guardrail 当前真实状态

Guardrail 会移除未知 Evidence ID、错误源码路径和不一致 commit SHA；`docs_help` 必须有直接相关文档；`ready_for_coding` 必须有真实代码位置、测试计划和验收标准。审计发现模型原先可以直接返回 `duplicate_review`，绕过 verified signal。本次已在 `agent.py` 增加确定性复核：没有 `confirmed_duplicate` 时先恢复确定性主路由，再运行准入 Guardrail；对应回归测试已先红后绿。

## 11. HITL 当前真实状态

当前为 **Level 2：flag + reason + candidate data**。后端返回候选、原因与 `needs_human_review`，前端显示“可能相关 · 待确认”。没有确认/否认按钮，没有 local/session 状态持久化，也没有 GitHub write-back。该完成度与只读 MVP 一致，但不能表述为完整人工审批工作流。

## 12. Frontend 当前真实状态

前端能展示主路由、候选 Issue、人工复核原因、维护方案、引用原文、Agent 停止原因、检索方式、工具轨迹和耗时；候选文案未写成“重复 Issue”。网络请求只有本地 `/api/demo` 与 `/api/analyze`，GitHub 客户端只执行 GET。界面没有伪造的确认持久化能力。

## 13. Evaluation 当前真实状态

`evaluation.py` 的 A/B/C/D 分别是直接规则、BM25、Hybrid、Hybrid+Agentic。默认 embedder 是 `HashEmbeddingProvider`；D 组使用 `ScriptedDeepSeek`。因此该框架可评估检索、路由和编排，但不能单独证明真实 BGE-M3 或 DeepSeek 的线上生成质量。V3 没有独立结果文件；候选指标由 Phase 10 artifact 的相似度字段按 V3 阈值重算，本次已固化到 `artifacts/v3-takeover-verification.json`。

## 14. Datasets 当前真实状态

`eval_real_world.jsonl` 有 160 个唯一 case，全部 `source=github` 且 `is_real=true`：62 duplicate、20 hard negative、30 needs-info、23 feature、25 question。数据冻结清单以 LF 规范化内容计算 SHA；Windows 工作区的 CRLF 原始字节 hash 不同，但 LF 规范化后与 manifest 完全一致。按实际评测 cutoff 过滤后，没有任何晚于目标 Issue 创建时点的证据被纳入。

`eval_real_hardneg.jsonl` 有 114 对且全部为 weak gold。Phase 10.3 的 strong hard negative 只有 2 对，因此 99.1% 只能作为 weak-gold 上界和风险方向，不能作为最终真实误报率。

## 15. Artifacts 当前真实状态

存在 Phase 7、8、8.1、9、10、10.1 artifacts。`phase10-results.jsonl` 有 160 条唯一记录并能与 real-world dataset 一一对应。没有 V3 独立运行 artifact；本次新增的 takeover verification 记录了重算口径、运行时探针与限制。既有 live comparison 只覆盖特定样例，不能替代总体模型评测。

## 16. 当前测试结果

接管初始全量测试：`199 passed in 35.88s`。本次红线回归测试在修复前准确失败，修复后单测通过；最终全量测试为 `200 passed in 35.29s`，exit code 0，无 fail/skip。测试命令使用仓库内 `.test-tmp`，避免 Windows 用户临时目录权限干扰。

## 17. Git 工作区状态

仓库包含大量 `A`、`AM` 和 `??`，V1、V2、V3 与报告无法仅凭 diff 可靠归属。审计没有 reset、clean、restore、checkout、stage、unstage 或 commit。当前代理只新增/修改本报告、handoff、verification artifact、`agent.py` 与 `test_agent.py`。

## 18. 文档与代码一致性

Hybrid RAG、BGE-M3、sqlite-vec、Agentic loop、side candidate、secondary actions、引用校验和前端“待确认”均与代码一致。两处需校正：V3 报告未说明候选指标没有专用 V3 artifact；“Human Review”实际只有 Level 2。原先文档宣称的重复红线在规则路径成立，但模型路径存在缺口，本次已修复。

## 19. 测试修改是否合理

重点测试变化符合产品语义，没有发现为了通过而降低标准：旧 `POSSIBLY_RELATED` 从 `related_issues` 移到 `possibly_related`；API demo 不再自动走 duplicate route；评测中的确认重复样本显式增加 `verified_duplicate=True`。语义 0.99 仍不能确认重复，信息不足与候选并存，hard negative 不改主路由，均有明确回归测试。

## 20. Regression

发现并修复 1 个严重但局部的 regression：DeepSeek synthesis 可直接给出 `duplicate_review`，旧 Guardrail 未要求 verified signal。修复后模型只能保留 side candidate；若尝试把未验证候选判成重复，会回到确定性主路由并再次经过开发准入约束。

## 21. 严重技术债

没有发现阻断 V3 的技术债。剩余债务：V3 指标缺少专用可执行 evaluator/artifact；真实 DeepSeek 生成质量没有系统离线金标评测；生产 DB 当前无 chunk/vector 存量；GitHub live 路径没有把平台 duplicate 结构化信号写入 `verified_duplicate`，因此线上只能提示候选，不能自动形成确认重复结论。

## 22. V3 是否真正完成

以“Primary Route + Side Candidate + Level-2 HITL + 只读 GitHub”为范围，V3 已完成并稳定。若把“Human Review”理解为可点击确认、持久化审批，则未完成，但该能力不属于当前只读 MVP，不能据此启动 V4 或扩展 GitHub 写操作。

## 23. 只在报告中完成的部分

- V3 候选指标没有专用执行脚本或原始 V3 结果文件，本次只能从冻结 Phase 10 artifact 重算。
- 真实 DeepSeek 不在 A/B/C/D 中，模型质量未由该实验验证。
- HITL 没有 Level 3/4 交互与状态。
- `verified_duplicate` 数据结构存在，但生产 GitHub 搜索目前不会生成该标记。

## 24. 可安全使用的简历数字

可写：在 160 条真实 GitHub Issue 冻结集上，side candidate 召回 53/62（85.5%）、当前数据口径精确率 53/59（89.8%）、审核量 59/160（36.9%）；37 个在既有 route policy 下被 `needs_info` 挡住、但已被语义/词面检索找到的重复样本全部保留为 side candidate；候选不会改变主路由；最终 200 项测试通过（以最终测试为准）。

必须同时限定：89.8% 依赖 weak hard-negative 口径，是估计上界；指标衡量候选检索与安全编排，不代表真实 DeepSeek 生成准确率。不要写“真实 hard-negative FP 精确为 99.1%”，也不要把 Level-2 HITL 写成完整人工审批系统。

## 25. 下一阶段最值得做的事

V3 当前应停止扩展并保持 **V3 STABLE**。下一项高价值任务是建立独立、可执行的 V3 evaluator，输出候选 TP/FP/FN、blocked recovery、primary-route stability 与数据 hash；随后再用少量人工金标样本评测真实 DeepSeek 方案可采纳率。该工作应在用户提出下一项产品任务后启动。

## 最终判断

当前架构的核心分工成立：召回由 Hybrid RAG 提供，主路由与开发准入由确定性规则控制，重复确认留给 verified signal/人工。修复模型绕过重复红线的问题后，没有剩余 blocker。项目状态标记为 **V3 STABLE**。
