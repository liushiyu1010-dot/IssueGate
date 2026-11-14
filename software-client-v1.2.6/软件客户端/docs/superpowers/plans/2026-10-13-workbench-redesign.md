# IssueGate Workbench Redesign Implementation Plan

**Goal:** Update the IssueGate desktop client's workbench and sidebar visuals to match the approved design brief while preserving existing routes, API contracts, SQLite history, and security behavior.

**Architecture:** Keep the current static Web UI and application shell. Add the supplied transparent PNG assets to the client asset tree, bind them to existing navigation and workbench slots, and scope visual changes to the workbench/sidebar selectors. Keep state transitions in `ui/app.js` and page markup in `ui/pages/workbench.js`; no website files or backend contracts change.

**Tech Stack:** Vanilla JavaScript, HTML template strings, CSS, Node `node:test`, Python asset/build audit, pywebview static asset serving.

---

### Task 1: Add failing UI and asset contract checks

**Files:**
- Modify: `tests/ui-contract.cjs`
- Modify: `tests/test_assets.py`

- [x] Add assertions for the nine sidebar PNG paths, the workbench PNG paths, real nav labels/actions, the truthful API depth note, the API Key CTA, and the empty recent-analysis state.
- [x] Run `node --test tests/ui-contract.cjs` and `python -m pytest tests/test_assets.py -q` and confirm the new assertions fail against the current implementation.

### Task 2: Import supplied PNG assets into the desktop client

**Files:**
- Create: `assets/icons/sidebar/01-workbench.png` through `09-local.png`
- Create: `assets/workbench/evidence-dossier.png`
- Create: `assets/workbench/archive-empty.png`
- Modify: `assets/asset-manifest.json`

- [x] Extract only the supplied PNG files from `模板图/IssueGate-Workbench-Design-Kit.zip` into the client asset tree without converting or redrawing them.
- [x] Extend the asset manifest with safe relative PNG entries and dimensions/roles used by the workbench; keep existing WebP records intact.
- [x] Run the asset audit tests and verify every manifest file exists and retains PNG alpha channels.

### Task 3: Bind PNG navigation and improve shell sizing

**Files:**
- Modify: `ui/app.js`
- Modify: `ui/styles.css`

- [x] Replace the current text glyph array with the supplied sidebar asset mapping while keeping the same route IDs, labels, button actions, active state, and focus behavior.
- [x] Add the local-priority PNG to the existing sidebar note and keep its factual local-storage wording.
- [x] Scope the shell/sidebar changes to the desktop client, set 208–224px large-window and 184–200px compact-window sidebar sizing, use 46–48px rows, and preserve the native titlebar/statusbar layout.
- [x] Keep the main content as the only vertical scroller and remove decorative border artifacts without disabling `focus-visible` outlines.

### Task 4: Redesign workbench markup and state messaging

**Files:**
- Modify: `ui/pages/workbench.js`
- Modify: `ui/app.js`

- [x] Recompose the workbench into a responsive two-column grid with the approved heading, URL field, preference cards, collapsed real advanced options, warning CTA, primary action, and read-only frozen example.
- [x] Use the supplied `evidence-dossier.png` in the example card and `archive-empty.png` only when local analyses are genuinely empty; render real local records otherwise.
- [x] Keep the existing URL parser and field-level error, click-only clipboard read, cancel/loading state, example replay, history navigation, and analysis request payload unchanged.
- [x] When no API Key exists, make the warning/action path “配置 API Key” and do not auto-submit after returning from settings.
- [x] Remove duplicated service messaging from the workbench footer while retaining the top-level connection status and truthful service state.

### Task 5: Implement scoped responsive styling

**Files:**
- Modify: `ui/styles.css`

- [x] Add `.workbench-page` design tokens and card/control styles using the supplied palette, typography, radii, borders, and restrained shadows.
- [x] Align input and example cards, keep the primary action visible in the first viewport at 1303×849 and 1440×900, and avoid URL overflow with `min-width: 0`.
- [x] Collapse to one column below approximately 1120px and visually inspect a 960px window for horizontal overflow or covered statusbar.

### Task 6: Run UI, asset, and desktop verification

**Files:**
- Modify only if verification finds a concrete regression.

- [x] Run `node --test tests/ui-contract.cjs tests/settings-contract.cjs`.
- [x] Run `python -m pytest tests/test_assets.py tests/test_window_contract.py tests/test_local_api.py -q`.
- [x] Run `python -m pytest tests/test_release.py -q`; the test stages and audits a complete distribution including PNGs.
- [x] Start the local client UI preview and capture 1303×849, 1440×900, and 960×800 screenshots.

### Task 7: Review final diff and preserve scope

**Files:**
- Review: `ui/app.js`, `ui/pages/workbench.js`, `ui/styles.css`, `assets/`, `tests/`

- [x] Confirm edits for this task are limited to desktop client files under `软件客户端/`.
- [x] Confirm the supplied sidebar and workbench PNGs are used directly, with no custom vector or replacement illustrations.
- [x] Report changed files, verification commands, screenshots/visual checks, and known limitations.
