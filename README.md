# IssueGate

> **Evidence before action.** 在 Coding Agent 开始写代码前，先建立可追溯证据，再判断 GitHub Issue 是否具备进入开发的条件。

IssueGate 为 GitHub Issue 提供证据驱动的分诊与开发准入分析。网页和 Windows 桌面客户端共用线上分析后端；系统只读访问 GitHub，结论和回复草稿由维护者审核。

![IssueGate 系统框架：从 GitHub Issue 输入、证据检索与准入检查，到人工复核或进入 Coding Agent](portfolio/assets/system-framework-reference.png)

## 当前线上版本

截至 **2026-11-14**，已只读复核线上运行容器，并将其网页、FastAPI 后端、在线分析任务 API、部署配置和 V1.2.6 客户端工程同步到本仓库默认分支。服务器当前运行的镜像为 <code>issuegate:live-recovery-v1.2.6-20261110</code>，镜像摘要为 <code>sha256:afc2aa215608f51f121e226fd412caa387573a5d215df03713b5e5821e33af8c</code>，容器 Python 版本为 **3.12.16**。

| 组件 | 版本与核验结果 |
| --- | --- |
| 网页与 FastAPI 后端 | 当前服务器容器的 157 项运行清单逐一通过 SHA-256 校验；Caddy 配置也与仓库部署文件哈希一致。 |
| 网页在线分析 | 使用服务端 <code>/api/analysis-tasks</code> 创建、查询和取消分析任务。 |
| Windows 客户端 | **V1.2.6**；客户端在线分析经本机代理调用同一服务端任务 API。 |
| 客户端 EXE | 101,551,257 字节；SHA-256：<code>79007b2ce954541ade66c9eb3138f092f02553db74df3f8c636bbc608ce342cc</code>。 |
| 依赖和部署 | 包含运行依赖锁、客户端源码与依赖、环境模板、Docker/Caddy 配置及部署说明。仓库 README 是维护用项目介绍，不属于线上网页运行文件。 |

完整源码快照及发布文件仍可从[生产源码 Release](https://github.com/liushiyu1010-dot/IssueGate/releases/tag/source-snapshot-2026.11.11)下载。原始 ZIP 内 740 条源码哈希全部匹配清单；当前服务器的 157 项运行文件在容器内再次验证通过。线上网页与客户端都使用同一个 <code>/api/analysis-tasks</code> 创建、查询和取消分析任务；线上健康、模型目录和 BGE-M3 状态接口也已检查可用。

核验资料：[生产快照说明](SOURCE_SNAPSHOT_README_zh-CN.md) · [2026-11-14 服务器复核记录](SOURCE_VERIFICATION.txt) · [服务器运行文件清单](SERVER_RUNTIME_PACKAGE_FILES.sha256) · [源码文件清单](SOURCE_PACKAGE_FILES.sha256) · [精确运行依赖](runtime-dependencies-lock.txt)

## 分析流程

1. 从网页或桌面客户端提交公开 GitHub Issue。
2. 后端只读获取 Issue、评论、仓库文档、源码和相关历史记录。
3. Agent 使用 BM25、BGE-M3 和 Hybrid RRF 整理可追溯的 Evidence Snapshot。
4. 确定性准入规则检查代码依据、实现目标、测试计划和验收条件。
5. 输出 <code>needs_info</code>、<code>docs_help</code> 或 <code>ready_for_coding</code> 建议，由维护者决定后续操作。

IssueGate 不会自动评论、关闭或修改 GitHub Issue，也不会把关联候选自动认定为重复问题。

## 仓库内容

| 路径 | 内容 |
| --- | --- |
| <code>issuegate/</code> | FastAPI、分析任务队列、Agent、检索、GitHub 与模型服务。 |
| <code>portfolio/</code> | 正式网页、在线分析前端、Replay 数据、页面静态资源和 V1.2.6 下载 EXE。 |
| <code>software-client-v1.2.6/</code> | 独立桌面客户端源码、构建脚本、测试和发布说明。 |
| <code>deployment/</code> | 新服务器环境模板、Caddy 配置和源码快照部署步骤。 |
| <code>runtime-dependencies-lock.txt</code> | 当前线上容器 Python 包精确版本。 |
| <code>requirements-lock.txt</code> | 项目维护与开发依赖锁。 |

## 在其他服务器部署

请先阅读[源码快照部署指南](deployment/DEPLOY_FROM_SNAPSHOT.md)。部署需准备 Linux x86_64 与 Docker、配置自己的 <code>DEEPSEEK_API_KEY</code>（<code>GITHUB_TOKEN</code> 可选），并为 <code>/var/data</code> 配置持久化磁盘。

源码包不含真实密钥、用户数据库、运行日志或 BGE-M3 权重。启用 BGE-M3 语义检索时，首次运行会下载约 2.2 GB 的模型到持久化数据目录。Docker 使用 <code>python:3.12-slim</code> 标签而非固定镜像摘要，因此可按锁文件重建应用依赖，但无法保证底层系统镜像字节级相同。

## 客户端发布

[V1.2.6 Release](https://github.com/liushiyu1010-dot/IssueGate/releases/tag/v1.2.6)是桌面客户端发布；本仓库包含其源码和网站当前使用的 EXE。普通用户应下载 EXE，不需要下载客户端源码 ZIP。
