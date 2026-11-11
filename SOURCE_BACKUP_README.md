# IssueGate 完整源码备份

这是可迁移、可维护、可部署的 IssueGate 源码快照。它包含最新版 `portfolio/` 网页（含新版 Logo）、FastAPI 服务、Agent、BM25 + BGE-M3 + sqlite-vec 混合检索、DeepSeek/GitHub 集成、启动器、桌面客户端源代码、测试、部署配置和维护文档。

这份 ZIP 是生成时工作区的完整快照，优先级高于当时 GitHub `main` 分支的内容；如果工作区存在尚未提交的网页改动，GitHub 可能暂时落后。解压后请把本包作为当前最新版保存，并在完成检查后初始化 Git 继续维护。

## 在另一台电脑启动

要求 Python 3.10+（推荐 3.12）和 Git；Windows 可直接双击 `启动 IssueGate.cmd`，开发环境可执行：

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
# 编辑 .env，填写 DEEPSEEK_API_KEY；GITHUB_TOKEN 可选
.venv\Scripts\python.exe -m uvicorn issuegate.api:app --host 0.0.0.0 --port 8000
```

浏览器打开 `http://127.0.0.1:8000/`。如果只想查看静态 Portfolio：

```powershell
python -m http.server 4173 --directory portfolio
```

解压后先验证文件没有损坏：

```powershell
python scripts\verify_source_backup.py .
```

如果需要重新构建 Windows 桌面客户端，在仓库根目录安装桌面依赖后执行：

```powershell
.venv\Scripts\python.exe -m pip install -r requirements.txt -r 软件客户端\requirements-desktop.txt
Set-Location 软件客户端
..\.venv\Scripts\python.exe build.py
```

生成的便携版位于 `软件客户端\dist\IssueGate Desktop\`；构建时需要 Windows 10/11 x64 和 WebView2 Runtime。桌面客户端的源码、UI、资源、测试和构建脚本都已纳入本备份，已编译的发行目录按源码重新生成。

## BGE-M3 与语义分析

默认 `ISSUEGATE_EMBEDDING=local`，首次运行会从 Hugging Face 下载约 2.2 GB 的 `BAAI/bge-m3` 权重到运行数据目录，等待 `GET /api/embedding-status` 返回 `ready`。没有模型或依赖时服务会安全降级到词法检索；设置 `ISSUEGATE_EMBEDDING=none` 可明确只用 BM25。模型权重、密钥、数据库和日志均不打包。

## Docker / Render

```powershell
docker build -t issuegate:latest .
docker run -d --name issuegate --restart unless-stopped `
  --env-file .env -e PORT=8000 -v issuegate-data:/var/data `
  -p 8000:8000 issuegate:latest
```

Render 使用根目录 `render.yaml`，健康检查为 `/api/health`。将 `DEEPSEEK_API_KEY`、`GITHUB_TOKEN` 配置为平台 Secret，并为 `/var/data` 挂载持久磁盘。

## 更新与完整校验

优先从 Git 更新：

```powershell
git clone https://github.com/liushiyu1010-dot/IssueGate.git
git pull
```

更新后重新安装依赖并运行 `python -m pytest tests -q`；Node 页面契约测试见 `tests/*.cjs`。维护、部署、数据迁移和故障排查见 `docs/MAINTENANCE.md`、`docs/DEPLOYMENT_CHECKLIST.md` 与 `docs/SOURCE_BACKUP.md`。`CHECKSUMS.sha256` 可用于确认备份内容未被改动。
