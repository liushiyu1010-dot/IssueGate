# IssueGate 工程迁移包实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-subagents (recommended) or $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking via update_plan.

**Goal:** 从当前工作区生成可在另一台 Windows 笔记本恢复、维护、构建和部署 IssueGate 的完整迁移包，并保留可发布的网站与客户端成品。

**Architecture:** 迁移包以当前工作区快照为源，不依赖 Git 提交状态；生产网站采用 FastAPI 托管 `portfolio/` 的同源组合部署，客户端保留已验证的单文件 EXE 及发布元数据。真实凭据和 SQLite 运行数据单独排除，使用示例配置和一致性备份脚本恢复。

**Tech Stack:** Python 3.10+（推荐 3.12）、FastAPI/Uvicorn、SQLite、sentence-transformers/BGE-M3、PyInstaller、PowerShell、Windows ZIP、Git。

---

### Task 1: 复核实际发布物和下载入口

**Files:**
- Read: `软件客户端/dist/IssueGate-Desktop-v1.2.0-windows-x64.exe`
- Read: `软件客户端/dist/IssueGate-Desktop-v1.2.0-windows-x64.json`
- Read: `portfolio/downloads/*`
- Read: `portfolio/download.js`, `portfolio/config.js`, `portfolio/index.html`

- [ ] 读取当前 EXE 字节数和 SHA-256，并与 sidecar 元数据逐字段比较。
- [ ] 解析下载页面实际 href，确认请求返回 `application/octet-stream` 或 EXE 文件签名而不是 HTML，并记录旧版本副本。
- [ ] 检查单文件 EXE 与目录发布物的依赖关系，明确普通用户交付目录。

### Task 2: 生成网站生产发布物

**Files:**
- Create: `artifacts/migration-<timestamp>/website-release/`
- Read: `issuegate/api.py`, `portfolio/`, `Dockerfile`, `render.yaml`

- [ ] 按现有 FastAPI 入口复制生产所需网页静态资源和后端源码，不改动现有设计文件。
- [ ] 运行 Python 编译检查和健康接口检查，记录环境变量缺项但不写入真实值。
- [ ] 生成发布清单和 SHA-256 清单。

### Task 3: 生成 Windows 维护脚本和中文文档

**Files:**
- Create: `scripts/migration/Check-Environment.ps1`
- Create: `scripts/migration/Install-Dependencies.ps1`
- Create: `scripts/migration/Build-Website.ps1`
- Create: `scripts/migration/Build-Client.ps1`
- Create: `scripts/migration/Start-Website.ps1`
- Create: `scripts/migration/Stop-Website.ps1`
- Create: `scripts/migration/Backup-Data.ps1`
- Create: `scripts/migration/Restore-Data.ps1`
- Create: `scripts/migration/Package-Migration.ps1`
- Create: `docs/迁移与部署快速开始.md`
- Create: `docs/Windows部署维护说明.md`
- Create: `docs/验证报告-2026-10-22.md`
- Create: `.env.migration.example`

- [ ] 所有脚本以自身目录定位项目根，支持中文和空格路径，错误时输出原因并返回非零代码。
- [ ] 依赖安装使用锁文件和虚拟环境，不复制原电脑环境；启动脚本提供 PID、健康检查和日志路径。
- [ ] SQLite 备份使用 `VACUUM INTO` 或 SQLite 在线备份 API，恢复前做路径和完整性检查。
- [ ] 打包脚本排除缓存、旧 ZIP、数据库、模型权重和真实凭据，避免递归把输出 ZIP 放入自身。
- [ ] 文档记录公网隧道、域名、开机自启、更新、回滚和笔记本验证事项。

### Task 4: 创建迁移包和独立验证目录

**Files:**
- Create: `artifacts/IssueGate-Migration-<date>.zip`
- Create: `artifacts/IssueGate-Migration-<date>-SHA256.txt`
- Create: `artifacts/verification/<date>/`

- [ ] 将当前工作区有效未提交修改和未跟踪资源按白名单复制到临时包目录。
- [ ] 纳入网页生产发布物、客户端 EXE/必要发布目录、依赖清单、锁文件、配置示例、脚本和文档；不纳入真实凭据或个人数据库。
- [ ] 在新的临时目录解压 ZIP，校验内部 `CHECKSUMS.sha256`，运行编译检查、网站健康检查、下载响应和 EXE 哈希检查。
- [ ] 记录可验证结果与需要在另一台 Windows 笔记本完成的项目，最后输出 ZIP 路径、大小和 SHA-256。

### Verification

- `python -m compileall issuegate launcher scripts`
- `python -m pytest tests/test_deployment_config.py tests/test_production_p0.py -q`
- `python -m http.server` 或 FastAPI 本地启动后的页面/API/下载请求检查
- `Get-FileHash` 与 `CHECKSUMS.sha256` 全量比较
- 解压目录独立运行检查，不引用原工程路径

