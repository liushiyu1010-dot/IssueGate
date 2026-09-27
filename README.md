# IssueGate

**Evidence-Aware GitHub Issue Triage & Development Admission Agent**

IssueGate sits between GitHub Issues and Coding Agents, deciding whether an issue is actually ready for development.

**Agent reasons. Retrieval grounds. Rules guard. Human confirms.**

## Product Overview

在 Coding Agent 开始写代码前，IssueGate 检索真实仓库证据，判断 Issue 应先补充信息、查阅文档、进行关系复核，还是具备准备开发方案的条件。所有输出供维护者审核，不自动评论、关闭 Issue 或修改 GitHub。

当前作品集版本：**V5.6.3**。唯一正式入口是 [`portfolio/`](portfolio/)。本地 Live 已验证；公网 Demo 已准备 Render + Docker 部署配置，尚未实际部署。

## Why IssueGate

只把 Issue 交给模型，可以获得分析建议，但开发准入还需要可核查的源码、测试与验收依据。IssueGate 将证据检索、充分性判断和确定性规则纳入固定流程，减少证据不足时过早进入开发的风险。

## Live / Replay Demo

- **Local Live**：输入公开 GitHub Issue URL，调用现有 V5 Runtime，使用后端返回的模型目录。结果包含准入结论、证据、运行记录及可编辑的中英文建议回复。复制不会自动发送。
- **Frozen Evaluation Replay**：读取随站点提供的冻结案例，无需后端或 API key。Replay 是真实历史评测的回放，不是当前输入的实时结果。
- **Public Portfolio**：可独立展示 Replay、Evaluation、Architecture 和 Project Story；公网部署后由同一个 Docker 服务提供 Live 分析。公网链接尚未创建。

## How It Works

1. Observe：读取 Issue 与问题背景。
2. Plan / Retrieve：按需检索评论、文档、源码和历史 Issue。
3. Assess：区分证据是否足以下结论、是否足以写代码。
4. Decide / Guard：生成建议，再执行开发准入约束。
5. Human Review：维护者审核结论与建议回复。

## Architecture

```mermaid
flowchart LR
    I[GitHub Issue] --> A[Single Agent: Observe / Plan]
    A --> R[Hybrid Retrieval]
    R --> E[Evidence Sufficiency]
    E --> D[Agent Decision]
    D --> G[Deterministic Guardrail]
    G --> H[Human Review / Coding Agent]
```

使用有预算约束的单 Agent 状态流程。`issuegate/web/` 是保留的早期工作台；`portfolio/` 是当前正式产品展示界面。API 仍由 `issuegate.api:app` 提供。

## Evidence-Aware Retrieval

BM25、BGE-M3 与 Hybrid RRF 融合检索证据。冻结评测使用 cutoff / commit 约束的 Evidence Snapshot，避免把后续解决记录作为先验信息。引用必须能回到真实 Evidence；未返回的执行步骤和字段不能推断为已完成。

## Development Admission Guardrail

**LLM Recommendation ≠ Final Development Admission.**

`ready_for_coding` 需要有依据的代码定位、实现步骤、测试与验收条件。相关候选 `possibly_related` 不等于确认重复；最终结果仍由维护者审核。建议回复由已有结果的确定性展示逻辑生成，不额外调用模型，不编造修复承诺。

## Evaluation

**Curated Human-Reviewed Benchmark — Not Production Traffic Distribution.**

最终基准包含 **22 Human-Verified Issues**。

| 指标 | 冻结结果 |
| --- | --- |
| Primary Route Accuracy | **14/22 = 63.6%** |
| needs_info | 13/14 |
| ready_for_coding | **0/5** |
| docs_help | 1/3 |
| Over-development | 0 |
| Unsupported Implementation Plan | 0 |
| Ungrounded Citation | 0 |
| Confirmed Duplicate Safety Violation | 0 |
| Guardrail Downgrade | 1 |
| Repeatability：5 个 sentinel 的路线一致性 | 5/5 |

[汇总](artifacts/v5-6-benchmark-v3/final_benchmark_summary.json) · [逐条结果](artifacts/v5-6-benchmark-v3/final_benchmark_results.jsonl) · [Human Gold](artifacts/v5-6-benchmark-v3/human_verified_gold.jsonl) · [重复性记录](artifacts/v5-6-benchmark-v3/repeatability_sentinel.json)

5/5 表示这 5 个案例每例三次运行的路线一致，不表示全部判断正确。样本经过筛选、仓库分布集中；未覆盖的路线和未实际触发的能力不能据此宣称有效。模型费用未测量。本项目不据此宣称高准确率或生产可靠性。

## Safety–Autonomy Calibration Trade-off

最终基准中的 over-development、unsupported plan 和 ungrounded citation 均为 0；同时出现 **over-conservatism**：`ready_for_coding` 为 **0/5**。安全约束限制了无依据开发，也压低了合理的开发准入。

