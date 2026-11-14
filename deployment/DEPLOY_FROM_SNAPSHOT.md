# 从快照部署 IssueGate

本文描述如何在另一台 Linux 服务器上复现当前源码工程。原始 `Dockerfile`、`requirements.txt`、`deployment/Caddyfile` 保持线上版本；本包另附运行时 `pip freeze` 锁文件与无密钥环境模板。

## 依赖

- Linux x86_64 服务器，安装 Docker Engine。
- Python 运行环境：3.12.16。容器镜像入口见根目录 `Dockerfile`。
- 容器运行依赖版本：`runtime-dependencies-lock.txt`；完整维护/开发环境：`requirements-lock.txt`。
- 首次使用 `ISSUEGATE_EMBEDDING=local` 时需联网下载约 2.2 GB 的 BGE-M3 权重，并在 `/var/data` 持久化目录保留模型和索引。
- 配置自己的 `DEEPSEEK_API_KEY`；`GITHUB_TOKEN` 是可选的，用于提高 GitHub API 限额。

## 构建和运行

在源码根目录执行：

```sh
docker build -t issuegate:production-snapshot .
docker volume create issuegate-data
cp deployment/production.env.example .env
# 编辑 .env 并填入自己的 DEEPSEEK_API_KEY；可选填 GITHUB_TOKEN。
docker run -d \
  --name issuegate \
  --restart unless-stopped \
  --env-file .env \
  -e PORT=8000 \
  -v issuegate-data:/var/data \
  -p 127.0.0.1:8000:8000 \
  issuegate:production-snapshot
```

该命令仅把服务绑定到本机回环地址，建议由反向代理接入公网。`deployment/Caddyfile` 是线上 Caddy 配置示例，域名为 `issuegate.eu.cc`，并反代至 Docker 网络中的 `issuegate:8000`；部署时需让 Caddy 与应用加入同一 Docker 网络，并开放 80/443 端口。

检查容器状态与接口：

```sh
docker ps --filter name=issuegate
docker logs --tail 100 issuegate
curl -fsS http://127.0.0.1:8000/health
```

在线分析还依赖有效模型密钥和 GitHub 出站访问；模型状态接口为 `/api/embedding-status`，分析任务接口位于 `/api/analysis-tasks`。

## 精确依赖版本

生产 Dockerfile 使用 `requirements.txt` 中的兼容版本范围。`runtime-dependencies-lock.txt` 是当前生产容器的 `pip freeze` 快照，可在 Python 3.12.16 环境中安装以复现当时的 Python 包版本：

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install --no-cache-dir -r runtime-dependencies-lock.txt
```

基础镜像的 Dockerfile 使用 `python:3.12-slim` 标签而没有固定 OCI digest，后续标签更新可能改变底层系统包；若需逐字节复现容器镜像，还需在构建时固定当时的基础镜像 digest。当前源码和运行 Python 包版本已由 SHA-256 清单及锁文件固定。

## 安全和数据

真实凭据只填入服务器私有的 `.env`，不要提交到仓库。生产设置 `ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE=1`，避免读取本地密钥文件。`/var/data` 应绑定到持久化磁盘并纳入你自己的备份方案；用户数据库、分析记录和模型文件不包含在源码快照中。
