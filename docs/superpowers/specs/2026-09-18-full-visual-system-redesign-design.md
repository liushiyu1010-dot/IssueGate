# IssueGate 全站视觉系统重构设计

## 目标

在不改变产品能力、分析语义或真实指标的前提下，把现有 Portfolio 统一为中文为主、专业克制、高信息密度的 AI Developer Tool 视觉体系。首页突出产品流，Live 保持 Developer Workspace，Evaluation 呈现 Dashboard，Architecture 呈现真正的系统图，Project Story 呈现产品迭代故事。

## 边界

保留现有页面信息架构、Live 逻辑、API 请求、Model Selector、Suggested Reply、Evidence tabs、Backend 配置、Agent、Prompt、RAG、Guardrail、Benchmark、Human Gold 和 Metrics。只修改 `portfolio/index.html` 的展示文字与 Architecture 展示层 markup，`portfolio/styles.css` 的 Design System 和布局，以及必要的 presentation-only QA。Architecture 允许有限重排展示节点，但不改变 JS selector、数据结构或业务流程。

## 视觉方案

- 以现有暗色 token 为基础统一 surface、border、text、accent、状态色、圆角和间距。
- 全站普通标题与说明中文化，仅保留 IssueGate、GitHub、Agent、RAG、BM25、BGE-M3、HITL、route 名称和真实技术名词。
- 首页使用横向 Product Flow connector，统计行使用 22、13/14、5/5 和安全 checklist。
- Architecture 使用四层 CSS Grid：输入层、Agent 核心层、RAG/证据/安全层、决策输出层；使用 CSS connector，不使用 Unicode 箭头；输出分为人工复核和进入 Coding Agent 两个出口。
- Hybrid RAG、证据来源、证据充分性、Guardrail 分别成为有明确层级的模块；技术栈使用真实项目存在的 2×3 模块网格。
- Evaluation 将安全指标改为通过清单，保留 14/22、63.6%、13/14、0/5、1/3、5/5 的真实数值。
- Project Story 的普通标题全部中文化，版本演进、转折点、安全性与自主性、核心产品思考保留真实内容。

## 验证

用真实浏览器检查 Home、Live、Evaluation、Architecture、Project Story，在 1920×1080、1600×900、1440×900、1366×768 下确认无横向溢出、标题可读、架构 connector 连续、Live 交互不回归。运行现有 portfolio 回归测试与 presentation 测试；不重新运行 Benchmark。
