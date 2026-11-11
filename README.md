# IssueGate

> **Evidence before action.** 在 Coding Agent 开始写代码前，先建立可追溯证据，再判断 GitHub Issue 是否具备进入开发的条件。

IssueGate 为 GitHub Issue 提供证据驱动的分诊与开发准入分析。网页和桌面客户端共用同一套线上分析后端；系统只读访问 GitHub，分析结论和回复草稿始终交由维护者审核。

![IssueGate 架构：网页和桌面客户端共用在线分析 API，后端检索证据并执行确定性准入检查](.github/assets/issuegate-readme-architecture.svg)

## 当前线上版本

截至 **2026-11-11**，本仓库已发布从线上运行容器只读核验的完整工程源码快照。服务器文件没有因源码打包而改动。

| 组件 | 当前版本与核验结果 |
| --- | --- |
| 网页与 FastAPI 后端 | 来源于当前运行的网站容器；157 个必要运行文件与容器逐一 SHA-256 一致。 |
| 在线分析 | 网页与桌面客户端调用同一任务 API 和分析后端。 |
| Windows 桌面客户端 | **V1.2.6**；线上下载文件与源码包中的 EXE 均为 101,551,257 字节，SHA-256 为 <code>79007b2ce954541ade66c9eb3138f092f02553db74df3f8c636bbc608ce342cc</code>。 |
| 完整工程快照 | 包含网页、后端、客户端源码与 EXE、部署模板、依赖锁定文件和逐文件校验清单。 |

## 如何工作

1. **接入 Issue**：从网页或 V1.2.6 桌面客户端提交公开 GitHub Issue。
2. **收集证据**：后端只读获取 Issue、评论、仓库文档、源码和相关历史记录。
3. **分析与检索**：Agent 结合 BM25、BGE-M3 和 Hybrid RRF 整理可追溯的 Evidence Snapshot。
4. **检查准入条件**：确定性规则检查代码依据、实现目标、测试计划和验收条件。
5. **交给维护者**：输出 <code>needs_info</code>、<code>docs_help</code> 或 <code>ready_for_coding</code> 建议，由人审核后决定下一步。

IssueGate 不会自动评论、关闭或修改 GitHub Issue，也不会把关联候选直接判定为重复问题。

## 获取源码与发布文件

- [下载完整生产源码 ZIP](https://github.com/liushiyu1010-dot/IssueGate/releases/download/source-snapshot-2026.11.11/IssueGate-Production-Source-v1.2.6-2026-11-11.zip)（约 302 MB）
- [查看源码快照分支](https://github.com/liushiyu1010-dot/IssueGate/tree/codex/production-source-snapshot-2026-11-11)
- [查看 V1.2.6 桌面客户端 Release](https://github.com/liushiyu1010-dot/IssueGate/releases/tag/v1.2.6)

源码包内附有完整文件清单、SHA-256 汇总和运行容器核验记录：

- [生产源码快照说明](https://github.com/liushiyu1010-dot/IssueGate/blob/codex/production-source-snapshot-2026-11-11/SOURCE_SNAPSHOT_README_zh-CN.md)
- [源码与线上运行文件核验记录](https://github.com/liushiyu1010-dot/IssueGate/blob/codex/production-source-snapshot-2026-11-11/SOURCE_VERIFICATION.txt)
- [完整源码文件 SHA-256 清单](https://github.com/liushiyu1010-dot/IssueGate/blob/codex/production-source-snapshot-2026-11-11/SOURCE_PACKAGE_FILES.sha256)

## 部署与复现

首次在其他服务器部署，请先阅读[从源码快照部署](https://github.com/liushiyu1010-dot/IssueGate/blob/codex/production-source-snapshot-2026-11-11/deployment/DEPLOY_FROM_SNAPSHOT.md)。包内提供 Python 运行依赖锁和环境变量模板，可按说明重建服务环境。

出于安全和体积考虑，源码包**不含**真实 API 密钥、GitHub Token、用户数据库或运行日志；约 2.2 GB 的 BGE-M3 权重也未打包，首次启用语义检索时会下载到持久化数据目录。部署时需自行配置密钥和可写的数据卷。

## 仓库与源码说明

仓库保持私有。完整源码以 2026-11-11 的生产快照分支和 Release 附件为准；线上容器的 Python 版本、依赖锁、部署环境及复现步骤均记录在快照说明中。
