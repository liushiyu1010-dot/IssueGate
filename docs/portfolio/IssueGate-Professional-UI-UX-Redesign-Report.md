# IssueGate Professional UI/UX Redesign Report

日期：2026-09-18  
范围：`portfolio/` 展示层，保留产品逻辑、真实数据和 API 语义

## 1. Reference Study

我在 1440×900 浏览器窗口读取了 Kimi、Linear、Cursor、Vercel 和 GitHub 的公开首页，并记录了页面标题、渲染字体和首屏布局。五个站点都返回 200；研究记录保存在 [`artifacts/reference-study.json`](../../artifacts/reference-study.json)。本次只提炼设计原则，没有复制品牌组件、Logo 或页面结构。

## 2. 从参考产品借鉴的原则

- **Kimi：轻量的中文阅读层级。** 大标题、宽松段落和克制的装饰让用户先理解任务，再进入技术细节。IssueGate 因此把中文正文提高到 16px 左右，让首页先解释“开发准入”价值。
- **Linear：主工作区优先。** 导航和辅助信息退后，主动作保持单一焦点。Live 页面因此把 URL 输入、分析按钮、结论和下一步放在首要层级。
- **Cursor：围绕 Agent 状态组织技术内容。** Agent Run、Evidence 和建议不是一个平铺列表，而是按“结论 → 准入 → 下一步 → 证据 → 运行细节”展开。
- **Vercel：中性 surface 与细边界。** 用低对比 border、少量阴影和明确 focus 状态表达可信的技术产品质感，而不是靠大量颜色和卡片制造层次。
- **GitHub：来源可追溯。** 来源、状态、路径和技术标签使用紧凑的 row/chip 语言，避免把每个证据源做成大型卡片。

## 3. 当前网站最严重的 UX / UI 问题（改造前）

1. 五页都接近“标题 + 卡片网格”，页面角色不明显。
2. Architecture 主要依赖文字框和 Unicode 箭头，数据流、Gate 和分叉出口不够像系统图。
3. Live 的技术细节与最终结论竞争第一视觉，用户不容易快速判断是否可以进入开发。
4. Evaluation 的安全项容易被误读成“很多 0 的成绩”，没有表达安全校验通过的语义。
5. Project Story 有版本信息，但“为什么加入 Hybrid RAG、为什么需要 HITL、为什么要 Evidence Snapshot”的因果关系不够直接。
6. 中文正文和辅助文案在较小字号下阅读成本较高，英文普通标题过多。

## 4. 最终 IssueGate Design Principles

- **Evidence / Control / Traceability / Decision / Safety** 是产品气质的五个关键词。
- 先给结论、准入状态和下一步，再给证据与底层 trace。
- 90% 的界面保持中性；紫蓝只承担动作、焦点和连接；绿色、琥珀、红色只表达状态。
- Card 只用于有明确边界的工作区；评测用数据行与分隔线，架构用 Canvas，Evidence 用紧凑来源行，故事用时间线和因果轨道。
- 模型建议不是授权，Guardrail 必须在视觉上形成 Gate，中断并分叉到人工复核或 Coding Agent。
- 普通 UI 使用中文；IssueGate、GitHub、Agent、RAG、BM25、BGE-M3、HITL、Guardrail、Evidence Snapshot、route 名称等保留技术精度。

## 5. Design System

### Color tokens

- `--bg #0a0b0d`：页面底色
- `--surface-0/1/2/3`：页面、工作区、结果、交互层
- `--border / --border-strong`：普通边界与输入边界
- `--accent / --accent-strong`：紫蓝动作、焦点、connector
- `--success`：通过与安全验证
- `--warning`：信息不足、需校准、Replay
- `--danger`：风险和被阻断

### Typography

使用系统无衬线字体和等宽技术字体。body 为 16px；辅助说明 13–14px；普通卡片标题 15–18px；section 标题 24px；页面标题 32–46px；首页 Hero 50–82px。数字和 route 使用等宽字体，中文正文不依赖 11–12px 小字来表达核心信息。

### Grid / spacing

内容最大宽度为 1480px，桌面页面左右内边距 36px；间距 token 从 4px 到 72px。页面使用 68px sticky navigation，section 使用 56px 顶部留白。桌面 Live 使用结果摘要 + 双列动作区，1024px 以下切换为单列；移动端保留垂直层级和可横向滚动的技术轨道。

### Component strategy

按钮、输入框、select、badge、status、metric、tabs、code、divider 和 connector 都使用共享 token。hover/focus 使用 150–180ms 的轻量反馈；不使用粒子、光效、渐变或大型滚动动效。

## 6. 首页 redesign

首页现在是 Product Overview：左侧回答“是什么、解决什么、为什么可信”，右侧以决策链路展示 GitHub Issue → Evidence Retrieval → Evidence Assessment → Agent Decision → Guardrail → 人工复核 / Coding Agent。首屏 CTA 只有“分析 GitHub Issue”为 primary，Replay 和评测为次级动作。指标区保留 22、13 / 14、5 / 5，安全性改为绿色 checklist。

## 7. Live Workspace redesign

