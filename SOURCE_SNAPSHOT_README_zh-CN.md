# IssueGate 最新生产源码快照（2026-11-11）

这是从当前运行中的 IssueGate 网站容器读取并核验后的源码快照，包含网页、FastAPI 后端、在线分析任务接口、部署配置、桌面客户端 V1.2.6 源码和对应 Windows EXE。此快照用于后续维护与迁移；服务器没有被本次操作修改。

## 版本与一致性证据

- 取证时间：2026-11-11 10:24 UTC。
- 网站容器：`issuegate-light-site-20261110`；运行镜像：`issuegate:live-recovery-v1.2.6-20261110`。
- 容器 `/app` 清单共 158 个文件。157 个必要运行文件已逐个与容器 SHA-256 完全一致；40 个本地缺失或不同的应用文件从运行容器只读取回，117 个原文件本来就一致。
- 唯一排除的是未被当前网页 HTML、JavaScript 或 CSS 引用的旧 `portfolio/downloads/IssueGate-Client-Source-v1.0.0.zip`。完整容器清单仍记录了它，见 `SERVER_CONTAINER_APP_FILES.sha256` 和 `SERVER_RUNTIME_EXCLUSIONS.json`。
- `issuegate/api.py`、`issuegate/analysis_tasks.py` 与 `issuegate/analysis_worker.py` 均来自当前运行容器，包含网页和桌面客户端使用的在线任务接口。
- 桌面 V1.2.6 源码包共 216 个文件。服务器当前下载按钮所用 EXE 与本地 V1.2.6 EXE 的大小均为 101,551,257 字节，SHA-256 均为 `79007b2ce954541ade66c9eb3138f092f02553db74df3f8c636bbc608ce342cc`。

逐文件核验结果见 `SOURCE_VERIFICATION.txt`、`SERVER_RUNTIME_PACKAGE_FILES.sha256` 和 `SOURCE_PACKAGE_FILES.sha256`。部署容器与运行环境记录见 `SERVER_DEPLOYMENT_METADATA.json`。

根目录 `README.md` 保留线上工程携带的原文，其中部分项目状态描述仍是历史开发阶段表述；本快照的实际部署状态以 `SERVER_DEPLOYMENT_METADATA.json` 和 `SOURCE_VERIFICATION.txt` 的容器核验记录为准。

## 目录说明

- `issuegate/`、`portfolio/`、根目录配置与测试：线上网页及后端工程源码。
- `software-client-v1.2.6/`：独立、完整的 V1.2.6 桌面客户端源码；客户端环境和依赖文件位于其中。
- `software-client-v1.2.6/release-assets/`：桌面版本信息及发布文件说明。当前 EXE 已由网站下载目录提供：`portfolio/downloads/IssueGate-Desktop-v1.2.6-windows-x64.exe`。
- `deployment/`：线上 Caddy 配置和新服务器环境模板。
- `runtime-dependencies-lock.txt`：从当前运行容器 `pip freeze` 取得的精确 Python 运行依赖版本。
- `requirements-lock.txt`：工程维护/开发环境依赖锁。

## 部署环境与复现

线上容器运行 Python 3.12.16；原始部署入口保存在 `Dockerfile`，运行依赖范围保存在 `requirements.txt`，精确运行包版本保存在 `runtime-dependencies-lock.txt`。Dockerfile 使用 `python:3.12-slim` 基础镜像标签，因此基础操作系统层随该标签更新；源码哈希和 Python 包版本清单则已随包保存。

首次在新服务器部署时，请先阅读 [`deployment/DEPLOY_FROM_SNAPSHOT.md`](deployment/DEPLOY_FROM_SNAPSHOT.md)，复制 `deployment/production.env.example` 为私有的 `.env`，再构建并启动容器。不要把真实 API Key、GitHub Token 或 `.env` 提交到 GitHub。

线上安全环境包含 `ISSUEGATE_ENV=production`、`ISSUEGATE_DATA_DIR=/var/data`、`ISSUEGATE_EMBEDDING=local`、最大并发分析数 `1`、每 IP 每 60 秒最多 `3` 次、模型 `deepseek-flash`。秘密变量只记录名称，不记录值。

## 未随源码包提供的内容

- API 密钥、GitHub Token 和真实 `.env` 文件。
- 用户数据库、日志、缓存及服务器持久化数据卷。服务器 `/var/lib/issuegate` 挂载至容器 `/var/data`；本次没有读取或打包该目录。
- BGE-M3 模型权重。生产模式下首次启动会从模型源下载约 2.2 GB 权重至持久化数据卷，下载后可复用。

这些内容属于部署时的秘密、运行数据或可重新下载的模型文件，不是网页和客户端工程源码。新服务器需准备持久化磁盘空间并配置自己的凭据。

