# IssueGate Agent Handoff

## Project history
Original V1: Codex
V2 Hybrid RAG / Agent / Evaluation: Claude Code
V3 Side Candidate + HITL Level 2: Claude Code
V3 audit / stabilization: Codex
V4: Codex → Claude Code handoff

## Current owner
Claude Code

## Project status
**V5.6.3 COMPLETE**（项目收尾）

- Core benchmark: **22 Human-Verified real GitHub issues**
- Final benchmark: **COMPLETE**（route 14/22，over-dev 0，ungrounded 0，unsupported plan 0，guardrail 1）
- Human Gold: **FROZEN**（human_verified_gold_hash `0217f414…`）
- Adaptive Evidence Acquisition: **IMPLEMENTED / UNIT-TESTED / NOT QUANTITATIVELY EXERCISED ON QUALIFIED REAL CASES**
- Known limitations: documented（FINAL_V5_6_3_REPORT.md + Amendment 3 FINAL）
- **No V6 planned.**

## Current milestone
V5.6.3 项目收尾完成。最终结论：V5 消除 over-development 但过校正为过度保守（ready_for_coding 0/5、docs_help 1/3）。

## Last updated
2026-09-15（Asia/Shanghai）

## Credential location
- Credential location: `%USERPROFILE%\.issuegate\secrets.env`（项目仓库之外）。
- Credential values: **NEVER STORED IN REPOSITORY**；只读入当前进程环境变量，绝不写入源码/文档/artifacts/git。
- GITHUB_TOKEN: available
- DEEPSEEK_API_KEY: available
- 加载顺序：进程环境变量优先 → `secrets.env` 兜底（`issuegate/secrets.py`）。下一个 Agent 直接读固定路径，不要向用户索要 token。

## Stable baseline
V3 STABLE，接管基线 200 passed。
冻结 V3 指标：53/62 候选召回、53/59 当前弱标注口径精确率、59/160 审核量、37/37 已召回但原路由阻挡样本恢复。未改冻结集/阈值。

## Completed
- V4 Planning Check；计划 docs/superpowers/plans/2026-09-15-v4.md。
- V4-A Level 4：服务端快照、pending review、人工确认/否认、SQLite 持久化、刷新恢复、更正和版本冲突处理。
- 本地人工确认生成 confirmed_duplicate 关联；拒绝/更正恢复原始主路由与 missing_information。没有 GitHub 写操作。
- API：GET /api/analyses/{id}、GET /api/reviews/{id}、POST /api/reviews/{id}/decision；/api/analyze 与 /api/demo 自动保存快照。
- UI 实测：否认→刷新恢复→改为确认；390px 无横向溢出，无脚本异常。
- 20 条固定分层子集；真实 BGE-M3 的 C-new/D-scripted 各20条，共40条全部运行成功。
- D-real 接线测试：真实 DeepSeekClient 类使用 MockTransport 经过 HTTP 规划和合成；这只是测试，非真实线上结果。

## In progress
无。V5.6 协议已冻结，等待人工确认 gold。

## Not started
- V5.6 40-case Evidence Snapshot + D-real run（等人工确认 gold/protocol 后）。
- V5.6 8×3 repeatability audit。
- V4 人工盲评（manual_quality_review.jsonl 已生成，仍 AWAITING_HUMAN_REVIEW）。

## Environment note（重要）
`regex 2026.9.10` 的 `_regex` C 扩展 DLL 在本机加载失败，导致 BGE-M3 无法加载。已降级为 **regex 2025.10.22**（满足 transformers>=2025.10.22）。项目无 lockfile，若重建 venv 装了 2026.x 版 regex 需再次降级。Windows verified regex version = 2025.10.22。

## Files changed by current agent
本轮 V4：
- issuegate/domain.py：HumanReviewDecision、ReviewDecisionRequest、兼容 AnalysisResult.analysis_id/human_reviews。
- issuegate/store.py：SCHEMA_VERSION=2，analysis_snapshots/human_reviews 增量表。
- issuegate/reviews.py：ReviewStore.save_analysis/read_analysis/read_review/decide；事务和版本检查；从原快照投影决策。
- issuegate/api.py：review_store、分析保存及3个审核/恢复端点。
- issuegate/web/app.js：renderCandidates、提交审核、localStorage ID 与 restoreAnalysis。
- issuegate/web/styles.css：局部审核卡片样式。
- issuegate/real_evaluation.py：select_subset、run、summarize、record_result、CLI。
- tests/test_reviews.py：4项持久化/API测试。
- tests/test_real_evaluation.py：7项抽样/指标/Provider接线测试。
- tests/ui_reviews.cjs：真实本地API的UI测试。
- docs/superpowers/plans/2026-09-15-v4.md、docs/development/V4_CHANGELOG.md、此文件。
- artifacts/v4-baselines-20260915/：subset、manifest、results、summary（artifacts被Git忽略，交接需保留）。
- artifacts/v4-human-review-mobile.png、artifacts/v4-ui-test.db：UI验证产物。
上轮 Codex 已修改 agent.py/test_agent.py 的模型重复路由红线；勿回退。

