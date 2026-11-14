# Project Introduction Template Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** 将 `#about` 项目介绍页做成用户提供的 IssueGate 长页模板，并保留当前产品事实与路由行为。

**Architecture:** 继续使用现有单页入口和 `section.active` 路由；把项目介绍的 HTML 换成模板化的语义章节，并在现有 CSS 文件末尾增加隔离到 `#about` 的视觉层。工作台使用内联 HTML/CSS/SVG，数据仍直接来自当前产品事实，JS 仅复用现有 `data-mode`、导航和 motion 行为。

**Tech Stack:** HTML5, CSS3, 现有 vanilla JavaScript, Node/Cheerio 浏览器检查脚本。

---

### Task 1: Replace the project introduction markup

**Files:**
- Modify: `portfolio/index.html:468-623`

- [ ] **Step 1: Preserve the route contract**

Keep `<section class="section" id="about" aria-labelledby="story-title">`, existing `data-mode="live"` and `data-mode="replay"` links, and the final footer outside the section.

- [ ] **Step 2: Add the template hero and workspace**

Create `.about-template-hero` with the copy “先有证据，<br/>再做决定。” and a `.decision-workbench` containing a pandas Issue title, evidence source rows, a `needs_info` warning, and green/orange sufficiency states.

- [ ] **Step 3: Add the positioning rail and editorial chapters**

Add `.about-positioning-rail`, `.about-insight`, `.about-design`, `.about-flow`, `.about-boundary`, and `.about-next` sections. Use real product claims: evidence snapshot, deterministic admission rules, human review, 22 reviewed Issues, 14/22 primary route accuracy, and `ready_for_coding` 0/5.

- [ ] **Step 4: Keep accessible labels and navigation targets**

Give each chapter a heading ID, retain descriptive `aria-label` text for the workbench and flow, keep the evaluation link to `#evaluation`, and use button/link text that identifies the destination.

### Task 2: Add the template visual system

**Files:**
- Modify: `portfolio/styles.css` (append project-introduction template styles)

- [ ] **Step 1: Define the page surface and hero grid**

Scope the rules to `#about` and set the warm background, max-width, grid columns, typography, purple accent, button, and hero spacing.

- [ ] **Step 2: Style the workbench and evidence states**

Style `.decision-workbench`, `.workbench-window`, `.workbench-tabs`, `.evidence-row`, `.readiness-card`, and state badges with borders, shadows, status colors, and a subtle offset backdrop matching the reference.

- [ ] **Step 3: Style the rail, cards, flow, boundary band, and CTA**

Implement the three-card design section, five-step flow, dark boundary band, and next-stage CTA with clear separators and responsive typography.

- [ ] **Step 4: Add narrow-screen rules**

At the existing mobile breakpoints, collapse the hero and design grid, wrap the positioning rail and flow, reduce headline size, and keep all cards within the viewport.

### Task 3: Verify the finished page

**Files:**
- Test: `tests/portfolio_browser.cjs`
- Test: `tests/portfolio_polish.cjs`
- Test: `tests/portfolio_release.cjs`

- [ ] **Step 1: Run structural checks**

Run `node tests/portfolio_browser.cjs` and confirm the route, navigation, CTA, heading IDs, and required template elements are present.

- [ ] **Step 2: Run polish and release checks**

Run `node tests/portfolio_polish.cjs` and `node tests/portfolio_release.cjs`; fix any selector, overflow, or asset errors introduced by the new section.

- [ ] **Step 3: Inspect desktop and mobile renders**

Start the existing local portfolio server, capture the `#about` route at desktop and mobile widths, and inspect hero, workbench, flow, dark band, and footer for clipping or unreadable contrast.

- [ ] **Step 4: Review the diff**

Run `git diff --check` and inspect the changed HTML/CSS to ensure only the requested project introduction presentation was changed.
