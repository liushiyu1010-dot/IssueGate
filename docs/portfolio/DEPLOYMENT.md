# IssueGate 公网 Demo 部署

Status: **配置已就绪，尚未实际部署**。本文件描述 Render + Docker 的单服务部署方式。

## Scope

`portfolio/` 和 FastAPI 由同一个容器提供。公网访问使用同源相对 API；本地 4173 预览仍由 `portfolio/config.js` 指向本机后端。Replay 不需要密钥，Live 分析由服务器环境变量提供 DeepSeek 和 GitHub 凭据。

## Local preview

From the repository root:

```powershell
python -m http.server 4173 --directory portfolio
```

Open <http://127.0.0.1:4173/>. Select Replay on the analysis page. The local V5 backend is started separately; see the repository README.

## Docker 部署（完整在线模式）

完整模式需要服务器具备至少 8 GB RAM、约 6 GB 可用磁盘空间，并能访问 DeepSeek 与 Hugging Face。BGE-M3 模型约 2.2 GB，首次启动会下载到持久化数据卷，之后复用缓存。

```bash
docker build -t issuegate:latest .
docker volume create issuegate-data
docker run -d --name issuegate --restart unless-stopped \
  --env-file .env -e PORT=8000 \
  -v issuegate-data:/var/data -p 8000:8000 issuegate:latest
```

`.env` 至少应包含：

```dotenv
ISSUEGATE_ENV=production
ISSUEGATE_DATA_DIR=/var/data
ISSUEGATE_EMBEDDING=local
ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE=1
DEEPSEEK_API_KEY=
GITHUB_TOKEN=  # Optional GitHub API quota token; keep blank in source snapshots.
```

容器启动后检查 `/api/health`。看到 `llm_enabled: true` 且 `embedding_mode: "local"` 后，等待 `/api/embedding-status` 变为 `ready`，表示 BGE-M3 已下载并完成预热。

## Render 部署

1. 将仓库连接到 Render，选择 Blueprint，读取根目录的 `render.yaml`。
2. 创建服务时选择 Docker；Render 会使用根目录 `Dockerfile`，并通过 `$PORT` 启动 Uvicorn。
3. 在 Render 控制台填写 `DEEPSEEK_API_KEY` 和 `GITHUB_TOKEN`。这两个变量在 `render.yaml` 中是 `sync: false`，不会写入仓库。
4. 确认环境变量包含 `ISSUEGATE_ENV=production`、`ISSUEGATE_EMBEDDING=local`、`ISSUEGATE_DATA_DIR=/var/data` 和 `ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE=1`。
5. 为服务挂载 `/var/data` 持久磁盘；健康检查地址是 `/api/health`。
6. 部署完成后打开 Render 分配的 `onrender.com` 地址，确认首页、Replay、模型列表和一次 Live 分析。

Render 服务应选择至少 8 GB RAM 的实例，并为 `/var/data` 保留持久磁盘；否则 BGE-M3 可能因内存或磁盘不足无法完成加载。首次部署后等待 embedding 状态变为 `ready`，再进行 Live 分析验收。

## GitHub navigation

Keep `ISSUEGATE_REPO_URL` empty until the owner provides a real repository URL. Then update only that value in `portfolio/config.js`; existing `data-gh` links become visible automatically. Do not edit anchors into placeholder links.

## 公网验收

- Record the real HTTPS Portfolio URL in RELEASE_CHECKLIST.md.
- Check Home / Evaluation / Architecture / Project Story and all Replay cases.
- Verify GitHub navigation points to the real public repository.
- Live 分析请求与网页同源，浏览器不提交 API Key 或 GitHub Token。
- Confirm no secrets are present in the static assets or provider environment.
