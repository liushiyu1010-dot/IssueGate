# IssueGate Results Area Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-subagents (recommended) or $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking via update_plan.

**Goal:** Rebuild the four post-analysis result sections to match the supplied templates while preserving the existing initial page, data sources, analysis flow, and interactions.

**Architecture:** Keep the existing online analysis workspace and API response shape. Replace only the `#analysis-results` HTML scaffolding, add rendering helpers in `portfolio/app.js` for the overview/gate/evidence/runtime presentations, and scope the new visual system under `#demo #analysis-results` in `portfolio/styles.css`.

**Tech Stack:** Static HTML, vanilla JavaScript, CSS, FastAPI JSON response already consumed by the page, existing browser/static checks.

---

### Task 1: Replace result-only HTML scaffolding

**Files:**
- Modify: `portfolio/index.html` result section only, currently around `#analysis-results`

- [ ] **Step 1: Add semantic overview, gate/reply, evidence, and runtime containers**

Keep the existing `#analysis-results` root, result IDs used by `portfolio/app.js`, and `hidden` behavior. Add result-only slots for the overview report, gate check rows, reply preview/editor controls, evidence filters/list/detail browser, runtime timeline, and runtime key/value details. Leave the live input workspace, status/loading state, frozen replay preview, and footer markup unchanged.

- [ ] **Step 2: Verify the initial HTML boundary**

Run `git diff -- portfolio/index.html` and confirm the result markup changes are confined to `#analysis-results` and its result controls. Use `rg -n "live-input|loading-panel|analysis-results|result-panel|guardrail-panel|evidence-panel|run-details" portfolio/index.html` to verify the live input/loading boundary and all result IDs required by `portfolio/app.js` remain present.

### Task 2: Implement data-bound result renderers and interactions

**Files:**
- Modify: `portfolio/app.js`

- [ ] **Step 1: Add safe display helpers and status mapping**

Add helpers that escape all response text, render only valid HTTP(S) source links, distinguish missing from false/zero values, map route and decision states to visible labels, and derive evidence counts from the full response collection.

- [ ] **Step 2: Render the overview from live response data**

Populate the issue link/title, route/status, elapsed time, conclusion, issue explanation, reason for blocked development, dynamic `missing_information` rows, next action, evidence count, and analysis mode. Use neutral numbered labels when no reliable category is available; do not hard-code the screenshot’s three gaps or sample numbers.

- [ ] **Step 3: Render gate checks and editable reply**

Derive the five gate rows from `decision`, `maintenance_plan`, evidence, and existing route semantics without treating null or absent fields as failure or success. Render related issues from returned candidates with safe links. Add preview/edit switching, language selection state, and copy behavior that reads the current textarea value, while retaining the existing no-auto-send boundary.

- [ ] **Step 4: Render evidence filters, search, expansion, and counts**

Render all real evidence records used by the result, category counts, search matching across title/path/excerpt/id, source links, and inline `<details>` content. Keep details grounded in fields present on each evidence object and show filtered/total counts accurately.

- [ ] **Step 5: Render runtime timeline and records**

Build the five-step timeline using available result fields and explicit “未返回” states where a status cannot be known. Populate route, run mode, model, tool calls, replans, stop reason, issue link/title, tool trace, timing, and raw evaluation/model records from the response. Keep execution completion separate from admission success.

- [ ] **Step 6: Wire result-only events and refresh state**

Attach delegated handlers for evidence filters/search/details, reply preview/edit, language selection, copy, and runtime disclosure. Ensure `render(data)` resets stale filters/editor state on every new analysis and `loading(true)` still hides prior results before a new request.

### Task 3: Apply template-aligned scoped styling

**Files:**
- Modify: `portfolio/styles.css` result-area rules and responsive media queries only

- [ ] **Step 1: Style the overview report**

Add the warm paper report container, amber edge, status chip, aligned metadata, two-column explanation, numbered missing rows, next-action row, and bottom metadata while preserving the existing global palette and content width.

- [ ] **Step 2: Style gate/reply split layout**

Use the light beige bordered gate panel, compact five-row checks, purple divider, preview/editor toolbar, bounded reply body, and restrained primary/secondary controls. Stack the columns below the existing mobile breakpoint.

- [ ] **Step 3: Style evidence list and runtime timeline**

Add category tabs/counts, search field, full-width evidence rows, inline expanded detail treatment, five-step timeline nodes, current-state emphasis, runtime key/value rows, and bounded long-text behavior. Avoid page-wide horizontal overflow.

- [ ] **Step 4: Protect initial-page styles**

Use selectors rooted at `#demo #analysis-results` and result component IDs for new rules. Confirm no selectors alter the live input workspace, loading state, or frozen replay preview.

### Task 4: Verify behavior and responsive layout

**Files:**
- Test/inspect: `portfolio/index.html`, `portfolio/app.js`, `portfolio/styles.css`, existing browser/static checks

- [ ] **Step 1: Run focused static checks**

Run the project’s existing relevant JavaScript/static checks and confirm no syntax or missing-ID errors.

- [ ] **Step 2: Exercise the offline demo**

Start the existing local service, open the page, trigger “示例回放” and “开始回放,” inspect all four result modules, test reply edit/copy, evidence search/category/expand, source links, and runtime collapse/expand.

- [ ] **Step 3: Capture desktop and mobile evidence**

Use approximately 1440px and 390px viewports. Confirm the result modules align with the supplied templates, long text wraps, no page-wide horizontal scroll appears, and the initial empty/input page remains unchanged before analysis.

- [ ] **Step 4: Review final diff**

Run `git diff --check` and inspect `git status --short`; report only the result-area files and the design/plan documents created for this task.
