# Workbench Running State and Windowed Canvas Implementation Plan

> **For agentic workers:** Implement this approved plan inline, task by task, and verify each behavior before moving on.

**Goal:** Preserve the workbench layout and replace only its primary button text while analysis runs; keep all workbench geometry fixed across native window sizes.

**Architecture:** Keep the existing renderer and desktop window state. Render the running state through the same intake footer button, and apply the current maximized fixed-canvas styling to every workbench layout. Remove workbench-specific media-query reflow so smaller windows clip or scroll the same canvas.

**Tech Stack:** Vanilla JavaScript, CSS, Node.js contract tests, Python/pytest layout contract tests, WebView2 visual checks.

---

### Task 1: Specify the running state and fixed canvas in regression tests

**Files:**
- Modify: `tests/ui-contract.cjs`
- Modify: `tests/test_stable_canvas.py`

- [ ] Update the running-state contract to require a disabled `分析中…` button inside `.intake-footer`, preserve the footer note, mode picker, advanced options, analysis flow, frozen example card, and recent panel, and reject the separate progress row and `is-analyzing` layout classes.
- [ ] Update the canvas contract to require a 1624 px page with 940 px and 660 px columns and a 24 px gap regardless of `data-layout`; require workbench artwork dimensions to remain fixed and workbench-specific media queries to be absent.
- [ ] Run `node tests/ui-contract.cjs` and `python -m pytest -p no:cacheprovider tests/test_stable_canvas.py -q`. Confirm the existing implementation fails on the running-state collapse and windowed-canvas requirements.

### Task 2: Keep the running button in place and remove workbench reflow

**Files:**
- Modify: `ui/pages/workbench.js`
- Modify: `ui/styles.css`

- [ ] Keep `.workbench-grid` and `.intake-panel` free of running-only classes, omit the extra `.analysis-progress` row, keep the intake footer rendered in both states, and render a disabled `分析中…` button in the existing button position when `context.running` is true.
- [ ] Move the existing 1624 px page canvas, two fixed columns, example artwork frame, and maximized-detail rules into layout rules shared by maximized and windowed workbench states. Keep maximized centering and full-screen values unchanged; anchor the windowed canvas at the content origin.
- [ ] Remove workbench-specific width and height media rules that change the sidebar, column count, mode-card count, headings, spacing, or artwork sizes. Keep media rules for unrelated pages intact.
- [ ] Re-run the focused Node and pytest tests and verify both pass.

### Task 3: Verify the actual six window states

**Files:**
- Read: `AGENTS.md`
- Verify: `ui/pages/workbench.js`, `ui/styles.css`, and the packaged client after the assistant page is ready.

- [ ] Open the workbench and measure the default, height-only smaller, width-only smaller, both-dimensions smaller, enlarged, and restored viewport states. Confirm 1624 px canvas width, 940 px and 660 px columns, 24 px gap, and fixed art/type dimensions in every state.
- [ ] Start an analysis and confirm the same workbench panels remain visible while only the existing primary button changes to disabled `分析中…`.
- [ ] After the assistant-page change is complete, run the relevant UI contract, stable-canvas, window contract, asset, and release checks; build a fresh full client archive and open its bundled executable for final page checks.
