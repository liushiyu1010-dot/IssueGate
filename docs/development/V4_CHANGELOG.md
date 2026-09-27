# IssueGate V4 Development Changelog

## 2026-09-15 规划检查

### Agent
Codex
### Goal
从 V3 稳定基线进入人工审核闭环和真实 Agent 评测。
### Files changed
- docs/superpowers/plans/2026-09-15-v4.md：明确快照、事务审核、前端恢复和同证据评测方案。
- docs/development/AGENT_HANDOFF.md：记录 V4 起点。
### Behavior change
修改前：V3 Level 2。修改后：本节点只有规划，无业务变更。
### Product impact
后续人工决策可追溯且不会丢失原处理流程。
### Tests
基线：上次已实测 200 passed；本节点未改业务代码。
### Evaluation
真实 Provider 已存在；当前进程 DEEPSEEK_API_KEY/OPENAI_API_KEY 均未配置。
### Risks / limitations
真实 API 实验可能需要在用户已配置密钥的终端运行。
### Next step
先完成审核模型与 SQLite 存储测试。

## 2026-09-15 14:58

### Agent
Codex
### Goal
完成服务端人工决策持久化与 API 合约。
### Files changed
- issuegate/domain.py：新增审核模型、请求版本与兼容结果字段。
- issuegate/store.py：version 2 增量 migration，保留旧 FTS/chunk 数据。
- issuegate/reviews.py：分析快照、事务更新、乐观锁和工作流投影。
- issuegate/api.py：分析自动保存，新增读取分析/审核和提交决策接口。
- tests/test_reviews.py：重开数据库、确认/更正、隔离、409/404/422 合约。
### Behavior change
修改前：只有审核标志。修改后：服务端持久化人工决策，否认恢复原始路线，确认重复保留 human 来源。
### Product impact
避免审核丢失以及误确认后无法继续原流程。
### Tests
15 passed in 8.54s（reviews、migration、API）。
### Evaluation
本阶段未运行真实模型评测。
### Risks / limitations
reviewer 是本地自报名称，不是账号认证。快照之间不自动继承审核。
### Next step
候选卡片交互及刷新恢复验证。

## 2026-09-15 15:05

### Agent
Codex
### Goal
完成 HITL Level 4 前端与工作流验证。
### Files changed
- issuegate/web/app.js：审核按钮、原因、状态和时间；localStorage 只保存分析 ID，刷新读取服务端。
- issuegate/web/styles.css：局部候选操作布局。
- tests/ui_reviews.cjs：真实 API 下否认、刷新、改为确认、手机布局测试。
### Behavior change
修改前：候选只有外链。修改后：可确认/否认，可刷新恢复，可更正；仅更新本地状态。
### Product impact
实现候选→人工判断→持久化→继续原流程。
### Tests
204 passed in 45.69s。Playwright：否认、刷新恢复、更正确认、390px 无横向溢出、无脚本错误全部通过。
### Evaluation
本节点未调用 DeepSeek。
### Risks / limitations
本地单用户工具，无身份认证；重新分析建立新快照，不静默继承人工判定。
### Next step
运行冻结 20 条 C-new/D-scripted 基线，准备 D-real。

## 2026-09-15 15:06

### Agent
Codex
### Goal
建立真实 Provider 评测入口并验证可复现基线。
### Files changed
- issuegate/real_evaluation.py：20 条确定性分层抽样、同证据三组运行、逐条产物、usage、错误分类与汇总；--ask-key 本地输入不保存。
- tests/test_real_evaluation.py：抽样、未测量语义、分类及 DeepSeekClient HTTP 两阶段接入测试。
- artifacts/v4-baselines-20260915/：子集、hash、40 条基线结果与汇总。
### Behavior change
修改前：只有 scripted 评测。修改后：存在可直接运行真实 DeepSeek 的独立 harness；D-real 尚未实际执行。
### Product impact
可区分执行成功和实际建议质量，保留同输入比较所需证据。
### Tests
评测定向：7 passed in 1.28s；最终全量：211 passed in 45.52s。HTTP 测试使用 MockTransport，只验证 Provider 接线，不冒充线上实验。
### Evaluation
真实 BGE-M3；20 条各组：C-new 路由历史口径 60%，P50/P95=103/132ms，平均工具1；D-scripted 60%，365/450ms，平均工具4.3，重规划1.6，提前停止20%。不含建索引时间。
### Risks / limitations
当前环境无密钥且 8000 服务未运行，D-real 未执行。20 条原始数据无 code_snapshots/docs；任务成功、语义支持、无依据断言、invalid tool rate 和成本未测量。不能判定真实 Agent 是否值得默认启用。
### Next step
在本机配置凭据后运行 D-real；补独立源码/文档评测材料与人工金标，保持原 frozen 数据不变。

