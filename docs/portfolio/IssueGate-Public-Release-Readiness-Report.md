# IssueGate Public Release Readiness Report

日期：2026-09-18。结论：当前工作区已完成公开发布准备，等待用户创建真实仓库并授权后续发布。未 commit、push、添加 remote 或部署；未删除数据。

## 1. 当前 Git 状态

仓库尚无首个 commit（HEAD 不存在）。已有 47 个文件在 index 中：20 个为 staged added，27 个为 staged added 且工作区继续修改；另有大量未跟踪文件，按目录折叠的状态输出为 56 项。index 是早期快照，不等于本轮准备好的版本。本轮没有操作 index。

之后获得授权时，应检查 staged 与 working tree 差异，再暂存准备发布的当前版本；不能直接提交旧 index。没有执行 reset、clean、checkout 恢复或删除。

## 2. Remote

`git remote -v` 为空。没有虚构仓库地址，没有自动添加 remote。GitHub Repository URL 等待用户提供。

## 3. Secret Scan

对可读项目文本、现有暂存内容进行已知本地凭证值比对，以及 PAT、API key、Bearer 等字面值模式扫描。首次扫描 410 个文件/暂存对象，未发现真实密钥；随后对 Git 公开候选文件再次扫描，未发现真实凭证或项目所有者的私有工作站路径。

`DEEPSEEK_API_KEY`、`GITHUB_TOKEN`、Authorization、token 等名称会出现在环境模板、读取逻辑、测试和说明里；变量名不是泄漏。`.env.example` 的密钥值为空。真实凭证仅在进程内比较，未打印、复制或写入报告。

审计边界：虚拟环境的第三方文件和二进制缓存不纳入全文密钥保证；部分历史测试临时目录存在读取权限限制。它们全部属于 LOCAL_ONLY，且不在 Git index 内。未绕过权限，也未将未读目录声称为已扫描。仓库没有历史 commit，因此没有可供扫描的提交历史。

## 4. Large File Scan

按 10/50/100 MiB 阈值统计仓库可读文件：大于 10 MiB 有 5 个，大于 50 MiB 有 1 个，大于 100 MiB 有 1 个，均位于已忽略的 `.venv/`。最大为 torch 的 `torch_cpu.dll`，约 306 MB；虚拟环境合计约 1.08 GB。

本地 `issuegate.db` 约 5.93 MB，已忽略。artifacts 合计约 26.9 MB，未发现单个超过 10 MiB 的可读 artifact。

仓库外 HuggingFace cache 约 4.56 GB，含两个约 2.27 GB 的 BGE-M3 权重文件。它们不属于仓库发布范围。没有下载、搬运、删除模型或启用 Git LFS。

公开候选总量约 2.1 MB，无文件超过 10 MiB。无读取权限的临时目录不计入完整磁盘容量结论。

## 5. Gitignore

补齐 `.test-*/`、本地工具/IDE目录、缓存、模型权重、SQLite sidecar、日志和系统临时文件。保留 `.env.example`，忽略真实环境文件。通过 `git check-ignore` 验证核心 `portfolio/`、`docs/`、`issuegate/`、`tests/`、`scripts/` 没有被整体忽略。

精确排除 `issuegate/resources/eval_real_world.jsonl`：其中保留上游公开 Issue 的原始堆栈及用户目录。为避免首发携带个人路径，原件仅留本地，未改写研究数据。它原本未被暂存。测试中的 `C:/secret.py` 是路径校验用例，不是实际私有文件。

## 6. Artifacts 公开策略

### PUBLIC_ARTIFACTS

以下四个文件通过精确 allowlist 纳入公开候选，总计 25,621 字节，内容未修改：

| 文件（位于 artifacts/v5-6-benchmark-v3/） | 用途 | 字节 |
| --- | --- | ---: |
| final_benchmark_summary.json | 最终汇总和安全统计 | 366 |
| final_benchmark_results.jsonl | 22 条结果、路线、降级和引用信息 | 9,368 |
| human_verified_gold.jsonl | Human Gold 与预期路线 | 12,861 |
| repeatability_sentinel.json | 5 个案例的多次运行一致性 | 3,026 |

`portfolio/demo_cases.json` 继续随正式站点公开，内容未修改。

### LOCAL_ONLY_ARTIFACTS

- v3 完整 evidence-snapshot：包含从公开 Issue 取得的原始堆栈、用户路径，不直接首发。
- v3 其余 inventory、manifest 和报告：保留为研究档案；首发先用上面的最小指标证据集。冻结原报告未改写，其仓库分布小计与 22-case 总数存在不一致，所以 README 不复用该明细。
- 旧版 benchmark、中间筛选、临时数据库、完整在线响应、截图、修改前备份、QA 调试记录及本轮机器审计清单：本地保留。
- 本地凭证、模型/torch 缓存、IDE 和个人工具配置：不发布。

