# IssueGate Windows 桌面客户端实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking via update_plan.

**Goal:** 在 `软件客户端` 中实现可运行的 IssueGate Windows 桌面客户端，提供 13 个真实交互页面、独立悬浮助手，并复用现有本地 FastAPI 分析服务。

**Architecture:** 使用 PyWebView 承载本地 HTML/CSS/JavaScript 界面，由同一个 Python 进程启动现有 FastAPI、挂载桌面页面并提供少量仅本机的记录/密钥/窗口接口。主窗口与助手窗口通过同源 `BroadcastChannel` 和本地持久化共享任务、偏好、收藏与备注；分析与快照继续使用现有 API/SQLite。使用项目已有的 Python 3.12 虚拟环境和 PyInstaller 生成 Windows 发行目录。

**Tech Stack:** Python 3.12、FastAPI/Uvicorn、PyWebView/WebView2、原生 HTML/CSS/JavaScript、SQLite、PyInstaller、Playwright 浏览器验证。

---

### Task 1: 客户端工程骨架与设计资源

**Files:**
- Create: `software-client/README.md`
- Create: `software-client/requirements-desktop.txt`
- Create: `software-client/assets/` (复制 13 页资产包中的 Page_Assets PNG/WebP 与清单)
- Create: `software-client/ui/index.html`
- Create: `software-client/ui/styles.css`
- Create: `software-client/ui/app.js`
- Test: `software-client/tests/test_assets.py`

- [x] 确认设计资产清单里的 13 个主图和备用图均存在、格式可读，并记录页面编号映射。
- [x] 只复制运行时需要的 14 个 PNG/WebP 与素材清单，不把整页参考截图或生成提示词打入 EXE。
- [x] 建立无构建步骤的本地 UI，使用清单相对路径加载图片，应用统一暖白/紫灰 tokens。
- [x] 运行资产测试，确认每个页面引用的图片均在发行资源目录且路径没有开发机绝对地址。

### Task 2: 桌面宿主、服务启动与安全本地接口

**Files:**
- Create: `software-client/desktop/app.py`
- Create: `software-client/desktop/local_api.py`
- Create: `software-client/desktop/window_manager.py`
- Create: `software-client/desktop/entry.py`
- Test: `software-client/tests/test_local_api.py`
- Test: `software-client/tests/test_window_contract.py`

- [x] 先测试同一 Python 进程能否挂载客户端静态资源、启动现有 FastAPI，并把主界面路由放在现有根静态站点路由之前。
- [x] 实现桌面宿主启动检查：将 `ISSUEGATE_ENV` 设为本地模式、从现有 DPAPI 密钥库读取 Key、在回环接口启动 Uvicorn，然后打开 PyWebView 主窗口。
- [x] 增加本机分析快照列表/删除/导出、密钥保存/清除与诊断信息接口；所有响应不得回传 Key，删除必须带分析 ID 且前端二次确认。
- [x] 实现主窗口与 440×660 助手窗口的显示/隐藏/聚焦、置顶、位置保存、托盘、关闭隐藏、退出回收服务及 Ctrl+Shift+G 全局唤起。
- [x] 运行定向测试，确保接口只绑定 127.0.0.1、重复打开不产生第二个助手窗口、停止只回收本客户端创建的服务。

### Task 3: 共用应用壳与工作台/结果页

**Files:**
- Create: `software-client/ui/components.js`
- Create: `software-client/ui/store.js`
- Create: `software-client/ui/api.js`
- Create: `software-client/ui/pages/workbench.js`
- Create: `software-client/ui/pages/history.js`
- Create: `software-client/ui/pages/favorites.js`
- Create: `software-client/ui/pages/detail.js`
- Create: `software-client/ui/pages/usage.js`
- Modify: `software-client/ui/index.html`
- Modify: `software-client/ui/styles.css`
- Modify: `software-client/ui/app.js`
- Test: `software-client/tests/ui-contract.cjs`