## 2026-09-15 V4-B 接管 + Evidence Universe 基础设施

### Agent
Claude Code

### Goal
从 Codex 接管 V4，验证 V4-A，并把 V4-B 的第一优先级——固定 Evidence Universe——从「缺失」推进到「离线可测、凭据就绪即可抓取」。不重做 V4-A，不新起一套评测框架。

### Files changed
- issuegate/github.py：新增 `resolve_commit_before(owner, repo, cutoff)`，`fetch_markdown_docs` 增加 `ref` 参数且 doc id 改为路径派生（跨 ref 可复现）。均为向后兼容的增量。
- issuegate/evidence_snapshot.py（新增）：`fetch_case_evidence` 按 cutoff 冻结 comments/history/docs/code；`build_snapshot` 写 per-case + manifest（per-case hash 与 whole hash）；`load_snapshot`/`merge_case`。id 加 `snap-` 前缀；token 只读 env，绝不写产物。
- issuegate/real_evaluation.py：新增 `--evidence-snapshot PATH`，合并快照后再建 FixtureContext，三组共享同一证据；manifest 记录快照 whole sha256。
- tests/test_evidence_snapshot.py（新增）：4 项离线测试。
- scripts/build_manual_review.py（新增）+ artifacts/v4-manual-review/：20 case 盲评表、key、rubric。

### Behavior change
改前：20 条子集的 code_snapshots/documents 均为 0，无法公平评估真实 Agent 的可执行维护方案；D-real 无法与 C-new/D-scripted 共享同一证据宇宙。改后：存在按 cutoff 冻结、可缓存、带 hash 的证据快照生成/加载/合并路径；默认（不带快照）行为不变，旧基线可复现。

### Product impact
为「真实 Agent 是否值得默认启用」提供可比的证据基础，且不覆盖冻结 gold/threshold，不破坏 V4-A。

### Tests
新增 evidence_snapshot 4 项（MockTransport，无网络无密钥）通过；real_evaluation 7 项与 github 22 项回归通过。

### Evaluation
本节点无真实 D-real 运行（无凭据）。20 条子集实测分布：dup/needsinfo/question/feature/hardneg 各 4 条；历史 issue 共 8 条（dup 4 + hardneg 4），documents/comments/discussions/code_snapshots 全部为 0。D-real 仍 NOT_MEASURED。

### Risks / limitations
- 真实抓取需 GITHUB_TOKEN（read-only），D-real 需 DEEPSEEK_API_KEY，当前均未配置。
- Evidence Snapshot 尚未真实抓取；`search_issues` 只返回比当前 issue 更早的历史 issue（原有语义），可能漏掉「略新但仍早于 cutoff」的相关 issue——若后续发现覆盖不足需评估是否放宽，但不得改 frozen gold。
- 快照补充的历史 issue 会稀释 dup 的检索候选，需在重跑基线时观察 recall 是否受影响。

### Next step
配置 GITHUB_TOKEN 后 `--limit 3` smoke 抓取，再全 20 条；配置 DEEPSEEK_API_KEY 后带快照跑三组；人工填写盲评表；完成 V4 最终报告。

## 2026-09-15 V4-B credential 就绪 + Evidence Universe 真实抓取

### Agent
Claude Code

### Goal
解决 V4-B credential blocker，建立仓库外的本地密钥文件；用 GITHUB_TOKEN 真实抓取 20 条 Evidence Universe 并验证 cutoff 无未来泄漏；修复由此暴露的 chunking 潜在 bug。

### Files changed
- 仓库外新增 `%USERPROFILE%\.issuegate\secrets.env`（只存 GITHUB_TOKEN；DEEPSEEK_API_KEY 尚未提供）。不在仓库内。
- issuegate/secrets.py（新增）：`github_token()`/`deepseek_api_key()`，进程环境变量优先 → secrets.env 兜底；值绝不写产物。
- issuegate/evidence_snapshot.py：`main()` 改用 `github_token()`（不再只读 `os.getenv`）。
- issuegate/service.py：`deepseek_settings()` 的 key 改用 `deepseek_api_key()`（env→secrets.env 兜底）。
- issuegate/chunking.py：修复 `_make_chunks` 在 `line_starts` 含 None 元素时 `None + int` 崩溃（超大无顶层符号的代码文件 fallback 被拆成多块时触发）。
- tests/test_chunking.py：新增回归测试覆盖该崩溃路径。
- .gitignore：补充 `.env.*`/`*.env`/`*.secret`/`secrets.env`（保留 `!.env.example`）。

