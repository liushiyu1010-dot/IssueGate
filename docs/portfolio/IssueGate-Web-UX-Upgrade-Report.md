# IssueGate Web UX Upgrade Report

日期：2026-09-17。范围：Web 展示层升级，保留现有 V5 核心能力。

本地预览：<http://127.0.0.1:4173/#demo>

## 交付与验收

| 项目 | 实现 / 验证结果 |
|---|---|
| 1. 修改页面 | 重构在线分析页；调整首页 CTA、导航和共享视觉样式。修改 `portfolio/index.html`、`styles.css`、`app.js`，新增纯展示 helper `presentation.js`。`config.js` 无需修改，后端地址仍为 8000。 |
| 2. 视觉布局 | 最大宽度由 1180 改为 1480px，桌面 40px 内边距，正文 16px、主要辅助文字 13–14px、页面标题 32px、结果标题 24px。结果卡横跨顶部，下方 38% / 62% 双栏；窄屏改为单栏。 |
| 3. Live 主入口 | 在线分析默认进入 Live；URL 输入和开始分析按钮占据主区域。Replay 为右侧次级入口，首页第一 CTA 为“分析 GitHub Issue”。当前导航有背景和下划线高亮。 |
| 4. 实际模型 | 当前账号 `/api/models` 返回 `source=remote`、`llm_enabled=true`，模型为 `deepseek-flash`（DeepSeek Flash）和 `deepseek-v4-pro`（DeepSeek V4 Pro）。真实分析验收使用 Flash；未宣称 Pro 已做完整推理验收。 |
| 5. Model Selector 映射 | 完全使用现有模型目录的 `id` 作为 option value，原样提交 `AnalysisRequest.model`。默认值取 `default_model`。不在前端创造 alias。目录不可用时只显示后端默认配置；回退目录明确标注账号可用性未验证。 |
| 6. Suggested Reply 生成 | 纯前端 route-aware 模板，使用最终 route、missing_information、next_action、warnings 和真实 Evidence。开发路径必须匹配 code Evidence 的 ID、path 和可用的 commit 信息；文档只选已引用来源；可能相关 Issue 必须关联匹配 URL 的 Evidence。 |
| 7. 额外 LLM 请求 | 建议回复、语言切换、编辑和复制均不调用模型，也不重新调用分析接口。 |
| 8. 中文 / English | 两套确定性模板均通过真实返回结果和自动测试。默认中文。英文模板保留任意后端事实文本的原始语言并明确标注 source wording，不伪装成自动翻译。各语言编辑稿在切换时保留。 |
| 9. Copy | 可编辑 textarea，复制当前编辑内容；成功显示“✓ 已复制”，约 1.8 秒恢复。Clipboard API 被拒绝时尝试浏览器复制，仍失败则选中文本并提示 Ctrl+C / ⌘C。实际剪贴板内容已核验，测试适配 Windows CRLF 换行。 |
| 10. Evidence | 全部 / Current Issue / Comments / Docs / Source Code / Historical Issues 分类、数量统计、来源链接、3 行摘要和展开详情；Evidence 区域限定滚动高度，保留完整返回摘要，不再截掉后续内容。Tabs 支持方向键。 |
| 11. Guardrail | 展示建议→约束→准入流程，保留 5 项字段检查与最终结果。普通缺口使用 amber / gray。API 的 decision 已经经过 Guardrail，原始模型建议未单独返回，页面明确说明；检查项不冒充后端逐项执行日志。最终 APPROVED / BLOCKED 根据最终 route 展示。 |
| 12. Loading / Error | 非 streaming 接口只展示等待提示和流程说明，不伪造实时完成。每次分析先清空旧状态；失败只显示错误与重试/Replay 入口。运行时禁用重复提交，模式切换中止等待并屏蔽迟到响应。 |
| 13. 默认假结果 | 已移除。初始、offline、loading、error 都不展示默认 BLOCKED / needs_info；缺失布尔字段为“未返回”，不默认为通过或失败。 |
| 14. 屏幕验收 | Chromium 实际检查 1440、1600、1920，以及 1366、1024、390px，无横向溢出。桌面三档截图已视觉复查，正文 16px，Evidence 有限高度，回复卡可找到、编辑与复制。 |
| 15. Agent | 未修改 Agent、Prompt、RAG、Hybrid Retrieval、BM25、Embedding、Threshold 或 Guardrail rules。 |
| 16. Benchmark | 未修改或运行 Benchmark / Human Gold。191 个受保护文件哈希一致；评测页面 HTML 内容与修改前逐字一致，Final Metrics 不变。 |
| 17. GitHub writeback / secret | 未增加 GitHub 写回、自动评论或 mutation API。前端唯一 POST 是既有 `/api/analyze`；不提交 github_token。对前端、验收输出等扫描本地凭据值，匹配数 0。 |
| 18. 真实 Live Issue | `https://github.com/langchain-ai/langgraph/issues/8866` 经浏览器 URL-only 表单提交。最新完整验收 HTTP 200，`analysis_mode=deepseek`、`model_used=deepseek-flash`，11 条 Evidence，最终 `needs_info` / BLOCKED，真实请求 wall-clock 约 47.3 秒（页面 47.2s）。这不是模型内部 latency。 |

