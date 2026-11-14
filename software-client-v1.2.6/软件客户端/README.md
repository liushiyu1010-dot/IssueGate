# IssueGate Windows 桌面客户端

客户端用 PyWebView 承载本地 HTML/CSS/JavaScript 界面，并在同一个进程启动现有 FastAPI 分析服务。主窗口和 440×660 悬浮助手共享任务状态、快照、收藏、备注与窗口偏好。

## 开发环境与启动

源码需要 Windows 10/11 x64、Python 3.12 和 Node.js 18 或更新版本（用于运行契约测试）。生成并运行客户端安装包还需要 Microsoft Edge WebView2 Runtime。

在仓库根目录或解压后的源码包根目录创建虚拟环境并安装锁定依赖：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r "软件客户端\requirements-lock.txt"
.\.venv\Scripts\python.exe -m pip install -r "软件客户端\requirements-desktop.txt"
Set-Location "软件客户端"
..\.venv\Scripts\python.exe -m desktop.entry
```

静态页面预览时，在客户端目录启动标准库服务器，再打开 `http://127.0.0.1:8000/ui/`。此入口只显示 UI，分析 API 状态会显示不可用，图片仍从同目录的 `/assets/` 加载；它不提供原生窗口控制。

```powershell
Set-Location "软件客户端"
..\.venv\Scripts\python.exe -m http.server 8000 --bind 127.0.0.1
```

## 生成 Windows 客户端

### 单文件 EXE（普通用户下载）

在客户端目录构建下载后可直接运行的 EXE：

```powershell
Set-Location "软件客户端"
..\.venv\Scripts\python.exe build.py --single-file
```

当前正式单文件版本为 v1.2.6，生成 `dist\IssueGate-Desktop-v1.2.6-windows-x64.exe` 和同名 `.json` 元数据。

用户在 Windows 10/11 64位系统下载后双击 EXE，无需安装 Python 或手动解压；启动时自动展开内置依赖，请稍候。系统需有 Microsoft Edge WebView2 Runtime。在线分析需联网并访问 `https://issuegate.eu.cc`；GitHub 令牌与 DeepSeek API Key 留在服务器，客户端不保存或携带 API Key。

v1.2.6 单文件客户端不携带 BGE-M3 权重，也不在本机下载模型。客户端通过后台任务 API 将在线分析请求交给 `https://issuegate.eu.cc`；BM25、BGE-M3 和 DeepSeek 分析均由服务器处理。EXE 不保存或携带服务器密钥。

当前 EXE 未使用 Authenticode 签名，SmartScreen 或组织的应用程序控制策略可能要求运行许可。单文件 EXE 仍需要系统安装 Microsoft Edge WebView2 Runtime，并需要联网访问 IssueGate 服务。

v1.2.6 面向普通用户的交付物是单文件 EXE。对应的 JSON 元数据记录文件名、字节数、SHA-256 和在线分析服务地址。

### 原文件夹版

在客户端目录构建便携版 EXE 文件夹和 ZIP：

```powershell
Set-Location "软件客户端"
..\.venv\Scripts\python.exe build.py --output "dist\IssueGate Desktop v1.2.6"
```

文件夹模式用于维护旧的本地语义发行方式，不属于 v1.2.6 官方单文件下载。普通用户请使用上方的单文件 EXE。

应用第一次启动后无需在客户端填写 API Key。在线分析只把 Issue 链接与模型选择交给 `issuegate.eu.cc`，分析结果、收藏、备注与偏好位于 `%LOCALAPPDATA%\IssueGate`。

文件夹模式可能需要本机模型缓存；v1.2.6 单文件模式不需要该缓存。线上 Issue 分析由 `issuegate.eu.cc` 执行，并使用服务器上的 BGE-M3 语义模块。在线分析需互联网连接，不需要用户在客户端配置模型密钥。

可通过环境变量 `ISSUEGATE_EMBEDDING=none` 或 `off` 显式关闭语义模型；打包启动钩子仅设置默认值，不覆盖用户配置。构建镜像源码时先设置 `ISSUEGATE_SOURCE_ROOT` 为包含 `issuegate/` 与 `launcher/` 的源码根目录；未设置时沿用仓库根目录。

## 页面与行为

- 主窗口包含工作台、分析记录、收藏夹、判断详情、用量与费用、五个设置子页、帮助中心及助手入口；悬浮助手展示当前共享任务摘要。
- 工作台在最大化时铺满可用内容宽度；普通窗口仍使用固定 1624px 画布，避免常规窗口大小改变时卡片与字体被缩放。
- 分析快照来自本机 SQLite；收藏、备注、导入快照和界面偏好保存在当前 Windows 用户的数据目录。
- “快速 / 深度”是本次操作的客户端标记；当前服务端分析任务不接受分析深度参数，界面会明示选择不改变服务端分析策略。
- 在线分析通过服务端后台任务接口创建并轮询任务，避免长请求被网关提前中断；客户端只在收到并校验完整结果后保存本机记录，失败或取消时不会生成成功快照。
- 创建请求最多尝试 3 次，使用同一个幂等标识避免重复创建任务；连续 5 次读取进度失败后停止等待并请求取消。创建响应丢失时仍可按幂等标识取消。
- 保存结果前核对所选 DeepSeek 模型的检索规划、分析合成成功记录，以及 BGE-M3 实际查询记录；本地快照和导出保留语义查询次数、向量命中次数和耗时。
- 客户端连接状态来自 IssueGate 在线服务的健康、模型目录和 BGE-M3 状态接口；不可用时会停止在线分析并显示错误，不会退回匿名 GitHub 请求。
- 用量或费率未由 API 返回时，显示“未返回 / 未核算”。
- BGE-M3 模型由在线服务端提供；当前没有客户端自动更新，帮助回复只供编辑和复制。

