# IssueGate Web UX Upgrade Implementation Plan

**Goal:** Implement the user's attached 40-part UX specification without changing Agent, retrieval, prompts, guardrails, benchmark or metrics.

**Architecture:** Keep the static Portfolio and existing FastAPI contracts. Read the existing `/api/models` catalog, pass its selected ID to `AnalysisRequest.model`. Use a pure presentation helper for route-aware replies and evidence provenance. No extra model requests or GitHub writes.

**Tech stack:** HTML/CSS, vanilla JavaScript, Node tests, Playwright browser checks, existing Python runtime.

## Audit and design decisions

- Current container is 1180px; evidence uses 10–13px fonts and unbounded vertical cards. Use 1480px container, 32–40px gutters, 16px body, result-first dashboard with 38/62 columns.
- Live currently inherits Replay data and missing booleans become false/true. Start in Live with empty results. Clear all panels at request start and failure; protect against late responses when changing mode.
- `/api/models` already exists; names must come from it. A fallback catalog is labelled as unverified, and disabled LLM mode must be disclosed.
- `decision` is already post-guardrail; pre-guardrail model disposition is not returned. Show this limitation instead of inventing an original recommendation. Checklist describes returned evidence/plan fields, not a separate execution log.
- Reply uses final route, actual missing information, supported source references and grounded affected-code paths. English uses English framing and preserves verbatim source facts with a clear label; deterministic templates cannot reliably translate arbitrary returned prose.
- Replay is a frozen demonstration with incomplete fields. Missing evaluation fields remain unknown.

## Tasks and verification

- [x] Preserve protected-file hashes and original Portfolio copies; inspect API and model catalog.
- [x] Add regression checks for reply grounding, current-vs-historical evidence, unknown fields, initial/loading/error/mode state isolation. First run must expose missing behavior.
- [x] Modify `portfolio/index.html`, `styles.css`, `app.js`; add `portfolio/presentation.js`. Keep other pages' content and metrics unchanged. URL-only form, catalog selector, truthful timeline, summary, evidence tabs/details, policy gate and editable bilingual reply with clipboard fallback.
- [x] Run Node presentation tests and Playwright integration tests (including stale results, clipboard rejection and HTTP error). Start local services; submit the real langgraph issue through the browser and capture actual API result.
- [x] Inspect screenshots at 1440/1600/1920 plus overflow checks at 1024/1366/mobile. Verify protected hashes and write `docs/portfolio/IssueGate-Web-UX-Upgrade-Report.md` with explicit readiness and actual limitations.

No commits or core expansion are part of this request. Preserve the substantial pre-existing staged and unstaged work.
