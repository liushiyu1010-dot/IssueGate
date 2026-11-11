# IssueGate Portfolio Final Polish Report

验收日期：2026-09-18。基线为接管时 Claude 的实际文件。本轮完成视觉收尾与发布候选验收，未部署公开站点。

## 1. 接管状态

Live、Replay、模型目录、双语可编辑回复、Evidence tabs、Architecture Board 和 Project Story 均已存在。实际发现 Architecture / Story 样式被错误包含在 `max-width:760px` 内，导致桌面横向架构与 3×2 卡片失效。接管快照与修复前截图保存在 `artifacts/final-polish/`，未回退旧版本。

## 2. 本轮文件

| 文件 | 修改内容 |
| --- | --- |
| portfolio/styles.css | 修正媒体查询作用域，统一 tokens、宽度、字体、卡片与焦点样式，清理无用旧样式，修复锚点标题遮挡 |
| portfolio/index.html | 现有回复卡前移，运行状态收紧，Loading / Replay 标签调整，评测条宽度移至 CSS |
| portfolio/app.js | 单模型显示、空态、Live 错误重试、复制状态和异步返回保护 |
| tests/portfolio_release.cjs | 五页 × 六尺寸的真实浏览器布局验收及截图 |
| tests/portfolio_polish.cjs | 本轮边界行为验收，使用明确标识的合成 API 数据 |
| tests/portfolio_live.cjs | 允许单独指定 QA 输出目录，避免覆盖此前 Live 记录 |
| docs/superpowers/plans/2026-09-18-final-polish.md | 本轮实施与验收记录 |
| docs/portfolio/IssueGate-Portfolio-Final-Polish-Report.md | 本报告 |

`artifacts/final-polish/` 保存前后快照、浏览器截图、布局数据、真实 Live 结果及核验 JSON。既有浏览器测试也刷新了 `artifacts/ux-upgrade/` 的 QA 截图；这些不是冻结评测数据。

## 3. 仅做 polish 的部分

保留首页信息架构、Architecture Board、横向 Agent Core、Project Story 的 Hero / Snapshot / Problem / Hypothesis / 3×2 Evolution / Turning Point / Safety–Autonomy / Takeaway。Architecture 与 Project Story 的 section 标记和文字逐字不变，只调整视觉样式。

## 4. 修复的问题

- 桌面 Architecture 和 Story 丢失布局：修正 CSS 媒体查询作用域。
- 单模型看起来仍可切换：禁用选择并隐藏下拉箭头，保留正确提交值。
- 建议回复位置过低：移至结果摘要后左栏首位。
- 初次通过 hash 打开页面时标题被固定导航遮挡：修复滚动间距，浏览器断言滚动位置。
- Live 错误缺少直接重试入口：增加提交原表单的重试按钮，仅在 Live 模式显示，防止 Replay 误触发请求。
- 编辑、切换语言后复制提示过期：清理反馈，并检查异步剪贴板操作返回时的结果、文本和语言是否仍相同。

## 5. Design System

统一背景、三级 surface、border / border-strong、三级文本、accent / accent-soft、success / warning / danger、三级 radius 和五档 spacing tokens。正文以 16px 为基础，次级文字按层级使用 13–14px，页面标题与卡片标题保持一致层级。工作区最大宽度 1480px，Architecture / Story 阅读宽度 1400px。强调色用于主要操作、架构重点与当前版本；BLOCKED 使用策略状态样式。

## 6. Live Analysis

URL 输入占主要宽度，模型与按钮同排且高度一致。顶部为 compact Runtime 状态与次级 Hybrid RAG。单模型不展示可切换外观，多模型使用真实目录；目录失败显示默认模型且仍可提交。真实 `/api/models` 返回 deepseek-flash、deepseek-v4-pro，本次真实运行选择 deepseek-flash。

空态提供三个简单步骤。等待期间显示 Agent Run Progress 与等待后端提示，不伪造完成步骤或提前显示准入、证据、建议回复。错误清空旧结果，提供 Live 重试和 Replay 入口。

## 7. Result Summary

完整宽度摘要位于结果区最前方：中文路线、英文标识、最终准入、结论、下一步和请求耗时。摘要下左栏以建议回复开始，接 Agent Run、Issue 概览及折叠运行详情；右栏保留 Evidence、充分性与 Guardrail。工具调用等技术字段在运行详情中查阅。双栏保留桌面空间利用，结果摘要始终先于证据。

## 8. Guardrail

保留 Agent Recommendation → Deterministic Guardrail → Final Admission，以及 LLM Recommendation ≠ Final Development Admission。策略卡使用边框、强调色和明确文字区分服务器错误。API 未独立返回的原始建议不作推测；展示性检查项不冒充真实逐项执行日志。

## 9. Evidence

保留全部、Current Issue、Comments、Docs、Source Code、Historical Issues tabs，显示计数、ID、类型、标题、来源与折叠摘要。支持展开详情，默认不全展开。实测方向键、Home / End、焦点与选中状态正常。

## 10. Suggested Reply