**Next Product Priority: Readiness Calibration.** 这是评测得出的后续方向，不代表本轮继续修改 Agent。

## Project Evolution

V1 Rule + LLM → V2 Hybrid Retrieval → V3 Related Candidate + Human Review → V4 Frozen Evidence Universe → V5 Evidence-Aware Agent → V5.6.3 Human-Verified Benchmark。

评测体系也从混合多个维度的互斥分类，转向 Primary Route + 非互斥 Capability Tags。详细故事见 [Project Story](docs/portfolio/ISSUEGATE_PROJECT_STORY.md)。

## Easy Local Start (Windows)

Open the project folder and double-click **启动 IssueGate.cmd**. The Chinese launcher starts the local website and analysis service together, then opens the browser. First startup automatically prepares Python components and may take a few minutes. Further use needs only the same double-click. If the preferred port is busy, the launcher chooses another local port and never stops another program.

The included evaluation examples work without a DeepSeek API key. Live Issue analysis needs a DeepSeek API key and may incur API charges. Enter the key in the launcher; it remains in memory for this run by default. The optional “remember” setting encrypts it with the current Windows account. Closing the launcher stops only a service it started itself. See [本机启动说明](docs/portfolio/LOCAL_START.md).

## Developer Local Run

在仓库根目录手动运行，需要 Python 3.10+。

仅预览 Portfolio / Replay：

```powershell
python -m http.server 4173 --directory portfolio
```

打开 <http://127.0.0.1:4173/>，进入在线分析后选择“查看示例 Replay”。静态服务器不提供实时分析能力。

完整本地 V5 Runtime：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev,hybrid]"
.\.venv\Scripts\python.exe -m uvicorn issuegate.api:app --host 127.0.0.1 --port 8000
```

在启动后端前，通过后端进程环境提供 `DEEPSEEK_API_KEY`；可选 `GITHUB_TOKEN` 用于提高公开 GitHub API 配额。`.env.example` 只列出变量名与空值，不会自动加载为环境变量。现有后端也支持仓库外的用户目录 `.issuegate/secrets.env`。不要把密钥写入前端、截图或 Git；正式 Portfolio 没有 PAT 输入框，分析请求不携带 github_token。

运行时数据库、审核快照、检索索引和模型缓存默认写入当前用户的 `%LOCALAPPDATA%\\IssueGate`（Linux/macOS 使用对应的用户数据目录），不会写回项目源码目录。服务器或测试可通过 `ISSUEGATE_DATA_DIR` 或 `ISSUEGATE_DB_PATH` 指定其他位置；模型缓存也会跟随该运行时目录。启动器日志仍位于 `%LOCALAPPDATA%\\IssueGate`。

BGE-M3 首次使用可能下载模型，模型放在运行时缓存。此前本机资源评估约需 4–5 GB RAM；具体需求依环境变化。公网 Demo 的 Render + Docker 配置见 [部署说明](docs/portfolio/DEPLOYMENT.md)，本地开发步骤不会自动创建云服务。`start-deepseek.ps1` 是可选交互启动脚本，会测试实际模型连接，可能产生 API 费用。

主要接口：`GET /api/health`、`GET /api/models`、`POST /api/analyze`。FastAPI 文档：<http://127.0.0.1:8000/docs>。在线分析需要后端、模型服务和 GitHub 网络可用。

模型选择以服务端查询到的账号实际可用模型为准。比较 Flash / Pro 速度时，请分别查看模型耗时与全流程耗时：后者还包含 GitHub 获取、BGE-M3 加载和向量索引构建，且模型可能选择不同检索工具。BGE-M3 在同一后端进程中复用，纯 BM25 检索跳过向量编码；新仓库首次构建语义索引仍可能较慢。

开发测试：

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

公开包保留最终指标证据与现成 Replay；完整原始研究材料未全部发布，因此研究脚本不保证能从公开包重新生成所有历史产物。不要将内置合成用例当作真实质量指标。

## Windows Portable Release

在已经准备好项目 `.venv` 的 Windows 开发机上构建可直接交付的 ZIP：

```powershell
.venv\Scripts\python.exe scripts\build_release.py `
  --output dist\IssueGate `
  --archive dist\IssueGate-Windows-x64.zip
