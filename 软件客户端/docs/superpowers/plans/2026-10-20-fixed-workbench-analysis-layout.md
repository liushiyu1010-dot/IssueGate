# Workbench Analysis State and Fixed Canvas Implementation Plan

> **For agentic workers:** Execute this plan inline in the current task. Steps use checkbox syntax for progress tracking.

**Goal:** Keep the workbench visually stable while analysis runs and at every window size, then build a new desktop ZIP inside the client directory.

**Architecture:** Render the existing footer button in both states, changing only its label and disabled state while running. Apply the established 1624px canvas, 940px + 660px columns, and artwork dimensions to both native layout states; keep the outer main-content viewport scrollable. Extend the existing contract tests and browser regression fixture, then build to a new release path to preserve existing archives.

**Tech Stack:** Vanilla JavaScript, CSS, Node.js contract tests, Python pytest, PyInstaller.

---

### Task 1: Lock the requested behavior with regression tests

**Files:**
- Modify: `tests/ui-contract.cjs`
- Modify: `tests/test_stable_canvas.py`
- Modify: `tests/workbench-layout-regression.html`

- [ ] Test idle and running render output for a shared footer button, with only the running button disabled and relabeled; require both panels, options, flow, and recent-analysis card in both states.
- [ ] Require the fixed canvas and child artwork rules to apply independently of `data-layout`, with fixed 940px + 660px columns.
- [ ] Update the browser fixture to compare the button bounds and confirm no analysis-only region is inserted.
- [ ] Run the targeted tests and confirm they fail against the current implementation.

### Task 2: Implement the stable analysis state and window layout

**Files:**
- Modify: `ui/pages/workbench.js`
- Modify: `ui/styles.css`

- [ ] Keep the original footer and note rendered; switch the original action button text to `分析中…` and disable it during a running task.
- [ ] Remove running-state layout classes and the separate progress row.
- [ ] Remove obsolete CSS rules that hide the example card/options or force a single column while analyzing.
- [ ] Extend the final stable-canvas selectors to windowed and maximized states without changing maximized values.
- [ ] Run UI contract and stable-canvas tests; confirm they pass.

### Task 3: Verify six viewport states and build a new ZIP

**Files:**
- Create: `updated-release/2026-10-20/IssueGate Desktop 最新版-工作台修复/`
- Create: `updated-release/2026-10-20/IssueGate Desktop 最新版-工作台修复.zip`

- [ ] Check default, height-reduced, width-reduced, both-reduced, enlarged, and restored window sizes; verify the canvas geometry, fonts, artwork, columns, and button bounds remain fixed.
- [ ] Run the complete client test suite and release packaging audit.
- [ ] Build with `python build.py --output "updated-release/2026-10-20/IssueGate Desktop 最新版-工作台修复"`.
- [ ] Audit the resulting folder and ZIP and confirm the archive contains the built executable.

## Verification

- `node tests/ui-contract.cjs`
- `python -m pytest tests/test_stable_canvas.py -q`
- `python -m pytest tests -q`
- `python build.py --verify "updated-release/2026-10-20/IssueGate Desktop 最新版-工作台修复"`

**Next skill:** `$superpower-executing-plans`
