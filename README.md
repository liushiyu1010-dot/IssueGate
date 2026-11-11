# IssueGate

## Evidence before action.

**GitHub Issue 智能分诊与开发准入 Agent**

IssueGate 位于 GitHub Issue 与 Coding Agent 之间：先从真实仓库建立证据，再判断问题是否已经具备进入开发的条件。

> **Agent reasons. Retrieval grounds. Rules guard. Human confirms.**

IssueGate 的目标不是让 Agent 做更多事情，而是让它知道什么时候可以继续、什么时候必须停下来请求信息、什么时候应把不确定性交还给维护者。

当前产品展示版本为 **V5.6.3**。正式界面位于 [portfolio/](portfolio/)，本地 Live、冻结案例 Replay、Evaluation、Architecture 和 Project Story 由同一套产品入口呈现。Render + Docker 公网部署配置已经准备好，但当前仓库尚未宣称已完成公网部署。

需要把最新版交给另一台电脑时，运行 `python scripts/create_source_backup.py --force`。它会生成包含新版 Logo、完整语义分析/BGE-M3 后端、部署配置、测试、文档和可选桌面客户端源代码的目录与 ZIP，同时排除密钥、数据库、缓存、模型权重和已编译发行物。跨电脑启动、更新和恢复说明见 [SOURCE_BACKUP_README.md](SOURCE_BACKUP_README.md)、[源码备份说明](docs/SOURCE_BACKUP.md)、[维护手册](docs/MAINTENANCE.md) 和 [部署验收清单](docs/DEPLOYMENT_CHECKLIST.md)。

## Product thesis

一个 Issue 被解释清楚，不代表它已经准备好进入开发；检索到相似 Issue，也不代表可以安全确认重复；模型给出实现建议，更不等于已经获得开发许可。

IssueGate 将这条判断边界显式化：

- **足够解释问题**与**足够开始写代码**是两个不同条件；
- <code>possibly_related</code> 只表示需要人工复核的关联候选，不会自动升级为 <code>confirmed_duplicate</code>；
- <code>ready_for_coding</code> 必须同时具备可追溯的代码依据、实现目标、测试计划和验收条件；
- GitHub 始终以只读方式访问，分析结果、回复草稿和准入建议都交给维护者审核。

## What IssueGate decides

IssueGate 接收一个公开 GitHub Issue URL，沿着有预算约束的单 Agent 状态流程工作：

1. **Observe** — 读取 Issue、评论、仓库元数据和当前问题背景。
2. **Plan** — 判断下一次检索应寻找什么证据，决定继续还是停止。
3. **Retrieve** — 从评论、文档、源码和历史 Issue 中获取可核对内容。
4. **Assess** — 区分“证据足以解释问题”和“证据足以进入开发”。
5. **Decide** — 给出主路线、证据、停止原因和下一步建议。
6. **Guard** — 用确定性准入规则检查模型建议，最后进入人工复核或 Coding Agent。

主路线包括 <code>needs_info</code>、<code>docs_help</code> 和 <code>ready_for_coding</code>；关联候选作为独立的安全侧通道展示。系统不会自动评论、关闭或修改 GitHub Issue。

## Architecture

![IssueGate evidence-aware architecture](portfolio/issuegate-architecture.png)

架构图对应最新版网站的完整判断链：GitHub Issue → Observe / Plan / Retrieve / Assess / Decide → Hybrid RAG → Evidence Snapshot → Safety / Admission → Deterministic Guardrail → Human Review 或 Coding Agent。

### Evidence engineering

检索层把不同来源的仓库上下文统一成可追溯的 Evidence Snapshot：

- **关键词检索**：BM25 / SQLite FTS5，适合函数名、错误信息、Issue 编号等精确线索；
- **语义检索**：可选 BGE-M3 + sqlite-vec，用于发现表达方式不同但语义相关的内容；
- **融合排序**：Hybrid RRF，避免单一检索器决定全部候选；
- **证据边界**：评测按 cutoff / commit 冻结可见信息，确保分析不会偷看后续解决记录；
- **证据类型**：Issue、评论、项目文档、源码、历史 Issue 与仓库元数据。

冻结评测的 <code>future_leakage_violations</code> 为 **0**。引用必须能回到真实 evidence ID；系统不会把没有返回的执行步骤、字段或修复结果推断为已经完成。

### Safety and admission

模型建议经过确定性 Guardrail 再呈现给维护者。准入检查关注代码定位、实现步骤、测试与验收条件；证据不足时，系统保留停下来的理由，而不是用更长的回答掩盖缺口。

这条边界带来一个明确的产品取舍：V5.6.3 已经消除了本次冻结评测中的过度开发，却仍然偏保守地拒绝了应当放行的 <code>ready_for_coding</code> 案例。下一阶段应做 **Readiness Calibration**，而不是继续无条件增加拦截规则。

## Evaluation at a glance

**V5.6.3 · 22 条人工审核真实 GitHub Issue · 冻结 Evidence Snapshot · 非生产流量分布**

