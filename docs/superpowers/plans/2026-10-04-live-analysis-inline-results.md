# 在线分析原页面内联结果 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `$superpower-subagents` or `$superpower-executing-plans` to implement this plan task-by-task.

**Goal:** Keep the online analysis page visually stable while appending live loading, error, and result content below the original reference surface.

**Architecture:** Keep the desktop reference image in normal document flow and keep semantic live controls in an absolute overlay. Restrict `demo-reference-dismissed` to replay mode; use final CSS overrides to keep live states on the reference surface and position errors below it.

**Tech Stack:** Vanilla JavaScript, CSS, Playwright browser regression tests.

---

### Task 1: Lock the stable live surface in regression coverage

**Files:**
- Modify: `tests/demo_reference_visual.cjs`

- [x] Assert focus and typing preserve the reference poster and live layout.
- [x] Assert model selection and successful results preserve the poster.
- [x] Assert results begin at or below the poster bottom and no horizontal overflow occurs.
- [x] Assert offline and request-time disconnect states preserve the poster.

### Task 2: Remove live-mode surface dismissal

**Files:**
- Modify: `portfolio/app.js`

- [x] Remove focus/input-triggered `demo-reference-dismissed` changes.
- [x] Remove live-mode error and disconnect paths that dismiss the reference surface.
- [x] Track changed model and action state so changed labels can be readable in place.

### Task 3: Keep dynamic live states inline

**Files:**
- Modify: `portfolio/demo-reference.css`

- [x] Keep live loading/results overlay geometry aligned to the poster.
- [x] Reveal non-empty URL, changed model, and updated action text only in their original controls.
- [x] Position desktop error status immediately after the poster without covering it.
- [x] Preserve replay and mobile layouts.

### Task 4: Verify

- [x] Run `node tests/demo_reference_visual.cjs` with the local static server.
- [x] Run the remaining portfolio browser, release, and visual polish checks serially.
