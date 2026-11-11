# IssueGate Evidence Gate 视觉重构 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-executing-plans to implement this plan task-by-task.

**Goal:** 将 IssueGate 统一为“Issue → Evidence → Gate → Human Review / Coding Agent”的高级暖白编辑型视觉系统，并完成首页、在线分析、评测、系统架构和项目介绍的可验证重构。

**Architecture:** 继续使用现有单页 HTML、CSS 和原生 JavaScript。HTML 只增加语义化展示节点和可读标签，动态数据仍由 `app.js`、`presentation.js`、`config.js` 驱动；视觉覆盖集中放在 `styles.css` 与 `architecture-final.css` 的末尾，避免破坏现有布局契约。

**Tech Stack:** HTML5, CSS custom properties, inline SVG, vanilla JavaScript, Playwright browser checks.

---

### Task 1: Protect the current contract and document the direction

**Files:**
- Create: `docs/superpowers/specs/2026-10-02-evidence-gate-visual-redesign-design.md`
- Create: `docs/superpowers/plans/2026-10-02-evidence-gate-visual-redesign.md`
- Inspect: `portfolio/index.html`, `portfolio/styles.css`, `portfolio/architecture-final.css`, `portfolio/app.js`, `portfolio/presentation.js`

- [ ] Record the current Git status and preserve all existing modifications.
- [ ] Keep section IDs, data attributes, dynamic hooks and real metric strings unchanged unless a new wrapper is required.
- [ ] Use the new design document as the acceptance checklist for every following task.

### Task 2: Establish the Evidence Gate visual system

**Files:**
- Modify: `portfolio/styles.css`
- Modify: `portfolio/architecture-final.css`

- [ ] Add a final token layer for warm paper, ink, indigo evidence, amber review and mint pass states.
- [ ] Remove the visual weight of old dark overrides, large halos, orbit rings and moving glow effects with explicit final selectors.
- [ ] Set consistent surface borders, radius, focus rings, type scale, button treatment and quiet motion rules.
- [ ] Verify the page stays warm and does not reintroduce a forced dark palette.

### Task 3: Recompose the home Decision Record

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/styles.css`

- [ ] Label the frozen case as a Decision Record and expose the case, evidence count, tool calls, gate state and evaluation caveat in one hierarchy.
- [ ] Reduce duplicate flow decoration and strengthen the Issue / Evidence / Gate / Outcome relationship.
- [ ] Make the hero visual use the same semantic colors and a quiet open-boundary treatment.
- [ ] Keep the existing replay link, metrics, safety strip and three problem scenarios.

### Task 4: Reorder live analysis and result hierarchy

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/styles.css`
- Inspect: `portfolio/app.js`, `portfolio/presentation.js`

- [ ] Move the action form and runtime status into the first viewport hierarchy.
- [ ] Mark the example panel as `CASE PREVIEW / 示意判断`.
- [ ] Make populated results visually lead with route, next action and Guardrail while preserving existing generated content.
- [ ] Keep evidence tabs, reply editing, copy status and run details functional.

### Task 5: Refine evaluation and about storytelling

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/styles.css`

- [ ] Rename and style the evaluation signal as a calibration report with separate route and safety languages.
- [ ] Keep the exact frozen metrics and sample caveat visible.
- [ ] Turn the About version list into a clearer causal timeline and add a compact artifact relationship strip.
- [ ] Preserve the existing SVG decision map and mobile map.

### Task 6: Rebuild the architecture canvas as Evidence Lane + Gate

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/architecture-final.css`
- Inspect: `portfolio/architecture-focus.js`

- [ ] Reduce the desktop canvas to a compact, readable height and use one directional evidence lane.
- [ ] Treat the Gate as a readable criteria module while keeping the diamond as a brand marker.
- [ ] Keep all `data-arch-node` values, keyboard reachability, focus state and mobile stack behavior.
- [ ] Ensure the desktop connector layer is subordinate to opaque node surfaces and hidden on mobile.

### Task 7: Verify all viewports and dynamic behavior

**Files:**
- Inspect: `tests/portfolio_browser.cjs`, `tests/portfolio_release.cjs`, `tests/portfolio_visual_polish.cjs`, `tests/architecture_story_visual.cjs`, `tests/architecture_focus.cjs`, `tests/visual_motion.cjs`
- Create: `artifacts/ux-upgrade/evidence-gate-home-desktop.png`
- Create: `artifacts/ux-upgrade/evidence-gate-architecture-desktop.png`
- Create: `artifacts/ux-upgrade/evidence-gate-mobile.png`

- [ ] Run the existing browser and architecture tests against the local portfolio server.
- [ ] Check 390px, 768px and 1440px for horizontal overflow and readable hierarchy.
- [ ] Check reduced-motion behavior and architecture focus interactions.
- [ ] Review the final diff and report any remaining limitation with evidence.