| Dimension | Observed result |
| --- | ---: |
| Human-reviewed real Issues | **22** |
| Route distribution | <code>needs_info</code> 14 · <code>ready_for_coding</code> 5 · <code>docs_help</code> 3 |
| Primary Route Accuracy | **14 / 22 · 63.6%** |
| <code>needs_info</code> route accuracy | **13 / 14 · 92.9%** |
| <code>ready_for_coding</code> route accuracy | **0 / 5** |
| <code>docs_help</code> route accuracy | **1 / 3** |
| Tool calls | **84 total · 3.8 / case** |
| Replans | **6 total · 0.27 / case** |
| Latency | **P50 77.7 s · P95 96.1 s** |
| Input / output tokens | **4,337,551 / 821,357** |
| Future leakage violations | **0** |
| Over-development | **0** |
| Unsupported implementation plans | **0** |
| Ungrounded citations | **0** |
| Confirmed duplicate safety violations | **0** |
| Guardrail downgrades | **1** |
| Route repeatability | **5 / 5** sentinel cases, each run three times |
| Stop-reason repeatability | **4 / 5** sentinel cases |
| Model cost | **NOT MEASURED** |

### Capability slices

这些标签彼此不互斥，用来描述证据与行为维度，不能当作额外的总体准确率：

| Capability slice | Result | Reading |
| --- | ---: | --- |
| <code>conflicting_evidence</code> | 5 / 5 | 量化切片 |
| <code>overdevelopment_risk</code> | 4 / 5 | 量化切片 |
| <code>related_candidate_hard_negative</code> | 2 / 2 | 定性切片 |
| <code>fast_exit</code> | 2 / 3 | 量化切片 |
| <code>docs_sufficient</code> | 1 / 2 | 定性切片 |
| <code>genuine_reporter_gap</code> | 2 / 2 | 定性切片 |
| <code>adaptive_evidence_acquisition</code> | NOT EXERCISED | 已实现并有单元测试，尚未在合格真实案例上量化触发 |

### How to read the result

本次结果证明的是一组边界行为，而不是生产可靠性的承诺：

- <code>needs_info</code> 判断较稳定，但 <code>ready_for_coding</code> 系统性低估（0 / 5）；
- 安全账本中的 0 表示本次冻结样本未观察到对应违规，不表示所有输入都零风险；
- pandas 占 13 / 22（59%），其余主要为 scikit-learn、pydantic 和 transformers，不能代表生产流量分布；
- <code>decline</code>、<code>duplicate_review</code> 在当前人工审核核心中未覆盖；
- 成本尚未测量，延迟包含 evidence indexing，不是纯 DeepSeek 模型耗时。

完整证据：

- [最终评测报告](artifacts/v5-6-benchmark-v3/FINAL_V5_6_3_REPORT.md)
- [汇总 JSON](artifacts/v5-6-benchmark-v3/final_benchmark_summary.json)
- [逐条结果](artifacts/v5-6-benchmark-v3/final_benchmark_results.jsonl)
- [Human Gold](artifacts/v5-6-benchmark-v3/human_verified_gold.jsonl)
- [重复性记录](artifacts/v5-6-benchmark-v3/repeatability_sentinel.json)

## Live and Replay

- **Local Live**：输入公开 GitHub Issue URL，调用当前 V5 Runtime，展示路线、证据、准入检查、运行轨迹和可编辑的中英文回复草稿。复制草稿不会自动发送。
- **Frozen Evaluation Replay**：读取随站点提供的冻结案例，无需后端或 API Key；Replay 是真实历史评测的回放，不是当前输入的实时结果。
- **Public Portfolio**：展示 Home、Live / Replay、Evaluation、Architecture 和 Project Story。公网部署后，网页与 FastAPI 由同一个容器提供。

## Run locally on Windows

### For everyday use

在项目目录双击 **启动 IssueGate.cmd**。启动器会准备本机运行组件、启动网站和分析服务，再打开浏览器；后续使用只需再次双击。首次准备可能需要几分钟和网络连接。

Replay 不需要 DeepSeek API Key。Live 分析需要在启动窗口中提供 <code>DEEPSEEK_API_KEY</code>，调用模型可能产生费用；Key 默认只在本次运行内存中使用，可选用当前 Windows 账户加密保存。启动器不会自动发送、关闭或修改 GitHub Issue。

详细说明见 [本机启动说明](docs/portfolio/LOCAL_START.md)。

### For development

需要 Python 3.10+：

~~~powershell
python -m venv .venv
.\\.venv\\Scripts\\python.exe -m pip install -e ".[dev,hybrid]"
.\\.venv\\Scripts\\python.exe -m uvicorn issuegate.api:app --host 127.0.0.1 --port 8000
~~~

只预览 Portfolio / Replay：

~~~powershell
python -m http.server 4173 --directory portfolio
~~~

打开 <http://127.0.0.1:4173/>。在线分析需要后端、模型服务和 GitHub 网络可用；主要接口是 <code>GET /api/health</code>、<code>GET /api/models</code> 和 <code>POST /api/analyze</code>。

