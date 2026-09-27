# IssueGate 全站视觉系统重构报告

日期：2026-09-18

## 结果

IssueGate 现在使用一套以中文阅读为主、面向开发者工作流的深色设计系统。首页、在线分析、评测结果、系统架构和项目介绍仍属于同一个产品，但各自承担不同的阅读任务：产品概览、分析工作台、评测仪表盘、系统画布和产品故事。

本轮只修改 Portfolio 的展示层：`portfolio/index.html`、`portfolio/styles.css` 与展示用的 `portfolio/app.js` 文案/图标输出。Agent、RAG、Guardrail、Benchmark、API 请求、真实指标和分析语义没有改动。

## 参考研究转译

- Kimi：借鉴大面积留白与清晰的中文层级，让首页先说明产品价值，再展示细节。
- Linear：借鉴工作区优先级和克制的信息密度，让 Live 页面把 URL、结论和下一步动作放在首要位置。
- Cursor：借鉴 Agent workflow 的状态表达，把运行步骤、建议和技术细节分成不同层级。
- Vercel：借鉴中性 surface、细 border、低阴影和清晰 focus 状态，建立技术产品的可信感。
- GitHub：借鉴来源、状态和代码内容的紧凑表达，强化 Evidence 的可追溯性。

这些原则被转译为 IssueGate 自己的视觉语言，没有复制参考站点的品牌组件。

## IssueGate Design Principles

1. **证据优先，信息分层。** 用户先看到结论、开发准入和下一步，再展开 Evidence 与 Run Details。
2. **90% 中性，颜色表达状态。** 紫蓝只用于动作、焦点和流程连接；绿色表达通过；琥珀表达需要补充或校准；红色表达风险。
3. **工作区不是 Dashboard 模板。** Live 使用紧凑的工具栏、结果摘要和证据侧栏；Evaluation 才使用指标和路线对比。
4. **关系必须可见。** Architecture 用 CSS connector、Gate 中断和分叉出口表达数据流与授权边界。
5. **中文保证可读，英文保留技术精度。** 普通标题、说明和状态使用中文；IssueGate、Agent、Hybrid RAG、BM25、BGE-M3、HITL 等保留原名。
6. **Card 只用于真正的边界。** 架构使用 Canvas，评测使用 Divider 和数据行，Evidence 使用紧凑 row，避免层层嵌套卡片。

## 浏览器 QA

已在 1920、1600、1440、1366、1024 和 390 宽度检查五个页面，验证了：

- 无横向溢出，中文标题和技术文本不发生遮挡。
- Architecture 的 Agent 01→05、Hybrid RAG、Guardrail 和双出口连接连续可见。
- Live Replay、Evidence tabs、Suggested Reply、复制反馈和响应失败状态保持可用。
- 页面无运行时错误，页面可见内容不再使用 Unicode 箭头作为流程连接。

验证命令：`tests/portfolio_browser.cjs`、`tests/portfolio_release.cjs`、`tests/portfolio_polish.cjs`、`artifacts/issuegate-visual-check.cjs`。