## 验证记录

- `node --test tests/portfolio_presentation.cjs`：8/8 通过。覆盖缺失字段、相关候选证据匹配、代码路径 grounding、引用文档、安全链接和中英文模板。
- `node tests/portfolio_browser.cjs`：通过。覆盖模型 ID 传参、loading、清理旧结果、HTTP 错误、跨模式迟到响应、5 个 Replay、Tab / 展开、编辑稿、真实剪贴板与失败降级、offline、导航及六种宽度。此脚本的 API 响应是明确标注的回归测试数据，不是 Benchmark。
- `node tests/portfolio_live.cjs`：真实请求通过；Evidence 分类、详情、中文 / English 回复、复制和三档桌面宽度通过，浏览器脚本错误 0。
- 独立代码复核发现 fetch-only 的 trace 曾被误认为完成规划与检索；已先复现测试失败，再修正。规划完成需有成功的规划模型调用记录，检索完成需有实际检索工具记录。复核后的浏览器回归通过。
- JavaScript 语法检查通过。

测试脚本使用现有 Node 依赖中的 Playwright 与本机 Chrome。`NODE_PATH` 需指向现有依赖目录；没有安装新的项目运行依赖。

## 证据文件

位于 `artifacts/ux-upgrade/`：

- `live-model-catalog.json`：真实账号模型目录。
- `live-result.json`、`live-verification.json`：真实 Live 返回与验收摘要。
- `reply-zh.txt`、`reply-en.txt`：由真实结果生成的两种语言模板。
- `browser-regression.json`、`integrity-verification.json`：交互/布局结果与受保护文件核验。
- `live-loading.png`、`live-1440.png`、`live-1600.png`、`live-1920.png`：真实在线请求时捕获的页面。
- `final-layout-1440.png`、`final-layout-1600.png`、`final-layout-1920.png`：最终代码使用留存的真实返回结果做布局复查；图中明确标注“留存结果”，未额外调用 Agent。
- `reply-detail-*.png`：实际滚动到建议回复区域后捕获的细节，用于核对字体和可编辑内容。Chrome 对视口外 textarea 的整页截图偶有延迟绘制，滚动到卡片后内容正常。
- `*.before`、`protected-baseline.json`：修改前 Portfolio 备份和受保护文件哈希。

## 本机运行配置说明

现有模型目录只读取进程环境变量，而分析服务也能读取仓库外的本地凭据文件。因此直接启动旧进程时曾出现“目录报告 LLM 未启用，分析却可读取本地凭据”的差异。本次仅重启已确认的 IssueGate 8000 后端，在进程内加载已有凭据后启动；未修改任何后端代码或凭据文件。Frontend 运行于 4173。

以后重启时，应沿用项目现有模型启动流程，或用以下方式让现有凭据进入进程环境（不会打印密钥）：

```powershell
@'
import os
from issuegate.secrets import deepseek_api_key, github_token
key = deepseek_api_key()
if key:
    os.environ['DEEPSEEK_API_KEY'] = key
token = github_token()
if token:
    os.environ['GITHUB_TOKEN'] = token
import uvicorn
uvicorn.run('issuegate.api:app', host='127.0.0.1', port=8000)
'@ | .\.venv\Scripts\python.exe -
```

GitHub 导航保留现有配置机制；仓库地址仍未配置，不虚构远程仓库链接。英文模板保留源事实原文、未返回原始模型建议、模型目录读取配置的差异均为明确披露的现有边界，不在本轮扩展核心能力。

LIVE PRODUCT UX = READY

SUGGESTED REPLY = READY

MODEL SELECTOR = READY
