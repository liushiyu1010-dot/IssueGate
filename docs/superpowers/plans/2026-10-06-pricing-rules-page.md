# 计费规则页 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-subagents (recommended) or $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking via update_plan.

**Goal:** Replace the portfolio's evaluation section with a responsive, interactive pricing-rules page that matches the supplied IssueGate pricing references while leaving the other routes unchanged.

**Architecture:** Keep the existing single-page hash router and shared navigation. Rename only the evaluation route/section to `pricing`, render five pricing sections in `portfolio/index.html`, keep pricing data in `portfolio/config.js`, and isolate all new styles under `.pricing-page` selectors in a new `portfolio/pricing.css`; calculator behavior lives in a small pricing module appended to `portfolio/app.js`.

**Tech Stack:** Existing static HTML, CSS, vanilla JavaScript, FastAPI static mount, Playwright/Cypress-style browser checks already used by the repository.

---

### Task 1: Route and markup replacement

**Files:**
- Modify: `portfolio/index.html` navigation, deep links, and the `#evaluation` section.
- Modify: `portfolio/app.js` route list and pricing interaction bootstrap.
- Modify: `portfolio/config.js` model pricing data.

- [ ] Replace the nav label/link with `计费规则`/`#pricing`, update existing internal evaluation links to pricing, and change the route list to `['home','demo','pricing','architecture','about']`.
- [ ] Replace the evaluation section with semantic pricing markup: hero/workbench, principles strip, model pricing table, calculator form/result, and three explanatory cards; preserve the existing section wrapper and footer flow.
- [ ] Add a `window.ISSUEGATE_PRICING` configuration containing the two supported model ids (`deepseek-flash`, `deepseek-v4-pro`), display names, peak/off-peak prices, official links, timezone text, and the three calculator presets.
- [ ] Add calculator listeners for model/period changes, presets, reset, numeric validation, live total calculation, cache-hit ratio, and alternate-period comparison; never call the analysis API.

### Task 2: Pricing visual system

**Files:**
- Create: `portfolio/pricing.css`.
- Modify: `portfolio/index.html` to load `pricing.css` after the shared styles.

- [ ] Implement the supplied palette, typography, 1280px centered container, 1440px desktop rhythm, hero two-column workbench layers, principle strip, table, calculator split panel, and explanatory cards.
- [ ] Add responsive breakpoints for 1024px and 640px: stack hero/workbench and calculator, turn strips/table into readable mobile cards, prevent horizontal overflow, and retain usable control sizes.
- [ ] Keep all selectors scoped to `.pricing-page`/pricing ids so home, demo, architecture, and about styles remain unchanged.

### Task 3: Verification and polish

**Files:**
- Modify: `portfolio/index.html`, `portfolio/app.js`, or `portfolio/pricing.css` only for fixes found during verification.

- [ ] Run the existing portfolio route/integrity tests and a focused browser smoke check for `#pricing`, navigation highlighting, calculator presets, period/model linkage, reset, and invalid numeric input.
- [ ] Capture 1440px, 1280px, and 390px renders; inspect for clipped text, overlap, horizontal scroll, broken anchors, and nonfunctional controls.
- [ ] Confirm no unrelated route markup or behavior changed and run `git diff --check` before reporting completion.

