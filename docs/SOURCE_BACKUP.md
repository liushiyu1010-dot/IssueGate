# 源码备份与跨电脑迁移

## 备份范围

本包以当前工作区的最新版 `portfolio/` 为准，首页引用 `portfolio/assets/issuegate-lockup.png`，并保留 `portfolio/brand.css`、Replay 数据、架构图、展示脚本和全部静态资源。运行链路完整保留在 `issuegate/`：Agent、DeepSeek、GitHub 只读访问、证据快照、Guardrail、BM25、BGE-M3、sqlite-vec、Hybrid RRF、服务 API 和资源数据都在包内。

同时包含 `launcher/`、`scripts/`、`tests/`、`docs/`、Docker/Render 配置和可选的 `软件客户端/` 源代码（桌面客户端的 Python/UI/assets/tests）。桌面客户端的已编译发行目录、设计模板包和截图不属于可维护源代码，因此不放入源码包；需要重新发布时由源码重新构建。

本次 ZIP 是生成时工作区的权威快照。元数据中的 `git_worktree_dirty` 用于标记生成时是否存在未提交改动；当它为 `true` 时，GitHub `main` 可能尚未包含这份网页最新版，应优先保存并校验 ZIP，再把快照提交到新的维护分支。

## 有意排除的内容

- `.venv/`、`__pycache__/`、`.pytest_cache/`、Node 缓存和 `.git/`：属于本机环境或版本控制内部数据。
- `.env`、日志、数据库、SQLite WAL/SHM、凭据文件：可能含密钥或用户数据。
- `dist/`、`runtime/`、`软件客户端/updated-release/`：已编译发行物，体积大且无法用于可维护开发。
- `artifacts/`、`图/`、`软件客户端/模板图/`、截图和浏览器性能缓存：设计/评测产物，不是服务运行所需源文件。
- `*.safetensors`、`*.tflite` 和 BGE-M3 权重：模型权重由目标机器首次运行时下载，不复制数 GB 的本机缓存。

所有排除规则都由 `scripts/create_source_backup.py` 的显式白名单和排除列表执行。每个包都生成 `MANIFEST.txt`、`CHECKSUMS.sha256` 和 `BACKUP_METADATA.json`，可追溯来源分支、提交和文件清单。

解压后可离线校验完整性：

```powershell
python scripts\verify_source_backup.py .
```

## 另一台电脑的首次运行

1. 解压 ZIP，或从 GitHub 克隆仓库：

   ```powershell
   git clone https://github.com/liushiyu1010-dot/IssueGate.git
   cd IssueGate
   ```

2. 创建虚拟环境并安装完整依赖（包括 `sentence-transformers`）：

   ```powershell
   python -m venv .venv
   .venv\Scripts\python.exe -m pip install --upgrade pip
   .venv\Scripts\python.exe -m pip install -r requirements.txt
   ```

   Linux/macOS 对应命令为 `python3 -m venv .venv`、`.venv/bin/python -m pip install -r requirements.txt`。

3. 复制 `.env.example` 为 `.env`，填写 `DEEPSEEK_API_KEY`；`GITHUB_TOKEN` 用于提高公开 GitHub API 配额，可选。`.env` 只留在目标电脑或部署平台，绝不提交。

4. 启动同源网页和 API：

   ```powershell
   .venv\Scripts\python.exe -m uvicorn issuegate.api:app --host 0.0.0.0 --port 8000
   ```

   打开 `http://127.0.0.1:8000/`。这个入口包含 Home、Live、Replay、Evaluation、Architecture、Project Story 和新版 Logo；Replay 不需要密钥。

如需在另一台 Windows 电脑重新构建桌面客户端：

```powershell
.venv\Scripts\python.exe -m pip install -r requirements.txt -r 软件客户端\requirements-desktop.txt
Set-Location 软件客户端
..\.venv\Scripts\python.exe build.py
```

构建产物会在 `软件客户端\dist\IssueGate Desktop\`，需要 Windows 10/11 x64 和 WebView2 Runtime；客户端源码、UI、资源、测试和构建脚本均在备份内。

## BGE-M3 语义分析

默认配置为 `ISSUEGATE_EMBEDDING=local`。首次启动会加载 `BAAI/bge-m3`，约需 2.2 GB 模型下载、至少 8 GB 内存和可写数据目录；模型会缓存到 `ISSUEGATE_DATA_DIR/models`（默认 Windows 本地应用数据目录，服务器建议 `/var/data`）。用下面两个接口观察状态：

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health
Invoke-RestMethod http://127.0.0.1:8000/api/embedding-status
```

等 `embedding-status.status` 为 `ready` 后，Live 分析会使用 BM25 + BGE-M3 + Hybrid RRF。设置 `ISSUEGATE_EMBEDDING=none` 可在资源有限时只运行 BM25；缺少 `sentence-transformers` 时内置 fallback 会保持服务可启动，但不等同于完整语义质量。

## Git 更新与回滚

在任意电脑继续维护：

```powershell
git pull --ff-only origin main
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m pytest tests -q
```

当前远程仓库为 `https://github.com/liushiyu1010-dot/IssueGate.git`。如果从 ZIP 开始维护：

```powershell
git init
git remote add origin https://github.com/liushiyu1010-dot/IssueGate.git
git add .
git commit -m "backup latest IssueGate source"
git branch -M main
git push -u origin main
```

初始化后建议先提交这份快照，再从远程创建功能分支。这样后续在任何电脑上都可以通过 `git pull --ff-only`、测试、构建和回滚继续维护；ZIP 本身仍可作为发布前的离线归档。

生产环境更新前先备份 `/var/data`，再拉取代码、重建镜像、执行健康检查；出现问题可回滚到上一个 Git commit 或镜像标签，数据卷独立保留。
