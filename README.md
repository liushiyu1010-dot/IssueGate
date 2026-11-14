# IssueGate

> **Evidence before action.** 在 Coding Agent 开始写代码前，先建立可追溯证据，再判断 GitHub Issue 是否具备进入开发的条件。

IssueGate 为 GitHub Issue 提供证据驱动的分诊与开发准入分析。网页和 Windows 桌面客户端共用线上分析后端；系统只读访问 GitHub，结论和回复草稿由维护者审核。

![IssueGate 系统框架：从 GitHub Issue 输入、证据检索与准入检查，到人工复核或进入 Coding Agent](.github/assets/issuegate-system-framework.png)

## 先选对 GitHub 分支

GitHub 仓库默认的 **main 分支不是 2026-11-11 的生产源码快照**。经线上容器只读核验的完整网页、后端和客户端工程位于独立的生产源码快照分支及 Release：

- [打开生产源码快照分支](https://github.com/liushiyu1010-dot/IssueGate/tree/codex/production-source-snapshot-2026-11-11)
- [下载完整生产源码 ZIP（约 302 MB）](https://github.com/liushiyu1010-dot/IssueGate/releases/download/source-snapshot-2026.11.11/IssueGate-Production-Source-v1.2.6-2026-11-11.zip)
- [查看生产源码快照说明](https://github.com/liushiyu1010-dot/IssueGate/blob/codex/production-source-snapshot-2026-11-11/SOURCE_SNAPSHOT_README_zh-CN.md)
- [查看服务器运行文件核验记录](https://github.com/liushiyu1010-dot/IssueGate/blob/codex/production-source-snapshot-2026-11-11/SOURCE_VERIFICATION.txt)
- [查看完整 SHA-256 文件清单](https://github.com/liushiyu1010-dot/IssueGate/blob/codex/production-source-snapshot-2026-11-11/SOURCE_PACKAGE_FILES.sha256)
- [查看新服务器部署步骤](https://github.com/liushiyu1010-dot/IssueGate/blob/codex/production-source-snapshot-2026-11-11/deployment/DEPLOY_FROM_SNAPSHOT.md)

因此，在仓库首页看到某些目录显示“两个月前”，表示那些路径在 **main 分支**上最近一次被提交是在两个月前；它不是源码快照的打包日期，也不表示生产快照缺少这些目录。查看最新版时，请切换到上面的生产快照分支或下载对应 ZIP。

## 生产快照包含什么

快照于 **2026-11-11** 从线上运行容器只读采集；采集时没有修改服务器文件。

| 组件 | 核验结果 |
| --- | --- |
| 网页与 FastAPI 后端 | 157 个必要运行文件逐一通过容器 SHA-256 比对；另有 1 个未被当前网页引用的旧版下载包未放入运行源码。 |
| 网页在线分析 | 调用服务端 <code>/api/analysis-tasks</code> 创建、查询和取消分析任务。 |
| 桌面客户端 | **V1.2.6** 的源码及线上下载 EXE 均在快照中；EXE 大小 101,551,257 字节，SHA-256 为 <code>79007b2ce954541ade66c9eb3138f092f02553db74df3f8c636bbc608ce342cc</code>。 |
| 桌面端在线分析 | 客户端代理同样调用服务端 <code>/api/analysis-tasks</code>，复用网页的同一分析任务和执行后端。 |
| 依赖与部署 | 含 Python 运行依赖锁、客户端依赖、环境变量模板、Docker/Caddy 配置和部署步骤。 |

完整源码 ZIP 内 740 条文件哈希全部匹配清单；服务器运行文件清单中的 157 条也全部匹配。客户端 EXE 由 Git LFS 管理，GitHub 分支中保存的 LFS 对象哈希与清单一致。

## 在其他服务器复现

请按[部署指南](https://github.com/liushiyu1010-dot/IssueGate/blob/codex/production-source-snapshot-2026-11-11/deployment/DEPLOY_FROM_SNAPSHOT.md)安装 Docker，并使用 Python 3.12.16 和锁定的运行依赖。首次启用 BGE-M3 语义检索时，需要联网下载约 2.2 GB 模型权重并放在持久化数据目录。

源码包有意不包含真实 API 密钥、GitHub Token、用户数据库、运行日志和模型权重。部署时需自行配置密钥和数据卷。Dockerfile 使用 <code>python:3.12-slim</code> 标签，没有锁定操作系统镜像摘要，因此可以重建应用与 Python 依赖环境，但不能保证整个容器镜像逐字节相同。

## 客户端发布

[V1.2.6 桌面客户端 Release](https://github.com/liushiyu1010-dot/IssueGate/releases/tag/v1.2.6)是客户端发布；上面的 <code>source-snapshot-2026.11.11</code> Release 才是包含网页、后端和客户端的完整源码包。