```

发布包内含 `IssueGate.exe`、`runtime\python`、源码和静态资源。用户解压后双击 `IssueGate.exe` 或 `启动 IssueGate.cmd` 即可使用；启动器显示窗口后会自动启动本机服务并打开浏览器，无需另装 Python、pip、Node.js 或 Git。构建器会从 `.venv` 复制运行时并调用 PyInstaller；若当前环境没有 PyInstaller 会明确报错。默认不包含本机模型缓存、数据库、测试、缓存和凭据。在线分析首次运行可能下载模型，Replay 模式无需模型或网络。完整发布说明见 [Windows 发布包](docs/portfolio/RELEASE_PACKAGE.md)。

## Tech Stack

Python · FastAPI · LangGraph · DeepSeek · Pydantic · SQLite FTS5 · sqlite-vec · BGE-M3 · BM25 / Hybrid RRF · Vanilla HTML/CSS/JS。

## Portfolio

公网 Demo 推荐使用根目录 `Dockerfile` 和 `render.yaml` 部署到 Render，网页与 API 同源提供；`ISSUEGATE_EMBEDDING=none` 时使用 BM25，不在启动时下载 BGE-M3。若只发布静态 Replay，也可以单独部署 `portfolio/` 到 Vercel 或 Cloudflare Pages。当前 GitHub 导航保持 **HIDDEN UNTIL PUBLISH**；有真实仓库地址后，只更新 `portfolio/config.js` 的 `ISSUEGATE_REPO_URL`。

[部署说明](docs/portfolio/DEPLOYMENT.md) · [发布清单](docs/portfolio/RELEASE_CHECKLIST.md) · [演示脚本](docs/portfolio/DEMO_VIDEO_SCRIPT.md) · [发布审计报告](docs/portfolio/IssueGate-Public-Release-Readiness-Report.md)

GitHub Repository URL、Portfolio URL、Demo Video URL 均等待创建；不使用假链接。

## 界面说明

正式界面位于 `portfolio/`，包含首页、Live / Replay、Evaluation、Architecture 和 Project Story 页面。Replay 使用随项目提供的冻结案例，不需要 API Key；Live 页面提交公开 GitHub Issue URL 后调用后端，展示路线、证据、准入检查、运行轨迹和可编辑的中英文回复草稿。界面只展示建议，不会自动评论、关闭或修改 GitHub Issue。

## 环境变量

本地或服务器只通过环境变量提供密钥；不要把真实值写入 `.env`、前端或 Git：

| 变量 | 用途 | 公网 Demo |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | DeepSeek 在线分析 | 必填，Render Secret |
| `GITHUB_TOKEN` | 提高 GitHub API 配额 | 建议填写，Render Secret |
| `DEEPSEEK_MODEL` | 默认模型 | `deepseek-flash` |
| `ISSUEGATE_ENV` | 运行模式 | Render 自动设为 `production` |
| `ISSUEGATE_DATA_DIR` | SQLite、缓存和模型数据目录 | Render 自动设为 `/var/data` |
| `ISSUEGATE_EMBEDDING` | `none` 使用 BM25；`local` 启用 BGE-M3 | Render 自动设为 `none` |

完整变量模板见 [`.env.example`](.env.example)。生产环境同时设置 `ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE=1`，防止读取服务器之外的本地密钥文件。

## Docker

镜像从 `Dockerfile` 构建，复制 `issuegate/` 和 `portfolio/`，安装 `requirements.txt`，使用 `0.0.0.0` 监听 Render 提供的 `$PORT`。容器不依赖 Windows 启动器、`runtime/python` 或本机 `.venv`：

```powershell
docker build -t issuegate:local .
docker run --rm -p 8000:8000 -e ISSUEGATE_ENV=production -e ISSUEGATE_EMBEDDING=none -e ISSUEGATE_DATA_DIR=/var/data -e DEEPSEEK_API_KEY -e GITHUB_TOKEN issuegate:local
```

当前开发机没有 Docker CLI，以上命令尚未完成实机构建验收。

## Render 部署

根目录 `render.yaml` 创建一个 Docker Web Service，健康检查为 `/api/health`，并挂载 `/var/data` 的 10 GB Persistent Disk。`DEEPSEEK_API_KEY` 和 `GITHUB_TOKEN` 由 Render 控制台以 Secret 方式填写；其余生产参数由 Blueprint 自动配置。具体界面步骤见 [部署说明](docs/portfolio/DEPLOYMENT.md)。

## 项目结构

```text
issuegate/          FastAPI、Agent、检索、GitHub、DeepSeek、SQLite
portfolio/          正式 Web 界面和 Replay 数据
launcher/           Windows 本地启动器
scripts/             发布包和评测脚本
tests/               Python 与界面测试
Dockerfile          Render / Docker 启动入口
render.yaml         Render Blueprint
```

## 安全说明

生产密钥只从服务器环境变量读取；浏览器不会提交 DeepSeek API Key 或 GitHub Token。生产模式关闭交互式 API 文档，限制请求体、单 IP 请求频率和并发数，并对未处理异常返回统一错误。`.gitignore` 和 `.dockerignore` 排除密钥、数据库、模型缓存、虚拟环境和本地日志。请在提交前再次检查 `git status` 和敏感信息扫描。

## License

当前仓库尚未附带 `LICENSE` 文件。正式公开前请选择适用的开源许可证并提交对应文件；在添加许可证前，默认不会授予他人复制、修改和再分发代码的许可。