### Behavior change
改前：无凭据、无证据，D-real 无法公平评估。改后：GITHUB_TOKEN 从仓库外 secrets 文件加载；20 条 Evidence Universe 真实抓取完成（560 条 evidence，0 条未来泄漏），C-new/D-scripted 可在同一证据宇宙上重跑。

### Product impact
为 V4-B 三组对比提供真实、按 cutoff 冻结、可缓存、带 hash 的证据基础；不改冻结 gold/threshold，不破坏 V4-A。

### Tests
chunking 13 项（含新增回归）通过；evidence_snapshot/service/deepseek 定向通过；全量 215+1=216 待重跑确认。

### Evaluation
Evidence Universe：20 case × (code 5 + docs 10–20 + comments 0–20 + 补充 history 0–8)，共 560 条，0 violations；commit 均取 cutoff 前最近一次。带快照重跑 C-new/D-scripted（同 20 case、同 560 证据、同 cutoff、同 BGE-M3）：

| | 旧（8 条冻结证据） | 新（560 条证据宇宙） |
|---|---|---|
| C-new route | 60% | **55%** |
| D-scripted route | 60% | **50%** |
| D-scripted 平均工具 | 4.3 | 3.15 |
| D-scripted 平均 replan | 1.6 | 0.45 |
| D-scripted early stop | 20% | 80% |

关键发现：route 命中下降**全部集中在 question 类型**（C-new 4/4→3/4，D-scripted 4/4→2/4），且翻转方向是 `needs_info → docs_help`（rw-question-67018 双策略、rw-question-10764 D-scripted）。即证据宇宙补齐文档后，question 类现在能检索到文档并给出 docs_help——这**未必是退化**，很可能比「要求补充信息」更正确。dup/hardneg 仍 0/4（gold 口径已知不匹配 side candidate）。该 route 仍为 Phase 10 历史口径，非校准后的产品质量指标；真实 Agent 是否更强须等 D-real。

### Risks / limitations
- BGE-M3 在 CPU 上对 560 条证据建索引耗时显著（每 case 约 100s，20 条约 37 分钟）。
- DEEPSEEK_API_KEY 仍未提供，D-real 无法执行。

### Next step
提供 DEEPSEEK_API_KEY 后做 3-case D-real smoke → 20-case D-real；人工填写盲评表；完成 V4 最终报告。

## 2026-09-15 V4-B D-real 完成 + 三组对比

### Agent
Claude Code

### Goal
DEEPSEEK_API_KEY 就绪后执行真实 DeepSeek Agent 评测：3-case smoke → 完整 20-case，产出三组对比与结论。

### Files changed
- issuegate/real_evaluation.py：新增 `--subset PATH`（smoke 用）；结果 schema 增加 `error_message`（失败可归因）。
- scripts/build_manual_review.py：盲评表从 2 策略扩展为 3 策略（C-new/D-scripted/D-real），结果改读 `v4-real-run-01/results.jsonl`。
- docs/development/2026-09-15-v4-implementation-report.md：补全 D-real 结果、case 类型分解、产品结论。

### Behavior change
改前：D-real NOT RUN。改后：真实 DeepSeek 在 560 条 Evidence Universe 上跑完 20 条（execution_success_rate 1.0），得到 C-new/D-scripted/D-real 三组可比数据。

### Product impact
回答 V4-B 的核心产品问题：真实 Agent 是否值得默认启用。

### Tests
全量 216 passed（无回归）。smoke 阶段 rw-hardneg-30938 曾瞬时 ModelResponseError（3-case 连续负载），单跑成功，判定瞬时故障。

### Evaluation
三组（同一证据宇宙、同 cutoff、同 BGE-M3）：
- route（历史 gold）：C-new 55% = D-real 55% > D-scripted 50%。
- 按类型：question 上 D-real 4/4（guardrail 拦截 docs_help，C-new 3/4、D-scripted 2/4）；feature 上 D-real 3/4（feature-32076 过度判 ready，C-new/D-scripted 4/4）。
- D-real：avg tools 4.1、replan 0.2、early stop 90%、P50/P95=17620/34000ms、input 323k / output 75k tokens、guardrail downgrade 2。
- 结论：**结果 B**——D-real 与 C-new 打平但慢 ~217×，不构成默认启用 Agent 的理由；价值在 guardrail 拦截与复杂长尾。

### Risks / limitations
- cost=NOT_MEASURED（deepseek-flash 无公开定价）。
- dup/hardneg 三种策略均 0/4，gold 与 side-candidate 不匹配。
- 人工盲评未完成；质量分数 NOT_MEASURED。

### Next step
人工填写盲评表；不进入 V5。
