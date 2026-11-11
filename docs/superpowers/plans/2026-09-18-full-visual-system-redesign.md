# IssueGate 全站视觉系统重构实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-executing-plans to implement this plan task-by-task.

**Goal:** 在冻结产品逻辑、数据和指标的前提下完成全站中文化与视觉层级重构。

**Architecture:** 保留现有页面与 Live 结构；只在 Architecture 区域有限重排展示 markup，使用共享 CSS token、响应式 grid、CSS connector 和页面专属节奏。所有动态区域继续由现有 `app.js`、`presentation.js` 和后端数据驱动。

**Tech Stack:** 现有 HTML、CSS、Vanilla JS、Node portfolio QA 脚本；不引入前端框架。

---

### Task 1: 建立共享 Design System 与全站中文标题

**Files:**
- Modify: `portfolio/styles.css`
- Modify: `portfolio/index.html`

- [ ] 统一 `:root` token、body typography、导航、section 宽度、按钮、badge、divider、状态色和响应式断点，避免重复组件样式互相覆盖。
- [ ] 将 Project Story 的 `Product Evolution`、`Benchmark Turning Point`、`What We Learned`、`Product Takeaway` 及版本卡中的普通英文标签改成中文，保留真实技术术语。
- [ ] 将 Evaluation 的英文普通 eyebrow/subtitle 改成中文，保留 route 名称和 benchmark 专业名词。
- [ ] 保留现有 id、data 属性、Live 结果容器和导航 hash 不变。

### Task 2: 首页 Product Flow 与指标层级

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/styles.css`

- [ ] 将首页 flow 展示改为 GitHub Issue → Evidence Retrieval → Evidence Assessment → Agent Decision → Guardrail → Human / Coding Agent 的横向结构。
- [ ] 用 CSS connector 和箭头头部表达连续关系，移动端改为纵向 connector。
- [ ] 保留 22、13/14、5/5，将安全指标表达为 checklist；不新增或改写数值。
- [ ] 调整 hero、CTA、Why 区和 stats 的间距，使首页首屏十秒内能理解产品。

### Task 3: Architecture 展示层 DOM 与系统图

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/styles.css`

- [ ] 在不改变页面 id 和动态选择器的前提下，将 Architecture board 重排为输入层、Agent 核心层、RAG/证据/安全层、决策输出层。
- [ ] Agent Core 使用 01–05 横向 pipeline；检索节点视觉突出。
- [ ] 使用 CSS vertical/horizontal connectors，移除普通 Unicode `↓` 作为流程连接。
- [ ] 将 Hybrid RAG 明确为 BM25 + BGE-M3 → Hybrid RRF → Evidence Snapshot；保留证据来源、证据充分性、Guardrail、HITL 内容。
- [ ] 将输出展示为人工复核与允许进入 Coding Agent 的两个分支出口。

### Task 4: Architecture 技术栈与辅助模块

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/styles.css`

- [ ] 使用 2×3 grid 展示 Agent 编排、后端服务、大模型、Hybrid RAG、证据与数据、安全与评测六个真实模块。
- [ ] 仅使用仓库已存在的技术名词，不添加 Milvus、Redis、Kafka、Elasticsearch、Multi-Agent 等不存在技术。
- [ ] 减少普通信息块的边框，使用 divider、chips 和层级文字区分辅助内容。

### Task 5: Evaluation Dashboard 与 Project Story 节奏

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/styles.css`

- [ ] 将 Evaluation 组织为评测基准、主路由表现、安全性验证、重复性、安全性与自主性权衡、Benchmark 演进，保留完整真实指标。
- [ ] 将安全四项 0 改为“安全验证通过”清单，不隐藏 ready_for_coding 0/5。
- [ ] 将演进改为横向 timeline 或 3×2 版本网格，不使用长串竖向小框。
- [ ] 将 Project Story 的 Problem/Hypothesis、版本演进、转折点、学习和 takeaway 全部中文化并建立不同于 Dashboard 的叙事节奏。

### Task 6: 浏览器 QA 与回归验证

**Files:**
- Modify if needed: `tests/portfolio_release.cjs`
- Modify if needed: `tests/portfolio_browser.cjs`

- [ ] 启动或确认前端与后端，使用真实浏览器查看五页。
- [ ] 在 1920×1080、1600×900、1440×900、1366×768 截图检查首页、Live、Evaluation、Architecture、Project Story。
- [ ] 验证 Architecture 无大片空白、connector 明显、Hybrid RAG/Guardrail/输出分支清楚、中文正文不小于 14px。
- [ ] 运行 `node tests/portfolio_release.cjs`、`node tests/portfolio_browser.cjs`、`node tests/portfolio_polish.cjs` 和 `node --test tests/portfolio_presentation.cjs`；不运行 Benchmark。
- [ ] 记录最终报告 `docs/portfolio/IssueGate-Full-Visual-System-Redesign-Report.md`，列出视觉改动、指标完整性、Live 影响和最终状态。
