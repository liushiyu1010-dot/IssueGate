# 桌面端服务器托管在线分析实施计划

> **For agentic workers:** 按任务逐步实现并在每个任务后运行指定验证。所有源码、测试和构建产物均限制在 `软件客户端/`。

**Goal:** 让桌面客户端安全地复用 `issuegate.eu.cc` 的服务端 GitHub/DeepSeek 配置，并将分析结果留存在本机。

**Architecture:** WebView 继续访问 loopback API。`desktop/local_api.py` 新增固定目标的远端代理端点，白名单转发 Issue URL 和模型；合法的远端 `AnalysisResult` 由本机 `ReviewStore` 保存。UI 从代理读取健康状态、模型和 BGE-M3 状态，并移除本地模型 Key 门禁与输入流程。

**Tech Stack:** Python、FastAPI、httpx、Pydantic、SQLite、原生 JavaScript、pytest、Node.js UI 合同测试、PyInstaller。

---

### Task 1: 固定目标远端代理及本地持久化

**Files:**
- Modify: `软件客户端/tests/test_local_api.py`
- Modify: `软件客户端/desktop/local_api.py`
- Modify: `软件客户端/desktop/app.py`

- [x] 先在 `test_local_api.py` 添加 RED 测试：注入 `httpx.MockTransport`，调用桌面远端分析端点，检查请求 URL 固定为 `https://issuegate.eu.cc/api/analyze`，JSON 仅含 `issue_url` 和 `model`，响应经过本地 SQLite 保存后能从列表和导出端点读回。
- [x] 运行远端分析测试，确认测试先因代理端点不存在失败，再在代理实现后通过。
- [x] 增加远端 health/models/embedding-status/analyze 代理；允许注入测试 transport，不允许配置上游 URL。分析请求验证同源、白名单字段、GitHub Issue URL 和模型字符串。使用 `httpx.AsyncClient` 调固定 HTTPS 上游。
- [x] 对上游超时返回 504、连接错误返回 503、非 2xx 返回 502，并以安全的通用文案报告无效响应；对成功分析响应调用 `AnalysisResult.model_validate()`，通过 `ReviewStore(get_database()).save_analysis()` 生成本机 ID。
- [x] 运行桌面 API 测试，确认代理成功与失败路径通过。

### Task 2: 远端失败关闭与凭据隔离测试

**Files:**
- Modify: `软件客户端/tests/test_local_api.py`
- Modify: `软件客户端/desktop/local_api.py`

- [x] 先加测试覆盖上游超时、连接失败、HTTP 错误和无效 `AnalysisResult`；每种都断言明确非 2xx 且本机历史数量不增加。
- [x] 添加请求白名单测试：额外 `github_token` 或其他未知字段被拒绝；检查上游请求头未包含 Authorization、GitHub Token 或 DeepSeek Key。
- [x] 运行远端失败路径测试，确认失败用例能识别缺失行为，再实现最小改动使测试通过。
- [x] 运行 `test_local_api.py`，确认本机记录、窗口桥接和诊断通过，本机凭据接口及通用分析路由已关闭。

### Task 3: UI 使用服务器分析服务

**Files:**
- Modify: `软件客户端/ui/api.js`
- Modify: `软件客户端/ui/app.js`
- Modify: `软件客户端/ui/pages/workbench.js`
- Modify: `软件客户端/ui/pages/settings.js`
- Modify: `软件客户端/tests/ui-contract.cjs`

- [x] 先修改 UI 合同测试，断言分析前只检查远端服务可用、客户端没有 API Key 输入与配置门禁、模型及 BGE 状态来自服务器、分析经本机代理并保留本机记录能力；确认测试先失败后通过。
- [x] 在 `ui/api.js` 将 health/models/embedding/analyze 请求映射到 `/api/desktop/remote/*`，继续使用本机 loopback API；不再向 UI 暴露模型 Key 保存、清除或本地模型准备动作。
- [x] 在 `ui/app.js` 移除 `keyConfigured` 分析门禁与 Key 保存/删除/连接测试流程；保留本机诊断、窗口偏好、历史和分析取消行为。将连接失败和模型目录错误作为分析不可用状态。
- [x] 在 `workbench.js` 将连接文案改为 IssueGate 在线服务，分析按钮只依赖有效 Issue URL、远端服务 ready 和未处于分析中；说明分析服务由服务器管理，结果保存在本机。
- [x] 在 `settings.js` 把连接面板改为服务器连接和模型选择说明，将 BGE-M3 状态明确显示为服务端状态，移除 API Key 表单和本机准备按钮；更新安全说明与诊断标签。
- [x] 运行 UI 契约测试和设置测试，确认服务端状态、密钥隔离与页面合同通过。

### Task 4: 客户端全量测试与 Windows 发行构建

**Files:**
- Modify: `软件客户端/build.py`（仅当发行 README 中关于在线分析需要用户 Key 的说明仍存在）
- Generate: `软件客户端/dist/` 下的新发行目录与 ZIP

- [x] 更新发行 README 文案，明确在线分析需要互联网、使用 `issuegate.eu.cc` 服务器配置，API Key 不保存在客户端；保留 BGE-M3 内置资源说明，并将新客户端版本升为 `1.2.2`。
- [x] 运行 `python -m pytest tests -q`（123 项通过）和 UI / 设置契约测试（45 项、16 项通过）。
- [x] 在 Windows x64 使用客户端本地运行时构建 `dist/IssueGate Desktop v1.2.2`；发行目录、ZIP 和临时文件均位于客户端目录内。
- [x] 运行 `build.py --verify "dist/IssueGate Desktop v1.2.2"`，检查包内 UI、BGE-M3 资源、Python 模块归档与凭据扫描；发行目录和 ZIP 审计通过。

## 验证清单

- `python -m pytest tests/test_local_api.py -q`：17 项通过
- `node tests/ui-contract.cjs`：45 项通过
- `node tests/settings-contract.cjs`：16 项通过
- `python -m pytest tests -q`：123 项通过
- Windows x64 客户端发行构建与 `build.py --verify` 的发行审计：通过

**Next skill:** `$superpower-executing-plans`（本次直接在当前会话内执行）。
