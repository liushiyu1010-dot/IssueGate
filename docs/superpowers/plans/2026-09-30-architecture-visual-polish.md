# Architecture Visual Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refine the IssueGate portfolio architecture page into a mature, high-impact system map where every connector remains visible around the nodes and the visual hierarchy reads clearly from input to decision.

**Architecture:** Keep the existing semantic HTML, interaction hooks, SVG connector map, and data unchanged. Recompose only the architecture presentation by separating the connector layer from node surfaces, reserving explicit blank routing lanes, strengthening the gate as the focal point, and adding compact system metadata around the canvas.

**Tech Stack:** Static HTML, scoped CSS, inline SVG, existing `architecture-focus.js` pointer/keyboard focus behavior, Playwright presentation tests.

---

### Task 1: Clarify architecture canvas semantics and routing labels

**Files:**
- Modify: `portfolio/index.html:280-366`
- Test: `tests/architecture_story_visual.cjs`

- [ ] Add a concise canvas status rail with the five layers and a route note so the diagram reads as an intentional system map before the detailed nodes are scanned.
- [ ] Preserve all existing `data-arch-node`, IDs, labels, and the single architecture gate so focus and release tests keep their contracts.
- [ ] Change the canvas semantic role to `img` while retaining the detailed `aria-label` and hidden focus instructions for keyboard exploration.
- [ ] Add route lane labels (`evidence return`, `policy check`, `human loop`) as noninteractive spans positioned independently from the SVG connectors.
- [ ] Run `node tests/architecture_story_visual.cjs` and confirm the five-part legend, image-like role, and readable mobile overview assertions.

### Task 2: Rebuild connector geometry around explicit blank lanes

**Files:**
- Modify: `portfolio/index.html:290-327`
- Modify: `portfolio/styles.css:1419-1605`
- Test: `tests/portfolio_visual_polish.cjs`

- [ ] Keep the main path on a single horizontal y-coordinate through the input and five agent stages.
- [ ] Route the evidence return path through the lower evidence lane (`y=474`) and the policy path through the right-side lane before entering the gate (`y=587`), so no connector passes underneath a node surface.
- [ ] End the gate connector outside the diamond at `V587` and end branch connectors before the output rule at `V787`; preserve compact arrow markers and the existing gradient accent.
- [ ] Add `pointer-events: none`, a dedicated connector z-index, and an explicit node z-index so connectors never intercept focus or visually sit above text.
- [ ] Add subtle dotted lane guides and junction markers only where they clarify flow; avoid decorative glow that competes with labels.
- [ ] Run `node tests/portfolio_visual_polish.cjs` and confirm the SVG marker width, gate path endpoint, branch endpoint, and no overflow checks.

### Task 3: Tune node surfaces, hierarchy, and responsive composition

**Files:**
- Modify: `portfolio/styles.css:1420-1605` and responsive architecture blocks near `styles.css:1180-1294`
- Test: `tests/architecture_tablet.cjs`, `tests/portfolio_browser.cjs`

- [ ] Increase the canvas breathing room around the core route, keep the evidence module visibly subordinate to the gate, and give the gate a crisp accent ring plus a readable criteria lockup.
- [ ] Use three semantic visual states: lavender for orchestration, mint for evidence and approved flow, amber for human review or insufficient evidence.
- [ ] Add a compact canvas index, route legend, and bottom footnote without adding nested card stacks.
- [ ] At widths below 850px, stack the route into input, agent, evidence, assessment, gate, and two outcomes while keeping the SVG hidden or reduced to a nonoverlapping overview; keep all text inside the viewport.
- [ ] At widths below 620px, collapse the heading and legend cleanly, keep the canvas width at `calc(100vw - 40px)`, and preserve readable tap/focus targets.
- [ ] Run `node tests/architecture_tablet.cjs` and `node tests/portfolio_browser.cjs` to confirm the architecture content, focus hooks, and responsive layout remain intact.

### Task 4: Browser verification and regression pass

**Files:**
- Verify: `portfolio/index.html`, `portfolio/styles.css`, `portfolio/architecture-focus.js`
- Test: `tests/architecture_focus.cjs`, `tests/architecture_story_visual.cjs`, `tests/architecture_tablet.cjs`, `tests/portfolio_visual_polish.cjs`, `tests/portfolio_browser.cjs`

- [ ] Start the existing portfolio server on the configured local port.
- [ ] Capture the architecture route at desktop, tablet, and mobile widths and inspect the full canvas for connector visibility, heading wrapping, output separation, and horizontal overflow.
- [ ] Hover and keyboard-focus input, agent, evidence, assessment, gate, review, and coding nodes; confirm focused nodes stay visible and Escape clears the state.
- [ ] Run all five architecture-related test files in sequence and record the exit code and assertion summary.
- [ ] Inspect the final diff for accidental changes to API, evaluation values, navigation hooks, or dynamic IDs.
