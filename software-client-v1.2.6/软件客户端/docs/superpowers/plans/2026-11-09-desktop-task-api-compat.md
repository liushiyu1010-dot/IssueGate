# 桌面端后台任务 API 兼容实施计划

> **For agentic workers:** 按步骤执行本计划；所有新建、修改和生成文件均位于 `软件客户端/`。保留 V1.2.2 原发行目录。

**Goal:** 从 V1.2.2 源码构建独立的 V1.2.5，使桌面代理通过生产服务任务 API 完成在线分析。

**Architecture:** 本地桌面 API 固定请求 `https://issuegate.eu.cc`：提交幂等任务、轮询状态、断连时取消任务，再校验 DeepSeek 与 BGE-M3 执行证明并保存本机记录。网页、UI 和生产后端均不改。

**Tech Stack:** Python 3.12、FastAPI、httpx、pytest、PyInstaller、PowerShell。

---

### Task 1: 建立干净的 V1.2.2 源码副本

**Files:**
- Read: `软件客户端/dist/IssueGate-Client-Source-v1.2.2.zip`
- Create: `软件客户端/.build-v1.2.5/source/` 下的 V1.2.2 源码树

- [ ] 解压到客户端目录内的新暂存路径，核验代理仍请求 `/api/analyze`，并确认版本号为 1.2.2。
- [ ] 校验 V1.2.2 原发行目录清单文件的 SHA-256 在操作前后不变。

### Task 2: 为任务 API 兼容补充测试和代理实现

**Files:**
- Modify: `软件客户端/.build-v1.2.5/source/软件客户端/tests/test_local_api.py`
- Modify: `软件客户端/.build-v1.2.5/source/软件客户端/desktop/local_api.py`

- [ ] 增加成功路径测试：创建请求含幂等键且 JSON 只含 `issue_url`、`model`；任务返回排队后轮询到成功；结果通过模型、Issue 身份、DeepSeek 两阶段与 BGE-M3 证明校验后写入本地记录。
- [ ] 增加失败路径测试：创建/轮询错误、任务失败、取消、缺少证明或 Issue 不匹配均返回失败且不增加本地历史。
- [ ] 先运行上述新测试确认任务 API 路径失败，再将代理改为创建/轮询/取消任务；上游超时预算不超过 180 秒，并保持上游固定 HTTPS 地址与凭据隔离。
- [ ] 运行 `python -m pytest tests/test_local_api.py -q`。

### Task 3: 标记 V1.2.5 并构建

**Files:**
- Modify: `软件客户端/.build-v1.2.5/source/软件客户端/build.py`
- Generate: `软件客户端/dist/IssueGate Desktop v1.2.5/`
- Generate: `软件客户端/dist/IssueGate Desktop v1.2.5.zip`

- [ ] 将发行版本号与 README 标题更新到 1.2.5，说明桌面分析通过服务端后台任务 API 执行。
- [ ] 复用客户端目录中与清单 SHA-256 匹配的 BGE-M3 ONNX 权重，在 Windows x64 构建完整发行包。
- [ ] 运行 `build.py --verify`，再运行 `build.py` 的 ZIP 完整性审计。

### Task 4: 发布前验证与服务器静态分发

**Files:**
- Read: `软件客户端/dist/IssueGate Desktop v1.2.5/release-manifest.json`
- Optional remote create-only write: 已核实的服务器静态下载目录中的 V1.2.5 EXE 与 ZIP

- [ ] 检查发行清单版本、EXE SHA-256、文件大小和 UI 资源；再次确认 V1.2.2 发行目录未变化。
- [ ] 用无效 Issue URL 对生产 `/api/analysis-tasks` 做不触发实际分析的协议检查，并确认 `/api/health`、`/api/models` 正常。
- [ ] 若 SSH 安全凭据可用且静态目录明确，则只新增 V1.2.5 文件，不读取 `/opt/issuegate/.env`，不覆盖 V1.2.4 或网站下载元数据。
- [ ] 若 SSH 不可用，保留完整本地发行包并报告服务器上传受阻原因。