## Files changed by current agent (Claude Code, V4-B 准备)
- issuegate/github.py：新增 `resolve_commit_before(owner, repo, cutoff)`（按 cutoff 取最近 commit，避免未来泄漏）；`fetch_markdown_docs` 增加 `ref` 参数并把 doc id 由 `doc-{index}` 改为 `doc-{safe_path}`（跨 ref 可复现）。
- issuegate/evidence_snapshot.py（新增）：Evidence Universe 抓取/缓存/合并/manifest。`fetch_case_evidence` 按 cutoff 冻结 comments/history/docs/code；`build_snapshot` 写 per-case 文件 + manifest（per-case hash + whole hash）；`load_snapshot`/`merge_case` 供三组共享同一证据且不改动冻结数据。id 加 `snap-` 前缀避免与冻结 id 冲突；token 只读 env，绝不写入产物。
- issuegate/real_evaluation.py：新增 `--evidence-snapshot PATH`，把快照合并进每个 case 再建 FixtureContext；manifest 记录 `evidence_snapshot` 的 whole sha256。默认（无快照）行为不变，旧基线可复现。
- tests/test_evidence_snapshot.py（新增）：4 项离线测试（MockTransport）——cutoff 过滤、id 命名空间、merge 不改冻结、build/load round-trip + 确定性 + 无 secret 泄漏。
- scripts/build_manual_review.py（新增）+ artifacts/v4-manual-review/：20 case 盲评表 manual_quality_review.jsonl、key.jsonl、rubric.md。仅 DETERMINISTIC 与 MODEL-ASSISTED，非人工；Human Quality Score=NOT_MEASURED。
- issuegate/secrets.py（新增）：github_token()/deepseek_api_key()，进程 env 优先 → `%USERPROFILE%\.issuegate\secrets.env` 兜底；值绝不写产物。evidence_snapshot/service 已接入。
- issuegate/chunking.py：修复 `_make_chunks` 在 `line_starts` 含 None 元素时 `None + int` 崩溃（超大无顶层符号代码文件 fallback 被拆多块时触发）；tests/test_chunking.py 增回归测试。
- .gitignore：补充 `.env.*`/`*.env`/`*.secret`/`secrets.env`（保留 `!.env.example`）。
- 未改动：冻结 eval_real_world.jsonl、frozen gold/threshold、V4-A 审核闭环、agent.py 模型路由红线。

## Latest tests
command:
`.\.venv\Scripts\python.exe -m pytest -q --basetemp=.test-v4-final -p no:cacheprovider`

result:
**211 passed in 45.52s**，exit 0，无 fail/skip。
定向 reviews/migration/api：15 passed。
定向 real_evaluation：7 passed。
UI：PASS reject / reload / correction / mobile / no page errors。

## Latest evaluation
artifacts/v4-baselines-20260915/summary.json
- C-new：20条，原gold路由命中60%，平均工具1，P50/P95=103/132ms。
- D-scripted：20条，原gold路由命中60%，平均工具4.3，平均replan1.6，early stop20%，P50/P95=365/450ms。
- 真正使用本地 BGE-M3，排除预先建索引耗时。
- D-real 未运行；不得从 scripted 结果推断真实 Agent 的性价比。
- 子集各类型4条，共20条，sha256 固定抽样；源码和文档快照均为0，无法据此评估维护方案可执行性。
- gold duplicate route 与当前 side candidate 不同，60%不是校准后的产品质量指标。
- usage 不可得保持 NOT_MEASURED，不按0计真实API成本。

带 Evidence Universe 重跑（Claude Code，560 条证据，0 未来泄漏）：
artifacts/v4-baselines-snap-02/summary.json + artifacts/v4-evidence-snapshot-01/manifest.json（whole sha256 `7ae7d7e2…`）
- C-new：route 55%（旧 60%），平均工具1，P50/P95=89/135ms。
- D-scripted：route 50%（旧 60%），平均工具3.15，平均replan0.45，early stop80%，P50/P95=233/265ms。
- 关键：证据越丰富，确定性/脚本基线 route 命中反而下降（被更多候选稀释）；真实 Agent 是否更强须等 D-real。