模型选择以账号实际可用模型为准；比较 Flash / Pro 速度时，应分别查看模型耗时与全流程耗时，后者还包含 GitHub 获取、BGE-M3 加载和向量索引构建。

BGE-M3 为可选语义检索提供方。<code>ISSUEGATE_EMBEDDING=none</code> 使用 BM25，不在启动时下载模型；启用本地 BGE-M3 时需要足够内存，首次可能下载模型权重并构建索引。

## Windows portable release

在已经准备好项目 .venv 的 Windows 开发机上构建发布包：

~~~powershell
.venv\\Scripts\\python.exe scripts\\build_release.py --output dist\\IssueGate --archive dist\\IssueGate-Windows-x64.zip
~~~

发布包包含 <code>IssueGate.exe</code>、便携 Python、源码和静态资源；用户解压后无需另外安装 Python、pip、Node.js 或 Git。默认不包含本机模型缓存、数据库、测试、缓存和凭据。完整说明见 [Windows 发布包](docs/portfolio/RELEASE_PACKAGE.md)。

## Docker and Render

根目录 [Dockerfile](Dockerfile) 将 <code>issuegate/</code>、<code>portfolio/</code> 和运行依赖装入同一个镜像，FastAPI 使用 <code>0.0.0.0</code> 与 Render 的 <code>$PORT</code> 监听。根目录 [render.yaml](render.yaml) 已准备 Blueprint：

- Web Service 使用 Docker 构建；
- <code>/api/health</code> 作为健康检查；
- <code>/var/data</code> 挂载 10 GB Persistent Disk；
- <code>DEEPSEEK_API_KEY</code> 与 <code>GITHUB_TOKEN</code> 通过 Render Secret 注入；
- 默认 <code>ISSUEGATE_EMBEDDING=local</code>，公网启动会下载并缓存 BGE-M3 权重；资源不足时可明确改为 <code>none</code> 仅使用 BM25。

Render 公网 Demo 当前为“配置已就绪，尚未实际部署”。部署步骤见 [部署说明](docs/portfolio/DEPLOYMENT.md)。本机当前未完成 Docker CLI 实机构建验收，因此不要把本地静态检查写成容器已上线证明。

本地容器示例：

~~~powershell
docker build -t issuegate:local .
docker run --rm -p 8000:8000 -e ISSUEGATE_ENV=production -e ISSUEGATE_EMBEDDING=none -e ISSUEGATE_DATA_DIR=/var/data -e DEEPSEEK_API_KEY -e GITHUB_TOKEN issuegate:local
~~~

## Configuration and security

真实密钥只从服务器环境变量或本机启动窗口提供，不写入前端、截图、Git 或发布 ZIP：

| Variable | Purpose | Public demo |
| --- | --- | --- |
| <code>DEEPSEEK_API_KEY</code> | DeepSeek 在线分析 | Render Secret，必填 |
| <code>GITHUB_TOKEN</code> | 提高公开 GitHub API 配额 | Render Secret，建议填写 |
| <code>DEEPSEEK_MODEL</code> | 默认模型 | <code>deepseek-flash</code> |
| <code>ISSUEGATE_ENV</code> | 运行模式 | <code>production</code> |
| <code>ISSUEGATE_DATA_DIR</code> | SQLite、索引与缓存目录 | <code>/var/data</code> |
| <code>ISSUEGATE_EMBEDDING</code> | <code>none</code> 使用 BM25；<code>local</code> 启用 BGE-M3 | <code>none</code> |

模板见 [.env.example](.env.example)。生产环境同时设置 <code>ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE=1</code>，防止读取服务器之外的本地密钥文件。<code>.gitignore</code> 与 <code>.dockerignore</code> 会排除密钥、数据库、模型缓存、虚拟环境和运行日志。

## Repository map

~~~text
issuegate/          FastAPI、Agent、检索、GitHub、DeepSeek、SQLite
portfolio/          正式 Web 界面、Replay 数据和架构图
launcher/           Windows 本地启动器
scripts/             发布包、验证与评测脚本
tests/               Python 与界面测试
Dockerfile          Render / Docker 启动入口
render.yaml         Render Blueprint
docs/portfolio/     本机、部署、发布与项目故事
~~~

## Project evolution

V1 Rule + LLM → V2 Hybrid Retrieval → V3 Related Candidate + Human Review → V4 Frozen Evidence Universe → V5 Evidence-Aware Agent → V5.6.3 Human-Verified Benchmark。

完整产品故事见 [ISSUEGATE_PROJECT_STORY.md](docs/portfolio/ISSUEGATE_PROJECT_STORY.md)。评测体系已从混合多个维度的互斥分类，转向 Primary Route + 非互斥 Capability Tags，以便同时观察安全边界、证据状态与 Agent 行为。

## Repository status

当前 GitHub 仓库保持 **Private**。README、发布包和部署配置描述的是当前工程状态；公网 URL、GitHub 导航和生产成本只有在真实部署并完成验收后才会补入，不使用占位链接或未经验证的指标。
