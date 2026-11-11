# IssueGate Core Visual Story Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-subagents to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild only the Portfolio homepage Product Journey, the “为什么需要 IssueGate？” story, and the System Architecture Canvas so each area has clear visual hierarchy, real connectors, and responsive behavior without changing product logic.

**Architecture:** Keep the existing section IDs, navigation, CTA hooks, and all business/API markup outside the three target areas. Replace only the presentation DOM for the homepage flow, homepage why section, and architecture board; use CSS connectors, open surfaces, dividers, and semantic labels instead of nested cards. Preserve technical labels as secondary badges and preserve the existing agent, RAG, guardrail, benchmark, live, replay, and API behavior.

**Tech Stack:** Static HTML presentation DOM, CSS Grid/Flexbox, pseudo-element connectors, Playwright browser QA, Node test scripts.

---

### Task 1: Add visual contracts for the three target areas

**Files:**
- Modify: `tests/portfolio_release.cjs`
- Modify: `tests/portfolio_browser.cjs`

- [ ] Add assertions that the homepage flow exposes the user-language Product Journey labels, the core question, three processing stages, three outcome branches, and no visible Unicode arrows.
- [ ] Add assertions that the why section exposes the core value sentence, three Problem/Risk/Resolution scenarios, and the takeaway flow.
- [ ] Add assertions that the architecture canvas exposes Agent Core, RAG source nodes, Hybrid RRF, Evidence Snapshot, Safety/Admission, Guardrail gate, and two primary outputs.
- [ ] Run the focused checks and confirm they fail against the current DOM because the requested presentation structure is not yet present.

### Task 2: Implement homepage Product Journey and value story

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/styles.css`

- [ ] Replace only the homepage `.flow` markup with a compact Issue source node, a dominant IssueGate processing panel, three internal stages, a concise core question, technical badges, and a branch outcome row.
- [ ] Replace only the homepage `.why` markup with the approved core value sentence, three directional Problem → Risk → Resolution scenarios, and a compact takeaway flow.
- [ ] Add responsive rules so the product journey and scenarios collapse without horizontal overflow at 1024px, 768px, and 390px.
- [ ] Keep existing hero CTA links, section IDs, navigation, metrics, and all non-target sections unchanged.

### Task 3: Implement open Architecture Canvas

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/styles.css`

- [ ] Rebuild only the architecture board presentation DOM into an open technical canvas with source node, Agent Core pipeline, independent RAG/Evidence and Safety/Admission regions, a true Guardrail decision gate, and primary outcome branches.
- [ ] Use source chips/nodes that converge into Hybrid RRF and Evidence Snapshot; keep BM25, BGE-M3, Hybrid RRF, Evidence Snapshot, HITL, and route labels as secondary technical text.
- [ ] Use CSS connectors with aligned arrowheads and branch joints; do not use Unicode arrows or add nested card frames around every node.
- [ ] Add responsive breakpoints that change the pipeline and branches to vertical stacks before any hidden wrap can misalign connectors.

### Task 4: Browser-first refinement and final report

**Files:**
- Modify: `tests/portfolio_release.cjs` if visual contracts need adjustment
- Create: `docs/portfolio/IssueGate-Core-Visual-Story-Redesign-Report.md`

- [ ] Run Browser, Release, Polish, and visual QA at 1920×1080, 1600×900, 1440×900, 1366×768, 1024×768, and 390×844.
- [ ] Inspect screenshots for frame count, text scale, connector alignment, RAG visibility, gate prominence, outcome hierarchy, and horizontal overflow.
- [ ] Refine the target DOM/CSS once if screenshots reveal weak hierarchy or alignment; do not modify non-target pages or business logic.
- [ ] Document original problems, new structures, user-language choices, connector treatment, QA evidence, and unchanged technical scope.
