# Portfolio Visual Balance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-executing-plans to implement this plan task-by-task.

**Goal:** Rebalance the four portfolio routes so they present as a polished product-manager case study with the homepage's evidence-led visual language.

**Architecture:** Keep the existing single-page navigation, data, and interaction code. Add small semantic visual modules to the route headers where the current DOM is left-heavy, then use scoped CSS/SVG linework and responsive rules to give each route a distinct visual anchor.

**Tech Stack:** Static HTML, scoped CSS, inline SVG/CSS shapes, existing browser runtime.

---

### Task 1: Add header visual anchors to the live analysis and evaluation routes

**Files:**
- Modify: `portfolio/index.html` in the `#demo` and `#evaluation` page headers
- Modify: `portfolio/styles.css` in the route-scoped presentation section

- [x] **Step 1: Add the live evidence map markup**

Add a `demo-head-map` sibling between the existing workspace copy and runtime status. It contains four labeled nodes (`ISSUE`, `EVIDENCE`, `ASSESS`, `ADMIT`) connected by rules, with `aria-hidden="true"` because the existing workflow text remains the accessible source.

- [x] **Step 2: Add the evaluation signal markup**

Add an `eval-head-signal` sibling inside the evaluation page header. Render three rows with existing values: `63.6%`, `0 / 5`, and `0 / 4`, plus short labels and meter elements. Keep the existing evaluation signal section unchanged as the detailed reading below.

- [x] **Step 3: Style both modules at desktop widths**

Make `.workspace-head` and the evaluation `.page-head` grid containers. Give the new modules a fixed visual measure, use thin borders and connected lines, and use lavender/amber/green only for state markers. Keep the runtime status aligned to the far right of the demo header.

- [x] **Step 4: Add responsive stacking rules**

At `max-width: 900px`, move the modules below the copy and before the existing form/metric content. At `max-width: 560px`, reduce node labels and meter spacing without introducing horizontal scroll.

- [x] **Step 5: Verify route behavior**

Open `#demo` and `#evaluation`, confirm navigation still activates each route, confirm the live form controls are unchanged, and confirm the new visual labels do not duplicate screen-reader content.

### Task 2: Strengthen the architecture route's visual center

**Files:**
- Modify: `portfolio/styles.css` in the `#architecture` rules

- [x] **Step 1: Add a quiet canvas texture**

Use layered linear gradients on `.arch-canvas` for a very low-opacity grid and a radial highlight behind the central Gate. Keep the existing SVG connectors above the texture with their current colors.

- [x] **Step 2: Emphasize the decision path**

Add scoped pseudo-elements to `.arch-gate` and `.arch-assessment` for a thin signal halo and a short colored rule. Do not change the diagram geometry or text content.

- [x] **Step 3: Preserve mobile readability**

Disable the texture and halo at `max-width: 850px`, where the architecture switches to the existing stacked layout. Verify the mobile overview remains the primary diagram.

### Task 3: Make the project introduction opening read as a case-study cover

**Files:**
- Modify: `portfolio/index.html` in `.story-header`
- Modify: `portfolio/styles.css` in the `#about` rules

- [x] **Step 1: Add a compact opening path visual**

Add a `story-header-visual` after the story deck with four short stages (`Problem`, `Evidence`, `Gate`, `Action`) and a thin connecting line. Keep the existing metadata definition list as a sibling so product positioning, version, and boundary remain visible.

- [x] **Step 2: Balance the opening grid**

Use a three-column desktop header: copy, opening path visual, and metadata. Keep the title measure constrained so it does not fill the whole row.

- [x] **Step 3: Stack the opening on small screens**

At `max-width: 820px`, collapse to copy, path visual, then metadata. At `max-width: 560px`, turn the path into a horizontal scroll-free two-row sequence with abbreviated labels.

### Task 4: Browser visual verification

**Files:**
- Test: `portfolio/index.html` and `portfolio/styles.css` in a local browser

- [x] **Step 1: Start the portfolio server**

Serve `portfolio/` with the repository's existing static-server workflow or a local static server.

- [x] **Step 2: Capture desktop route screenshots**

Check `#demo`, `#evaluation`, `#architecture`, and `#about` at 1440px and 1024px widths. Verify that the top third of every route has visual weight on both sides and that no heading wraps into an accidental narrow column.

- [x] **Step 3: Capture mobile route screenshots**

Check the same routes at 390px width. Verify no horizontal overflow, clipped labels, or overlapping SVG/CSS elements.

- [x] **Step 4: Run existing UI checks**

Run the existing portfolio browser/UI checks if available and record any unrelated environment limitation separately from visual results.