- [x] 测试渲染入口、页面路由、共享 store 与真实 API 行为，再实现共用侧栏、标题栏、状态条、按钮、表单、徽标、空态、证据与确认对话框。
- [x] 实现工作台：URL 校验、快速/深度档位、模型读取、粘贴、在线分析、冻结示例与真实错误/进度状态；成功结果写入现有分析快照。
- [x] 实现记录、收藏、判断详情与用量页；记录来自后端 SQLite，收藏/备注为本机数据；未返回的 token/费用显示“未返回/未核算”。
- [x] 支持五类证据计数、E05/E06/E08 收藏联动、建议回复编辑/复制、快照 JSON 导出/导入与删除确认。
- [x] 在主窗口与助手窗口间同步 `taskId`、任务状态、收藏、备注、置顶及窗口偏好；读取剪贴板只由粘贴按钮触发。
- [x] 运行静态契约测试及无真实模型 Key 的浏览器测试。

### Task 4: 设置、帮助和悬浮助手页面

**Files:**
- Create: `software-client/ui/pages/settings.js`
- Create: `software-client/ui/pages/help.js`
- Create: `software-client/ui/pages/assistant.js`
- Modify: `software-client/ui/app.js`
- Modify: `software-client/ui/styles.css`
- Test: `software-client/tests/settings-contract.cjs`

- [x] 测试 5 个设置子页路由、保存/取消状态与真实状态显示，再实现模型连接、检索资源、本地数据、外观快捷键、更新诊断。
- [x] 模型与连接页通过本地安全接口存储 Key，并将“已配置”和“连接测试通过”分开显示；可用模型来自 `/api/models`。
- [x] 检索资源页读取 `/api/embedding-status`；没有下载/安装服务时显示明确缺口，不伪装下载进度。
- [x] 实现帮助页和第 12/13 页助手入口/预览；浮窗只展示摘要，查看详情聚焦主窗口同一快照而不重新分析。
- [x] 验证偏好、Key 状态与窗口状态重启后持久，密钥不写入 localStorage、快照、导出或日志。

### Task 5: Windows 打包与完整验收

**Files:**
- Create: `software-client/build.py`
- Create: `software-client/IssueGate Desktop.spec`
- Create: `software-client/启动 IssueGate 桌面版.cmd`
- Modify: `software-client/README.md`
- Test: `software-client/tests/test_release.py`
- Output: `software-client/dist/IssueGate Desktop/`

- [x] 写发行构建测试，断言包含启动 EXE、UI、14 个静态图片、后端所需资源且不含 `.env`、真实 Key、数据库、开发机路径与参考图。
- [x] 通过 PyInstaller 构建 PyWebView 客户端与完整发行目录，显式纳入 FastAPI、WebView2 加载器、UI 和 Page_Assets；为用户数据继续使用 `%LOCALAPPDATA%/IssueGate`。
- [x] 验证 x64 PE、发行资源与中文路径下的目录/ZIP 完整性；启动器以自身目录定位运行依赖。
- [ ] 原生窗口启动和关闭行为尚未验证：本机 Windows 应用控制策略拦截了生成的 EXE；没有绕过此策略。
- [x] 生成并检查 13 页实际截图和发布清单；客户端测试 25/25、页面契约 14/14、后端/API 定向测试 60/60 通过。

## Validation Commands

- `python -m pytest software-client/tests -q`
- `node software-client/tests/ui-contract.cjs`
- `node software-client/tests/settings-contract.cjs`
- `python software-client/build.py --output software-client/dist/IssueGate-Desktop`
- `git diff --check -- software-client`

## Explicit Gaps

- 现有 API 未返回模型 token usage，因此费用页不得计算金额。
- 现有 API 未提供 BGE-M3 下载/安装管理接口，检索设置页只能反映实际 embedding 状态。
- 公网服务尚未部署；客户端本轮只连接本机服务，不修改或部署服务器。