Live 现在是 Developer Workspace。URL 是最高层输入，Model 是次级选择，Backend Connected 是状态而非按钮。结果阅读顺序为：结论 → 是否进入开发 → 下一步建议 → Guardrail → Suggested Reply → Agent Run / Evidence → Run Details。Evidence tabs、复制回复、失败重试、Replay 和后端状态保持原有行为。

## 8. Evaluation redesign

Evaluation 以可信数据产品呈现：顶部明确 benchmark context、63.6%（14 / 22）和 repeatability 5 / 5；路线区保留 needs_info 13 / 14、ready_for_coding 0 / 5、docs_help 1 / 3。安全区改为四项“✓ + 0 次”的 Safety Validation，明确这些是安全检查而非准确率。下方保留安全性与自主性权衡和版本演进时间线。

## 9. Architecture redesign

Architecture 现在是 System Architecture Canvas：输入层 → Agent 核心 01–05 → RAG / 证据层与安全控制层 → 开发准入 Gate → 决策出口。主链使用 CSS connector 和 arrow head，不使用 Unicode 箭头。Hybrid RAG 清楚展示 BM25 + BGE-M3 → Hybrid RRF → Evidence Snapshot → Agent；Guardrail 在主画布中形成视觉 Gate，输出真正分叉为 Human Review 与 Coding Agent。

## 10. Project Story redesign

Project Story 保留版本演进，但新增因果轨道：LLM 判断 → 缺少 Grounded Evidence → 加入 Hybrid RAG → 相似度不等于 Duplicate → HITL + Evidence Snapshot → Readiness Calibration。版本卡、评测转折、安全性与自主性和最终 takeaway 形成“问题—选择—结果”的产品故事，而不是 README 式版本清单。

## 11. Card / connector / density strategy

普通内容优先使用 divider、plain typography、row 和 chip；Card 只包裹真正需要聚焦的工作区或结果。Architecture 使用 Canvas，Evaluation 使用测量行，Evidence 使用来源 row，Story 使用 timeline。Connector 的颜色和线宽保持克制，但在主流程、Gate 和分叉处保持连续可见。

## 12. 中文化与技术术语

页面标题、section 标题、按钮、状态和说明已改为中文为主。保留专业英文：IssueGate、GitHub Issue、Agent、Coding Agent、RAG、Hybrid RAG、BM25、BGE-M3、Hybrid RRF、LangGraph、FastAPI、DeepSeek、SQLite、HITL、Guardrail、Evidence Snapshot、ready_for_coding、needs_info、docs_help 等。

## 13. Responsive QA

真实 Chrome 渲染检查了 1920×900、1600×900、1440×900、1366×900、1024×900 和 390×900。所有页面无横向溢出；桌面 Architecture 的 Agent 核心保持单行，Story 保持 3×2；1024px 的 Live 动作区保持平衡，移动端切换为单列并保留 connector 方向。

## 14. Accessibility

保留语义化 form、label、role、aria-live、tablist、tabpanel、details/summary 和 keyboard tab navigation。所有交互元素有 visible focus；输入、按钮、tabs、复制反馈和错误状态保持可读文本。图标使用 inline CSS/SVG-like shapes，不依赖 Emoji 或大型图标库。

## 15. Metric Integrity

未修改真实指标：22、14 / 22、63.6%、13 / 14、0 / 5、1 / 3、5 / 5，以及四项安全检查的 0 次。未重新运行 benchmark，未改 evaluation 数据，未改 `/api/analyze` semantics。

## 16. Agent / Benchmark / API 边界

本轮没有修改 Agent、Agent Prompt、RAG logic、Hybrid Retrieval、BM25、BGE-M3、Hybrid RRF、Embedding、Threshold、Evidence Sufficiency、Guardrail logic、Benchmark、Human Gold、Final Metrics、Model Selector backend logic 或 Suggested Reply generation semantics。改动仅发生在 `portfolio/index.html`、`portfolio/styles.css` 与展示用的 `portfolio/app.js` 输出。

## 17. Verification

以下检查均已在本轮最新代码上执行并通过：

- `node artifacts/reference-study.cjs`：五个参考站点浏览器读取均返回 200。
- `node artifacts/issuegate-visual-check.cjs`：30 个页面 / viewport 组合，无横向溢出、无页面错误、Replay 正常、可见 Unicode 流程箭头为 0。
- `node tests/portfolio_browser.cjs`：Browser regression passed；覆盖 1440、1600、1920、1366、1024、390。
- `node tests/portfolio_release.cjs`：Release layout passed；5 pages × 6 viewports。
- `node tests/portfolio_polish.cjs`：Final polish boundary checks passed。
- `node tests/portfolio_presentation.cjs`：8 / 8 presentation tests passed。
- `node --check portfolio/app.js` 与 `node --check portfolio/presentation.js`：语法检查通过。
- `git diff --check`：无 whitespace error。

## 18. Final status

```text
REFERENCE STUDY = COMPLETE
DESIGN SYSTEM = READY
HOME = READY
LIVE WORKSPACE = READY
EVALUATION = READY
ARCHITECTURE = READY
PROJECT STORY = READY
CHINESE UI = READY
RESPONSIVE QA = PASS
METRIC INTEGRITY = PASS
SECRET AUDIT = PASS
PROFESSIONAL PORTFOLIO UI = READY
```
