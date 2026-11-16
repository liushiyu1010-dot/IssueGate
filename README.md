# IssueGate

> **Evidence before action.** 在 Coding Agent 开始写代码之前，先核验 Issue、讨论和代码依据，再决定下一步。

IssueGate 是一套面向 GitHub Issue 的智能分诊与开发准入分析系统。它把分散在 Issue、评论、源码和项目文档中的信息整理成可追溯证据，检查问题是否具备进入开发所需的依据，并给出供维护者复核的下一步建议。

**先看证据，再开始开发。** IssueGate 只读访问 GitHub；分析结论和回复草稿由人审核，不会自动评论、关闭或修改 Issue。

<p>
  <a href="https://issuegate.eu.cc/">在线体验</a> ·
  <a href="https://github.com/liushiyu1010-dot/IssueGate/releases/tag/v1.2.6">Windows 桌面客户端 V1.2.6</a> ·
  <a href="deployment/DEPLOY_FROM_SNAPSHOT.md">服务器部署指南</a> ·
  <a href="software-client-v1.2.6/软件客户端/README.md">客户端开发指南</a>
</p>

![IssueGate 系统框架：从 GitHub Issue 输入、证据检索与准入检查，到人工复核或进入 Coding Agent](portfolio/assets/system-framework-reference.png)

## 产品导览

IssueGate 提供网页端和 Windows 桌面端。网页适合直接开始在线分析和查看产品流程；桌面端提供工作台、记录、收藏、回放、设置和帮助等日常工作入口。两个入口的在线分析共用服务器任务 API 与分析服务。

<table>
  <tr>
    <td width="50%" align="center">
      <img src="portfolio/assets/download-v2/client-01-workbench.png" alt="IssueGate 桌面端工作台界面" width="100%" />
      <strong>工作台</strong><br />
      <sub>提交 GitHub Issue，查看分析入口、证据概览和建议。</sub>
    </td>
    <td width="50%" align="center">
      <img src="portfolio/assets/download-v2/client-02-records.png" alt="IssueGate 桌面端分析记录界面" width="100%" />
      <strong>分析记录</strong><br />
      <sub>查找历史结果，回看判断摘要与关联材料。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="portfolio/assets/download-v2/client-03-evidence.png" alt="IssueGate 桌面端证据与备注界面" width="100%" />
      <strong>证据与备注</strong><br />
      <sub>按来源检查 Issue、评论、代码和文档线索，并记录本地复核备注。</sub>
    </td>
    <td width="50%" align="center">
      <img src="portfolio/assets/download-v2/client-04-replay.png" alt="IssueGate 桌面端分析回放界面" width="100%" />
      <strong>分析回放</strong><br />
      <sub>分开展示结论、证据依据与后续处理建议。</sub>
    </td>
  </tr>
</table>

<sub>以上客户端图片为随项目提供的界面演示图。图中的 Issue、数字和分析状态属于示例内容，不代表实时分析结果或服务器实时状态。</sub>

## IssueGate 解决什么问题

Issue 往往不缺文字，缺的是能支撑行动的证据：问题能否复现、影响范围在哪里、相关代码位于何处、已有讨论解决了什么、预期行为和验收条件是否清楚。没有这些上下文，Coding Agent 可能很快开始实现，却沿着错误假设推进。

IssueGate 在开发开始前建立一份证据快照，并通过准入检查指出当前缺少什么。维护者可以据此补充问题、继续调查，或把有充分依据的任务交给开发人员和 Coding Agent。

## 分析流程

```text
GitHub Issue
    │
    ▼
读取 Issue、评论、源码与项目文档
    │
    ▼
BM25 + BGE-M3 + Hybrid RRF 检索相关线索
    │
    ▼
生成可追溯的 Evidence Snapshot
    │
    ▼
检查实现目标、代码依据、测试计划与验收条件
    │
    ▼
给出判断和后续建议，由维护者复核
```

分析结果会区分不同的下一步方向：

| 建议 | 含义 |
| --- | --- |
| `needs_info` | 关键信息或验证条件仍不足，需要先补充或确认。 |
| `docs_help` | 更适合先查阅或补充项目文档、使用说明。 |
| `ready_for_coding` | 现有证据足以支持进入开发评估，仍由维护者决定是否开始。 |

关联 Issue 或相似线索只作为调查入口，不会被自动认定为重复问题。模型建议也不会替代最终人工判断。

## 主要能力

- **证据驱动的 Issue 分诊**：聚合问题描述、评论、相关源码和项目文档，给出来源清晰的上下文。
- **混合检索**：结合 BM25 关键词检索、BGE-M3 语义向量与 Hybrid RRF 排序，帮助发现不同表达方式下的相关线索。
- **开发准入检查**：检查代码依据、实现目标、复现步骤、测试计划和验收标准是否足够明确。
- **可复核的分析结果**：展示判断、理由、证据和后续建议；回复内容仅作为草稿供编辑、复制和人工审核。
- **网页与桌面端**：网页可以在线分析；Windows 客户端提供工作台和本地分析记录等工作入口，并将在线分析请求交给同一服务端处理。
- **本地记录与复核**：桌面端支持查看分析记录、收藏、备注、示例回放和个人设置。具体保存范围以客户端说明为准。

