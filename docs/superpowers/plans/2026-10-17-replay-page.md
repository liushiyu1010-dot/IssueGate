# 示例回放页改版 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-subagents (recommended) or $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking via update_plan.

**Goal:** Rebuild the shared report detail view as a template-aligned replay page with three real views, preserved data flows, and reliable local notes/reply drafts.

**Architecture:** Keep `ui/pages/detail.js` as the single report renderer and add a shared replay shell with local view state. Keep storage and API contracts intact; add only the app event/state wiring required by the new controls. Add replay art to the existing manifest-bound asset pipeline.

**Tech Stack:** Vanilla JavaScript, HTML template strings, scoped CSS in `ui/styles.css`, existing local store and Node/Python contract tests.

---

### Task 1: Ship replay assets

**Files:**
- Create: `软件客户端/assets/replay-hero.png`
- Create: `软件客户端/assets/reasoning-evidence.png`
- Create: `软件客户端/assets/review-checklist.png`
- Create: `软件客户端/assets/reply-draft.png`
- Modify: `软件客户端/assets/asset-manifest.json`
- Modify: `tests/test_assets.py`

- [ ] Copy the four missing PNGs from the supplied UI pack, retaining RGBA bytes; reuse the existing `evidence-issue.png` and `evidence-source.png` files.
- [ ] Add manifest client slots for all six replay images with their actual dimensions and hashes, without removing existing history slots.
- [ ] Extend asset expectations so every replay slot has an on-disk RGBA PNG and no template source files ship.
- [ ] Run `python -m pytest tests/test_assets.py -q` and keep the existing asset count rules passing.

### Task 2: Wire replay state and actions

**Files:**
- Modify: `软件客户端/ui/app.js`
- Test: `tests/ui-contract.cjs`

- [ ] Add `detailView`, `evidenceType`, `detailOrigin`, title expansion, per-record note draft, and per-record reply editing state to the existing context.
- [ ] Set `detailOrigin` at frozen-example, history, favorite, and direct detail entry points without using `record.isFrozen` to infer navigation.
- [ ] Add handlers for primary view tabs, evidence type filters, checklist/note focus, full-title toggle, reply edit/cancel/save, and evidence selection while retaining old action aliases.
- [ ] Save notes and reply drafts through the store and report the store return value; copy exactly the current visible draft, including an intentional empty string.
- [ ] Add focused contract assertions for entry context and local draft persistence.

### Task 3: Replace the detail renderer

**Files:**
- Modify: `软件客户端/ui/pages/detail.js`
- Test: `tests/settings-contract.cjs`, `tests/ui-contract.cjs`

- [ ] Preserve the frozen example object and exported evidence helpers for existing callers.
- [ ] Render the shared header, identity card, top-level tabs, overview cards, evidence workspace, and follow-up workspace from real record data.
- [ ] Bind manifest assets with explicit replay page slots and show source labels independently from entry context.
- [ ] Implement stable evidence selection, query/type filtering, no-result and missing-source states, report/evidence favorites, source metadata, and safe external URLs.
- [ ] Map final gate and checklist values explicitly to returned/true/false/missing states; never infer a final gate from the model route.
- [ ] Keep original reply text traceable while rendering the saved local draft when present.
- [ ] Update renderer contracts for dynamic evidence counts rather than hard-coded template data.

### Task 4: Add scoped replay styling

**Files:**
- Modify: `软件客户端/ui/styles.css`

- [ ] Add `.ig-replay` scoped tokens and layout rules matching the pack: 24px/20px padding, 12px cards, 60/40 and 45/55 overview rows, 300–360px evidence rail, 320–380px follow-up rail, and the 1200px single-column breakpoint.
- [ ] Keep one page-level vertical scroll and allow only code/source blocks to scroll horizontally.
- [ ] Add focus, hover, selected, missing-state, long-text wrapping, and reduced-motion-safe styles without changing the public shell or other pages.
- [ ] Remove reliance on the old detail three-column selectors for the new renderer while retaining compatibility styles only where existing tests or pages require them.

### Task 5: Verify behavior and visuals

**Files:**
- Modify: `tests/ui-contract.cjs` and/or `tests/settings-contract.cjs` only where assertions describe the replaced detail markup.

- [ ] Run `node --test tests/ui-contract.cjs tests/settings-contract.cjs`.
- [ ] Run `python -m pytest tests/test_assets.py tests/test_release.py -q`.
- [ ] Start the existing local client server and inspect replay overview, evidence, and follow-up at 1440x1000 and 1100x800; verify no horizontal page overflow or duplicate vertical scrollbars.
- [ ] Exercise long title expansion, evidence search with no results, missing source text, true/false/missing checks, note save failure feedback, reply edit/save/cancel, copy failure feedback, entry breadcrumbs, export, favorites, and the original Issue link.