D-real 完整 20 条（真实 deepseek-flash，execution_success_rate 1.0）：
artifacts/v4-real-run-01/summary.json
- D-real route 55%（=C-new，>D-scripted 50%）；avg tools 4.1、replan 0.2、early stop 90%。
- P50/P95=17620/34000ms（约 C-new 的 217×）；input 323k / output 75k tokens；guardrail downgrade 2。
- 按类型：question 上 D-real 4/4（guardrail 拦截 docs_help，C-new 3/4、D-scripted 2/4）；feature 上 D-real 3/4（feature-32076 过度判 ready）。
- 结论=结果 B：D-real 与 C-new 打平但慢 ~217×，不构成默认启用 Agent 的理由；价值在 guardrail 与复杂长尾。
- cost=NOT_MEASURED（deepseek-flash 无公开定价）；人工盲评未完成，质量分 NOT_MEASURED。

## Architecture decisions
SQLite保存服务端原始分析，审核绑定analysis ID和Evidence ID；不接受浏览器上传任意分析结果创建确认。每次新分析独立审核，避免旧确认污染新证据。版本冲突返回409。reviewer是自报本地名称，无登录认证。localStorage只存分析ID，不存密钥。

## Product red lines
- ready_for_coding 经过确定性准入检查。
- 关键结论绑定真实Evidence；审核只能针对已生成候选。
- 相似度/LLM不能自动confirmed_duplicate；本轮只有显式人工操作能确认。
- GitHub read-only。

## Known issues
- V4-B 的任务成功、语义支持、无依据断言、invalid tool rate 和cost仍未测量。
- 评测当前没有可用于源码方案判断的fixture；需独立补充资料和金标。
- 真实API失败时工具调用数缺少中途轨迹，当前失败记录按0并附failure分类；在评估失败样本成本前需补全中途工具遥测。
- 本地工具没有用户认证/审核事件历史表，只保存最新决策及版本。
- 既有工作区dirty，staged/unstaged/untracked混合。无Git现场清理或提交。

## Current blockers
无 credential blocker（GITHUB_TOKEN / DEEPSEEK_API_KEY 均已配置于 `%USERPROFILE%\.issuegate\secrets.env`）。
当前唯一未完成项：**人工盲评**（manual_quality_review.jsonl 已生成，等待人工填写）。

## Next exact task
1. 等人工决定：是否扩展新公开 GitHub issue 重选 D/F/H（现有 pool 0/15 PASS，需真实 evidence curation，非 label 映射）。扩展需 read-only + cutoff/commit-aware + 记录 source_pool=expanded_real_github。
2. 若扩展：fetch 候选 → build evidence → 按 amendment protocol judge fit → 冻结 case list v2 + gold v2 → 全量 Evidence Snapshot → human_gold_review_v2.md。
3. 每个 Phase 更新 V5_CHANGELOG 与本文档；继续遵守：不 reset/clean/commit，不输出 secret，不改冻结 gold/threshold，不 Multi-Agent/GraphRAG/Reranker/换 Embedding/换向量库/GitHub write-back/自动 confirmed_duplicate。

## Do not do
不reset/clean/restore/checkout/stage/unstage/commit，不删除未提交工作。
不输出secret、不写GitHub、不改冻结阈值/gold。
不启动Multi-Agent、GraphRAG、新Embedding/数据库或V5。
不把MockTransport/ScriptedDeepSeek/执行成功率写成真实模型准确率。

## Commands useful for next agent
工作目录为当前 IssueGate 根目录。
- 定向：`.\.venv\Scripts\python.exe -m pytest tests/test_reviews.py tests/test_real_evaluation.py -q --basetemp=.test-v4-targeted -p no:cacheprovider`
- 全量：`.\.venv\Scripts\python.exe -m pytest -q --basetemp=.test-v4-final -p no:cacheprovider`
- 真实实验（新目录，本地隐藏输入）：`.\.venv\Scripts\python.exe -m issuegate.real_evaluation --ask-key --output artifacts/v4-real-run-01`
- 基线：`.\.venv\Scripts\python.exe -m issuegate.real_evaluation --baselines-only --output artifacts/v4-baselines-run-02`
- Evidence Universe 抓取（需 GITHUB_TOKEN，read-only）：`.\.venv\Scripts\python.exe -m issuegate.evidence_snapshot --output artifacts/v4-evidence-snapshot-01 [--limit 3]`
- 带快照的三组评测：`.\.venv\Scripts\python.exe -m issuegate.real_evaluation --evidence-snapshot artifacts/v4-evidence-snapshot-01 --ask-key --output artifacts/v4-real-run-01`
- 启动UI测试服务：设置ISSUEGATE_DB_PATH为测试DB，运行uvicorn端口8017；通过bundled Node + NODE_PATH执行tests/ui_reviews.cjs。