结果摘要后即可看到，支持中文 / English、编辑、复制与复制反馈。切换语言保留对应草稿，不追加 LLM 请求，不自动发送。`presentation.js` 与接管基线字节一致；原有证据约束、不确认 possibly_related 为 duplicate、路径必须有依据等测试通过。

## 11. Architecture QA

1440 与 1920 截图已检查；全部五种桌面宽度均验证 Agent Core 横排。Hybrid Retrieval、Evidence Layer、Evidence Sufficiency、Development Admission Gate 分层明确，Guardrail 为重点。Human Review、Why Single Agent 与技术栈保留，未改回纵向流程。

## 12. Project Story QA

1440 与 1920 截图已检查；五种桌面宽度均保持 3×2 Evolution。V5.6.3 强调、Before / After 转折和 Safety–Autonomy 洞察保留。与 Architecture 共用 tokens，仍分别保持叙事卡片和系统图节奏。阅读时间目标经过视觉审阅，未宣称进行真人计时研究。

## 13. Evaluation QA

评测页文字与接管基线完全相同。保留 22、14/22、63.6%、13/14、0/5、1/3，Safety 的 0 / 0 / 0 / 0 / 1，首页 Repeatability 5/5。63.6% 未使用绿色夸大，ready_for_coding 0/5 明确可见，Readiness Calibration 与安全性/自主性权衡清晰。只将原 inline 宽度转为同数值 CSS 类。

## 14. GitHub link

HIDDEN UNTIL PUBLISH。配置仍为空，所有 data-gh 元素隐藏且不占位。没有加入假仓库地址或空跳转。

## 15. Responsive 与真实浏览器 QA

Chrome / Playwright 实际打开五个页面，分别验证 1920×1080、1600×900、1440×900、1366×768、1024×768、390×844，共 30 组，均无横向溢出。1440 与 1920 的五页截图已视觉检查。真实 Live 结果另外检查 1440 / 1600 / 1920。移动端具备基础可用布局，桌面工作区未因移动端收窄。

证据：`after-layout.json`、`after-*-1440.png`、`after-*-1920.png`、`live-*.png`。

## 16. Accessibility 与性能

检查按钮文字、URL 与模型标签、Evidence 键盘操作、可见 focus、文字形式的错误及复制反馈；保留 reduced-motion 支持。未进行完整 WCAG 认证。保持 vanilla HTML / CSS / JS，未新增运行时依赖或大型资源，未添加装饰性动画。

## 17. Secret Audit

检查 Portfolio 和本轮文本产物的真实本地凭证值及常见 PAT / API key / Bearer 格式；两项可用凭证仅在进程内比较，不打印或写入值。22 个文本文件初次扫描均无匹配；最终交付前再次复核。没有 PAT 输入框，浏览器捕获的分析请求不包含 github_token。前端分析仍只 POST `/api/analyze`；凭证管理留在后端。审计范围为本轮 Portfolio 及产物，不代表 Git 历史扫描。

## 18. Agent 是否修改

未修改。219 个受保护文件哈希与接管基线完全一致；Agent、API、Prompt、RAG、检索、Embedding、阈值和 Guardrail 逻辑均保持原状。`config.js` 与 `presentation.js` 同样字节一致。

## 19. Benchmark 是否修改

未修改、未重跑。Human Gold、Final Metrics 与冻结数据保留；`demo_cases.json` 字节一致。一次真实 Live smoke 是单条在线请求，不是 Benchmark。

## 20. 是否新增功能与验收结论

未新增产品能力；仅完善既有功能的表现、错误恢复与发布验证。没有新 Agent、账号、数据库、GitHub 写入或自动评论。

验证结果：

- `tests/portfolio_release.cjs`：30 组布局通过。
- `tests/portfolio_browser.cjs`：Live 状态、5 个 Replay、模型映射、错误清空、过期请求隔离、tabs、双语与复制等回归通过。
- `tests/portfolio_polish.cjs`：单模型提交、Live 重试、键盘 tabs、复制状态、默认模型降级、Replay 错误隔离通过。
- `tests/portfolio_presentation.cjs`：8/8 通过。
- 真实 Live：langchain-ai/langgraph #8866，HTTP 200，deepseek-flash，46.164 秒，needs_info，11 条 Evidence；双语、复制和 tabs 通过，无页面脚本错误。记录见 `live-verification.json`。
- 完整性与安全证据：`integrity-audit.json`。

READY 指本地 Portfolio 发布候选通过本轮验收；不表示已公开部署，也不改变既有评测质量结论。远端模型耗时与结果仍取决于真实服务。

```text
HOME UX = READY
LIVE ANALYSIS UX = READY
RESULT UX = READY
ARCHITECTURE VISUAL = READY
PROJECT STORY VISUAL = READY
EVALUATION VISUAL = READY
SUGGESTED REPLY = READY
MODEL SELECTOR = READY
GITHUB LINK = HIDDEN UNTIL PUBLISH
SECRET AUDIT = PASS
PORTFOLIO RELEASE CANDIDATE = READY
```

本轮结束，停止开发。