## 网页、客户端与分析服务

```text
网页 ───────────────┐
                    ├── /api/analysis-tasks ── FastAPI 分析服务
Windows 桌面客户端 ─┘                           ├── GitHub 上下文读取
                                                ├── BM25 / BGE-M3 检索
                                                └── 模型分析与准入判断
```

网页和桌面客户端使用同一套线上分析任务接口创建、查询和取消任务。客户端本身不携带 DeepSeek 密钥，也不包含 BGE-M3 权重；在线分析所需的密钥和语义模型由服务端管理。桌面端的用户偏好、快照、收藏与备注按客户端配置保存在本机用户数据目录。

## 技术组成

| 层 | 主要技术与职责 |
| --- | --- |
| 网页 | 原生 HTML、CSS、JavaScript；包含产品介绍、在线分析、案例回放、系统架构和下载入口。 |
| API 服务 | Python 3.12、FastAPI、Pydantic；提供模型与服务状态、分析任务及结果接口。 |
| 分析编排 | LangGraph Agent、GitHub 上下文读取、BM25 与语义检索、确定性准入检查。 |
| 数据与检索 | SQLite、`sqlite-vec`、BGE-M3 向量嵌入及持久化数据目录。 |
| Windows 客户端 | PyWebView 桌面壳、本地 FastAPI 代理与 HTML/CSS/JavaScript 界面，使用 PyInstaller 构建。 |
| 部署 | Docker、Caddy 反向代理、环境变量密钥和持久化数据卷。 |

## 在线版本与源码对应关系

截至 **2026-11-16** 的只读核验，GitHub `main` 中的网页、后端运行文件和 V1.2.6 客户端，与当前线上部署版本相符；服务器容器内的 157 项运行文件在该次核验中通过 SHA-256 校验。线上容器镜像为 `issuegate:live-recovery-v1.2.6-20261110`，Python 版本为 3.12.16。本 README 是仓库文档；本次更新 README 不涉及网页界面、分析逻辑、客户端或服务器部署。

| 项目 | 当前记录 |
| --- | --- |
| GitHub 默认分支 | `main` · 当前生产源码与核验资料所在分支 |
| 线上容器 | `issuegate-light-site-20261110` · 运行镜像 `issuegate:live-recovery-v1.2.6-20261110` |
| 线上镜像摘要 | `sha256:afc2aa215608f51f121e226fd412caa387573a5d215df03713b5e5821e33af8c` |
| Windows 客户端 | V1.2.6 单文件 EXE · 101,551,257 字节 |
| 客户端 SHA-256 | `79007b2ce954541ade66c9eb3138f092f02553db74df3f8c636bbc608ce342cc` |

详细材料见[服务器复核记录](SOURCE_VERIFICATION.txt)、[服务器运行文件清单](SERVER_RUNTIME_PACKAGE_FILES.sha256)、[源码清单](SOURCE_PACKAGE_FILES.sha256)和[生产依赖锁](runtime-dependencies-lock.txt)。

## 在本机运行与开发

### 后端与网页

完整部署步骤见[从源码快照部署](deployment/DEPLOY_FROM_SNAPSHOT.md)。部署服务器需要 Linux x86_64、Docker、持久化数据卷和自己的 DeepSeek API Key；`GITHUB_TOKEN` 可选，用于提高 GitHub API 额度。

本机开发可从仓库根目录创建 Python 3.12 环境并安装项目与开发依赖：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev,hybrid]"
$env:DEEPSEEK_API_KEY = "替换为你自己的密钥"
$env:ISSUEGATE_EMBEDDING = "local"
.\.venv\Scripts\python.exe -m uvicorn issuegate.api:app --reload --port 8000
```

随后访问 `http://127.0.0.1:8000/`。API 服务会同时提供网页静态文件。启用本地 BGE-M3 语义检索时，首次启动需要下载约 2.2 GB 模型；只想查看页面或运行不依赖外部服务的开发流程时，可将 `ISSUEGATE_EMBEDDING` 设为 `none`。在线分析还需要有效的 DeepSeek 密钥和 GitHub 网络访问。

最小构建步骤：

```sh
docker build -t issuegate:local .
docker volume create issuegate-data
cp deployment/production.env.example .env
# 编辑 .env，填写自己的 DEEPSEEK_API_KEY；不要提交真实密钥。
docker run -d \
  --name issuegate \
  --restart unless-stopped \
  --env-file .env \
  -e PORT=8000 \
  -v issuegate-data:/var/data \
  -p 127.0.0.1:8000:8000 \
  issuegate:local
```

