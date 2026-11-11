# IssueGate Windows 发布包

在 Windows 开发机上，先确认项目 `.venv` 已安装依赖，然后从项目根目录执行：

```powershell
.venv\Scripts\python.exe scripts\build_release.py `
  --output dist\IssueGate `
  --archive dist\IssueGate-Windows-x64.zip
```

构建器会从 `.venv\pyvenv.cfg` 指向的基础 CPython 运行时和 `.venv\Lib\site-packages` 组装 `runtime\python`，并用当前环境可用的 PyInstaller 生成真正的 `IssueGate.exe`。如果当前环境没有 PyInstaller，构建会明确失败，不会生成看似可运行的占位文件。

最终 ZIP 解压后直接双击 `IssueGate.exe` 或 `启动 IssueGate.cmd` 即可使用。启动器先显示界面，再自动启动本机服务并打开浏览器；服务启动失败时仍可在窗口中重试。用户不需要另外安装 Python、pip、Node.js 或 Git。在线分析需要用户在启动器中输入 DeepSeek Key；Key 不会写入发布包。

默认发布包不包含本机模型缓存、数据库、测试、缓存和凭据。首次使用在线分析时，模型可能按应用运行环境下载；“只看真实案例”回放模式无需模型或网络。发布前应检查 `manifest.json` 中的文件清单和 SHA-256。
