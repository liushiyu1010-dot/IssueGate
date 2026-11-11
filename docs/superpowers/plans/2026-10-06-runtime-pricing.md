# Runtime Pricing Implementation Plan

> **For agentic workers:** Steps use checkbox (`- [x]`) syntax. Implement the tests first and run each focused check before expanding scope.

**Goal:** Automatically summarize real model token usage and reference cost after each live analysis, while separating estimates from provider billing and retaining manual estimation.

**Architecture:** Capture provider cache-token fields and request timestamps in existing `model_calls`; mark API result-cache responses in an HTTP header. Add a pure browser/CommonJS pricing helper that calculates per-call estimates and session totals from usage metadata, then render that data in a new primary runtime ledger above the existing manual calculator.

**Tech Stack:** FastAPI, Pydantic, vanilla JavaScript, Node `node:test`, pytest, Playwright browser smoke checks.

---

### Task 1: Capture auditable runtime usage

**Files:**
- Modify: `issuegate/deepseek.py`
- Modify: `issuegate/api.py`
- Test: `tests/test_deepseek.py`
- Test: `tests/test_api.py`

- [x] Add a provider-response test asserting `prompt_cache_hit_tokens`, `prompt_cache_miss_tokens`, and an aware request timestamp are present in `call_records`.
- [x] Run the focused test and confirm it fails because these fields are not currently recorded.
- [x] Add those fields from `usage` and record the request start time in UTC on successful and timeout records.
- [x] Add an API test showing new analysis responses carry `X-IssueGate-Result-Cache: miss` and repeated cached responses carry `hit`.
- [x] Run the focused DeepSeek and API tests.

### Task 2: Add a testable cost aggregation module

**Files:**
- Create: `portfolio/pricing-runtime.js`
- Test: `tests/pricing_runtime.cjs`

- [x] Write Node tests for multi-call/model aggregation, off-peak/peak conversion using configured `Asia/Shanghai` time windows, cache hit/miss pricing, reasoning-token non-duplication, cache-split-missing fallback, unknown model, and missing usage.
- [x] Run `node --test tests/pricing_runtime.cjs` and confirm it fails because the helper does not exist.
- [x] Implement a pure helper that returns detailed calls, completeness state, and totals without reading browser globals.
- [x] Run the focused Node tests and confirm all cases pass.

### Task 3: Show runtime usage and keep estimates separate

**Files:**
- Modify: `portfolio/index.html`
- Modify: `portfolio/app.js`
- Modify: `portfolio/pricing.css`
- Modify: `portfolio/config.js`
- Test: `tests/pricing_runtime.cjs`

- [x] Add a runtime ledger section with empty, loading, measured, partial, local-rules, replay, result-cache, and failed states.
- [x] On a fresh successful live API response, aggregate `model_calls`, render per-call model/stage/token/rate/cost rows, and save only anonymous usage metadata in `sessionStorage`.
- [x] Deduplicate session totals by `analysis_id`; on result-cache reuse, report no new calls and add no charge.
- [x] On failure or incomplete usage, explain that usage is unavailable and must be checked in DeepSeek billing; never convert missing fields to zero.
- [x] Keep the existing manual calculator intact inside a collapsed “手动试算” disclosure and preserve the static hero as a clearly labeled example.
- [x] Apply the official 2026 holiday and makeup-workday calendar; leave uncovered-year peak windows pending verification.
- [x] Run browser checks at 1440px, 1280px, and 390px; verify no pricing overflow and no pricing-styles impact on `home`, `demo`, `architecture`, and `about`.

### Task 4: Final verification

**Files:** all files above.

- [x] Run focused pytest coverage for provider usage and API cache headers.
- [x] Run Node pricing-runtime tests.
- [x] Run `node --check portfolio/app.js` and `git diff --check`.
- [x] Use the browser to verify a new model result populates the ledger, cache reuse does not increment totals, local/replay states do not appear as charges, and the manual calculator remains interactive.
