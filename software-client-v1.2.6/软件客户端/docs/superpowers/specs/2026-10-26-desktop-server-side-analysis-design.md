# 桌面端服务器托管在线分析设计

## 目标

IssueGate Windows 客户端通过 `https://issuegate.eu.cc` 执行在线分析。GitHub 和 DeepSeek 凭据只保存在服务器。客户端发送 Issue URL 和可选模型，收到经过校验的分析结果后保存到当前 Windows 用户的本机 SQLite 历史记录。

## 方案

WebView 仍只访问本机 loopback API，避免浏览器跨域访问。桌面 API 新增固定上游的代理端点，目标域名硬编码为 `https://issuegate.eu.cc`，不接受客户端提供的目标地址。代理仅转发允许的 Issue URL 与模型字段，不转发本地密钥、GitHub token、环境变量或其他请求头。

健康、模型目录和 BGE-M3 状态从生产服务读取。分析代理验证返回对象为 `AnalysisResult`，通过本地 `ReviewStore` 保存以生成本机 ID 与人工审核记录。UI 继续用本机 SQLite 展示、查看、删除和导出记录。

## 错误与安全

- 远端连接失败、超时、非成功 HTTP 状态或响应格式无效时，本机代理返回可读错误。
- 远端失败时不调用原来的本地 GitHub/DeepSeek 分析路由，也不尝试匿名访问 GitHub。
- 分析 POST 使用已有的同源来源检查；固定上游 HTTPS URL 与允许字段清单降低请求被滥用或泄漏凭据的风险。
- 客户端设置页展示服务器连接与 BGE-M3 状态，不再要求用户输入 API Key，也不提供客户端侧模型密钥保存或语义模型下载入口。

## 验收

- API 测试证明请求只包含 Issue URL 与可选模型，始终发往固定 HTTPS 上游，并且不携带任意令牌。
- 成功响应在本机 SQLite 中出现，可由现有列表与导出端点读取。
- 超时、上游失败和非法响应均失败关闭。
- 客户端 UI 契约测试证明分析不要求本机密钥、连接状态来自服务器、设置页不暴露 API Key 表单。
- 客户端测试通过，Windows 发行目录构建和发行审计通过，包中不含 API 凭据。
