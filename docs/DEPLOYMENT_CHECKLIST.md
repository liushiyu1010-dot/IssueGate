# IssueGate 部署验收清单

## 目标机器

- [ ] Python 3.10+（推荐 3.12）或 Docker 可用。
- [ ] 在线 BGE-M3 模式至少 8 GB RAM、约 6 GB 可用磁盘和可访问 Hugging Face 的网络；BM25-only 可降低资源要求。
- [ ] 生产数据目录是持久卷，具备备份和恢复路径。

## 配置

- [ ] 从 `.env.example` 创建 `.env`，填写 `DEEPSEEK_API_KEY`；`GITHUB_TOKEN` 按需填写。
- [ ] 生产设置 `ISSUEGATE_ENV=production`、`ISSUEGATE_DATA_DIR=/var/data`、`ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE=1`。
- [ ] `ISSUEGATE_EMBEDDING=local` 时确认模型下载目录可写；资源不足时明确改为 `none`，并在上线记录中说明语义检索未启用。
- [ ] 密钥只存在于服务器 Secret/环境变量，不进入网页、日志、Git 或 ZIP。

## 启动与健康检查

- [ ] `uvicorn issuegate.api:app --host 0.0.0.0 --port $PORT` 启动成功。
- [ ] `GET /api/health` 返回 `status: ok`，环境和 LLM 配置符合预期。
- [ ] `GET /api/embedding-status` 返回 `ready`（local 模式）；等待首次下载和 warmup 完成。
- [ ] 首页 `GET /` 返回 200，标题为 `IssueGate — GitHub Issue 智能分诊与开发准入助手`。
- [ ] 首页加载 `portfolio/assets/issuegate-lockup.png` 或新版 Logo 资源，Replay 可以在没有 API Key 时打开。
- [ ] `GET /api/models`、`POST /api/demo` 和一次受控的 `POST /api/analyze` 验证通过。

## 更新与回滚

- [ ] 更新前备份 `/var/data` 和当前镜像标签。
- [ ] `git pull --ff-only` 后重新安装依赖/构建镜像，运行 `pytest` 和 Node 契约检查。
- [ ] 先在临时端口启动新版本，确认三项健康检查，再切换流量。
- [ ] 保留上一版本镜像或 Git commit，失败时回滚代码并复用数据卷。