未删除或重新生成 Benchmark。最小公开证据集足以核对主要展示数字，但不是完整复现实验包；依赖本地原始数据的研究脚本不保证能在公开 clone 中重建历史结果。Confirmed Duplicate Safety Violation = 0 保留自最终冻结报告；四文件子集未提供独立逐项原始关系审计日志，不夸大其复现能力。

## 7. README

READY。已整理为 Product Overview、Why、Live / Replay、How It Works、Architecture、Retrieval、Guardrail、Evaluation、Safety–Autonomy、Evolution、Local Run、Tech Stack、Portfolio。

移除本机绝对路径和过时的“公开页面没有 Live UI”“页面输入 PAT”等说明。保留真实指标：22；14/22 = 63.6%；13/14、0/5、1/3；安全统计 0/0/0/0；降级 1；重复性 5/5。明确 Curated Human-Reviewed Benchmark / Not Production Traffic Distribution，不宣称高准确率或生产可靠性。

## 8. Portfolio

READY TO DEPLOY。保留上一轮 Release Candidate QA；`portfolio/` 所有文件逐字节不变。Vercel / Cloudflare Pages 静态配置与发布后验证步骤已写入 DEPLOYMENT.md。

此状态表示静态发布准备就绪，不代表站点已上线，也不保证公网 Live 可用。当前 API 默认地址是 loopback，仅服务本地研究。正式公网检查必须在用户授权部署后执行。

## 9. Replay

READY。沿用上一轮 5 个案例的真实浏览器验收，数据保持不变。无需后端即可展示冻结记录。演示脚本清楚说明它不是实时模型输出。

## 10. Local Live

READY。引用上一轮真实验证：HTTP 200，deepseek-flash，46.164 秒，needs_info，11 条证据，双语/复制/tabs 通过。本轮没有为了文档再次触发付费模型请求；这不是对未来外部 API 可用性的保证。

## 11. Public Live

DEFERRED。公开说明为“Live Analysis 暂仅本地研究环境开放”。完整 BGE-M3 / torch / Hybrid RAG 之前评估约需 4–5 GB RAM，不自动购买或部署任何后端。已有 render.yaml 不构成本轮执行付费部署的授权。

## 12. GitHub Link

HIDDEN UNTIL PUBLISH。`portfolio/config.js` 保持原样，仓库 URL 为空。真实仓库创建后只需更新 ISSUEGATE_REPO_URL；没有插入假地址或空跳转。

## 13. Demo Script

READY FOR RECORDING。对现有脚本做最终校对：调整旧三栏方位描述、改为 0–15 / 15–55 / 55–80 / 80–105 / 105–120 秒结构，补充建议回复操作，保留产品故事与 Safety–Autonomy 洞察。优先演示 Replay，避免等待真实请求影响时长；没有录制或上传视频。

## 14. Release Checklist

READY。RELEASE_CHECKLIST.md 已记录全部要求。GitHub Link、Public URL、Demo Video、Resume Link 保持未完成状态；没有将“准备好”标成“已发布”。简历内容与 RESUME_BULLETS.md 未修改，仅在清单预留三个真实链接位置。

## 15. 用户下一步

现在请创建 GitHub 仓库，并把仓库 URL 发给我。

收到 URL 后仍需按你的下一步授权处理暂存、commit、push 与前端部署。之后录制并上传 Demo，补齐 GitHub Repository URL、Portfolio URL、Demo Video URL。公网后端继续延后。

## 本轮修改与验证

修改：`.gitignore`、`README.md`、`docs/portfolio/DEPLOYMENT.md`、`docs/portfolio/DEMO_VIDEO_SCRIPT.md`。新增：发布清单、本报告与发布准备计划。本轮审计 JSON 和候选清单位于已忽略的 `artifacts/public-release/`。

只做文档、忽略策略与静态数据核验；Agent、RAG、Prompt、Guardrail、Retrieval、Embedding、Threshold、Benchmark、Human Gold、Final Metrics 和 Portfolio Product UX 均未修改。源码与前端的 SHA-256 核对通过；冻结指标直接从已有 JSON 核算，没有执行 benchmark。README 相对文档链接检查通过。

```text
CODEBASE RELEASE = READY
PUBLIC PORTFOLIO = READY TO DEPLOY
GITHUB REPOSITORY = WAITING FOR USER
LOCAL LIVE ANALYSIS = READY
PUBLIC LIVE ANALYSIS = DEFERRED
```

以上 READY 指准备好的工作区，不是尚未刷新暂存内容的 index。等待下一步授权，停止操作。
