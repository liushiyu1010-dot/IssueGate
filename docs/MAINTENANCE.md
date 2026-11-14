# IssueGate 维护手册

收到源码 ZIP 后，先在解压目录运行 `python scripts\verify_source_backup.py .`，确认校验通过，再初始化 Git 或绑定远程仓库。ZIP 生成时若 `BACKUP_METADATA.json` 的 `git_worktree_dirty` 为 `true`，请把它视为比当时远程 `main` 更新的本地快照。

## 日常改动顺序

1. 从 `main` 拉取最新代码，创建功能分支；不要把 `.env`、`issuegate.db`、模型缓存和日志提交到 Git。
2. 修改网页时优先在 `portfolio/` 内维护；修改分析链时从 `issuegate/embedding.py`、`retrieval.py`、`vectorstore.py`、`service.py`、`agent.py` 和对应单测一起看。API 契约位于 `issuegate/api.py`，静态网页由 FastAPI 同源挂载。
3. 依赖变更同时更新 `requirements.txt`、`pyproject.toml`、Docker 构建说明和 `.env.example`。
4. 完成后运行 Python 测试、Node 页面契约测试、健康检查，再生成新的源码备份。

## 依赖与模型

`requirements.txt` 是本地、Docker 和 Render 的运行依赖入口；`pyproject.toml` 提供可编辑安装和 `[dev]` / `[hybrid]` 可选依赖。BGE-M3 由 `sentence-transformers>=3,<4` 提供，维度为 1024，代码不把权重提交到仓库。模型缓存应放在 `ISSUEGATE_DATA_DIR/models`，服务器使用持久磁盘，避免每次重启重新下载。

`ISSUEGATE_EMBEDDING` 可取：

- `local`：默认，加载 `BAAI/bge-m3`，启用语义向量与 Hybrid RRF。
- `none` 或 `bm25`：只使用 BM25/关键词检索，不下载模型。
- `hash`：测试或没有模型依赖时的词法向量 fallback。

不要把 `HashEmbeddingProvider` 当作 BGE-M3 的等价替代；生产语义分析应等待 `/api/embedding-status` 为 `ready`。

## 数据与备份

SQLite、向量索引、运行缓存和模型缓存由 `ISSUEGATE_DATA_DIR` 控制；默认在 Windows 的 `%LOCALAPPDATA%/IssueGate`。生产建议将整个目录挂载到持久卷，并在升级前做文件级或卷级快照。数据库文件、WAL/SHM、密钥和日志不应进入源码 ZIP。

## 验证命令

```powershell
# Python 单元与 API 测试
.venv\Scripts\python.exe -m pytest tests -q

# 页面静态/契约检查（需要 Node.js）
node tests\portfolio_release.cjs
node tests\portfolio_browser.cjs

# 编译所有 Python 源码
.venv\Scripts\python.exe -m compileall -q issuegate launcher scripts tests

# 生成可迁移备份
.venv\Scripts\python.exe scripts\create_source_backup.py --force
```

需要真实 BGE-M3 的离线 smoke 时，先在目标机完成模型下载，再设置 `HF_HUB_OFFLINE=1`、`TRANSFORMERS_OFFLINE=1`，避免测试意外访问网络。真实 DeepSeek/GitHub 分析还需要临时提供对应环境变量，并遵守上游服务配额。

## 发布更新

Docker 发布使用同一份源码：

```powershell
docker build -t issuegate:2026-10-19 .
docker run -d --name issuegate --restart unless-stopped `
  --env-file .env -e PORT=8000 -v issuegate-data:/var/data `
  -p 8000:8000 issuegate:2026-10-19
```

上线前访问 `/api/health`、`/api/embedding-status` 和首页，确认 `llm_enabled` 与 embedding 状态符合预期。Render 使用 `render.yaml`，密钥在平台 Secret 中配置，`/var/data` 必须是持久磁盘。当前配置只是部署入口，不代表已经替用户执行公网部署。