随后按部署指南启动容器并接入反向代理。网页源码位于 `portfolio/`，API 服务位于 `issuegate/`。生产环境的完整变量示例在 [`deployment/production.env.example`](deployment/production.env.example)。

### Windows 桌面客户端

客户端开发环境为 Windows 10/11 x64、Python 3.12 和 Node.js 18 或更新版本；运行原生窗口需要 Microsoft Edge WebView2 Runtime。客户端依赖安装、运行、测试和单文件 EXE 构建步骤见[客户端开发指南](software-client-v1.2.6/软件客户端/README.md)。普通用户可直接下载 [V1.2.6 Windows EXE](https://github.com/liushiyu1010-dot/IssueGate/releases/tag/v1.2.6)。客户端没有自动更新功能；当前 EXE 未签名，Windows 可能显示安全提示。

客户端依赖和服务端依赖分别维护；项目包含客户端 `requirements-lock.txt`、根目录 `requirements-lock.txt` 和当前生产运行时 [`runtime-dependencies-lock.txt`](runtime-dependencies-lock.txt)。

## 部署前需要准备

- **模型凭据**：服务端需要自行配置 `DEEPSEEK_API_KEY`。不要把真实凭据提交到 GitHub。
- **GitHub API**：`GITHUB_TOKEN` 为可选配置；Issue 源码和仓库内容的访问受 GitHub 权限与 API 限额约束。
- **语义模型**：BGE-M3 权重不在源码仓库或客户端 EXE 中。服务端首次使用本地语义检索时需下载约 2.2 GB 权重，并保存到持久化目录。
- **持久化数据**：`/var/data` 用于服务器模型、索引和应用数据；桌面端数据位于当前 Windows 用户的本地数据目录。部署者需自行备份服务器数据。
- **网络与费用**：在线分析需要访问 IssueGate 服务、GitHub 和模型 API；模型服务费用、GitHub 限额和网络策略由部署环境决定。
- **Windows 提示**：当前客户端 EXE 未使用 Authenticode 签名，Windows SmartScreen 或组织应用控制可能显示提示；程序不会绕过系统策略。

## 验证

根目录 Python 测试：

```sh
python -m pytest -q
```

Windows 客户端契约测试（在 `软件客户端/` 目录运行）：

```powershell
node tests\ui-contract.cjs
node tests\settings-contract.cjs
..\.venv\Scripts\python.exe -m pytest -p no:cacheprovider tests -q
```

服务状态与模型状态接口包括 `/api/health`、`/api/models` 和 `/api/embedding-status`；分析任务使用 `/api/analysis-tasks`。生产环境关闭 OpenAPI 文档路由。完整在线分析验收还需在目标环境中配置有效模型密钥并实际提交任务，单独通过健康检查不能代替端到端验证。

## 仓库结构

```text
issuegate/                    FastAPI、Agent、检索、任务队列与领域逻辑
portfolio/                    网页前端、案例数据、客户端展示图与下载文件
software-client-v1.2.6/       V1.2.6 桌面客户端源码、构建脚本和测试
deployment/                   环境模板、Caddy 配置与快照部署指南
tests/                        后端、API、检索、部署和网页交互测试
runtime-dependencies-lock.txt 当前生产容器 Python 依赖快照
requirements-lock.txt         根项目开发与维护依赖锁
SOURCE_VERIFICATION.txt       生产版本只读核验记录
SERVER_RUNTIME_PACKAGE_FILES.sha256
                              线上容器运行文件 SHA-256 清单
```

## 安全与项目边界

- GitHub 内容按只读方式获取；IssueGate 不会自动提交评论、关闭 Issue 或修改代码。
- 分析结论是辅助判断，不构成 Issue 是否正确、问题是否已复现或是否应当开发的最终裁决。
- 仓库不包含真实 API 密钥、线上用户数据库、运行日志或 BGE-M3 权重。
- Dockerfile 使用 `python:3.12-slim` 标签而不是固定 OCI 镜像摘要。Python 包有依赖锁，但不承诺不同日期构建得到字节完全相同的系统镜像。
- 当前线上文件核验用于确认源码与已部署运行文件的一致性；在新服务器上线前，仍应按目标环境重新构建、配置密钥、备份数据并执行在线分析验收。

## 相关链接

- [IssueGate 在线网站](https://issuegate.eu.cc/)
- [Windows 客户端 V1.2.6 Release](https://github.com/liushiyu1010-dot/IssueGate/releases/tag/v1.2.6)
- [生产源码快照 Release（2026-11-11）](https://github.com/liushiyu1010-dot/IssueGate/releases/tag/source-snapshot-2026.11.11)
- [源码快照部署指南](deployment/DEPLOY_FROM_SNAPSHOT.md)
- [客户端开发与构建指南](software-client-v1.2.6/软件客户端/README.md)