## 验证

```powershell
Set-Location "软件客户端"
..\.venv\Scripts\python.exe -m pytest tests -q
node tests\ui-contract.cjs
node tests\settings-contract.cjs
..\.venv\Scripts\python.exe build.py --single-file --verify "dist\IssueGate-Desktop-v1.2.6-windows-x64.exe"
```

文件夹发行包的详细要求和限制写在包内 `README.txt`。当前 EXE 未使用 Authenticode 签名证书，SmartScreen 或组织的应用程序控制策略可能拦截它；客户端不会绕过设备策略。

在线功能验收需确认：客户端能读取服务端健康状态和模型目录、创建并轮询分析任务、收到完整的 DeepSeek 与 BGE-M3 查询记录后保存结果。模型权重只需部署在服务器，桌面 EXE 不需要下载或携带模型。

## 源码包

源码包供开发与维护使用，需自行构建，不是普通用户的下载入口；普通用户应下载上述单文件 EXE。

`package_source.py` 会在客户端目录生成带 SHA-256 和实际文件大小的源码 ZIP 与 JSON sidecar。ZIP 根目录保留 `issuegate/`、`launcher/`、`软件客户端/` 和根依赖清单，解压后可继续运行测试并按原路径构建。默认优先使用 `semantic-release/source/issuegate/` 中的发行源码；也可通过 `ISSUEGATE_SOURCE_ROOT` 指定源码根目录。包内同时保留可构建的 `软件客户端/semantic-release/source/` 运行源码树和桌面 API 所需的 portfolio 占位页，不包含完整网站作品集、模板源包、截图或生成产物。

客户端源码 ZIP 不含 BGE-M3 权重，因为 v1.2.6 单文件客户端通过在线任务 API 使用服务器模型。另一台 Windows 电脑可按本文件中的锁定依赖安装步骤运行契约测试，并使用 `build.py --single-file` 重建在线客户端；构建无需下载模型权重。运行客户端仍需 WebView2 Runtime 和网络连接。

不传 `--output` 时，默认生成 `IssueGate-Client-Source-v<APP_VERSION>.zip` 及同名 `.json` sidecar；当前发行版本为 `1.2.6`。也可以通过 `--output` 指定客户端目录内的其他 `.zip` 路径。打包器会只收录显式列出的源码和运行资源，不会把上一次 ZIP 或 sidecar 再次打进新包。

修改 `requirements.txt`、`requirements-desktop.txt` 或 `requirements-dev.txt` 后，在客户端目录更新锁文件（需要先在开发虚拟环境中安装 `pip-tools`）：

```powershell
Set-Location "软件客户端"
..\.venv\Scripts\python.exe -m venv .source-lock-env
.source-lock-env\Scripts\python.exe -m pip install pip-tools
New-Item -ItemType Directory -Force .tmp-tests\pip-cache, .tmp-tests\pip-temp | Out-Null
$env:PIP_CACHE_DIR = (Resolve-Path .tmp-tests\pip-cache).Path
$env:TEMP = (Resolve-Path .tmp-tests\pip-temp).Path
$env:TMP = $env:TEMP
New-Item -ItemType Directory -Force .build | Out-Null
Push-Location .build
..\.source-lock-env\Scripts\python.exe -B -m piptools compile --resolver=backtracking --allow-unsafe --no-strip-extras --output-file ..\requirements-lock.txt ..\..\requirements.txt ..\requirements-desktop.txt ..\requirements-dev.txt
Pop-Location
```

重新发布源码 ZIP 时，在仓库根目录运行：

```powershell
Set-Location "软件客户端"
..\.venv\Scripts\python.exe package_source.py
```

源码 ZIP 不应替换网站的 EXE 下载配置。网站发布副本使用真实 EXE 的文件名、大小和 SHA-256，并递增 `download-release.js` 的 `?v=` 缓存标记。

在解压后的源码包根目录创建环境并安装锁定依赖：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r "软件客户端\requirements-lock.txt"
.\.venv\Scripts\python.exe -m pip install -r "软件客户端\requirements-desktop.txt"
Set-Location "软件客户端"
..\.venv\Scripts\python.exe -m pytest -p no:cacheprovider tests -q
node tests\ui-contract.cjs
node tests\settings-contract.cjs
..\.venv\Scripts\python.exe build.py --single-file
```

根目录的 `.env.example` 只含空白凭据占位值。复制为 `.env` 后再填写个人设置；不要把填有密钥的 `.env` 加入源码包或提交版本控制。
