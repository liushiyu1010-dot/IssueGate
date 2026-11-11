# DeepSeek Model Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-subagents (recommended) or $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking via update_plan.

**Goal:** Add a secure web model selector backed by the DeepSeek account's `/models` endpoint, with a deterministic fallback and request-level model validation.

**Architecture:** A focused `issuegate/models.py` module owns remote discovery, normalization, labels, fallback data, and validation. FastAPI exposes that data to the browser, while the analysis service creates an enhancer with the selected allowed model. The browser never receives the API key.

**Tech Stack:** Python 3.11+, FastAPI, Pydantic, httpx, pytest, vanilla HTML/CSS/JavaScript

---

### Task 1: Model catalog domain and discovery client

**Files:**
- Create: `issuegate/models.py`
- Modify: `issuegate/domain.py`
- Create: `tests/test_models.py`

- [x] **Step 1: Write failing tests** for parsing unique string IDs, selecting the configured default, using `deepseek-flash` fallback, and returning a safe fallback on missing key or upstream failure.
- [x] **Step 2: Run `\.\.venv\Scripts\python.exe -m pytest tests/test_models.py -q`** and confirm imports or assertions fail because the catalog does not exist.
- [x] **Step 3: Add `ModelOption` and `ModelCatalog` Pydantic models**, then implement `DeepSeekModelCatalog` with `fallback()`, `list_models()`, normalization, friendly metadata, a five-second timeout, and no propagation of upstream bodies.
- [x] **Step 4: Re-run `\.\.venv\Scripts\python.exe -m pytest tests/test_models.py -q`** and confirm all catalog tests pass.

### Task 2: API and analysis request wiring

**Files:**
- Modify: `issuegate/domain.py`
- Modify: `issuegate/api.py`
- Modify: `issuegate/service.py`
- Modify: `tests/test_api.py`
- Modify: `tests/test_service.py`

- [x] **Step 1: Write failing API tests** asserting `GET /api/models` structure and that invalid submitted model IDs return 422.
- [x] **Step 2: Write a failing service test** asserting a valid request-level model reaches `LLMEnhancer` while the environment default remains the fallback.
- [x] **Step 3: Run the focused API and service tests** and confirm failures are caused by missing model fields/endpoints.
- [x] **Step 4: Add `model: str | None` to `AnalysisRequest`, expose `GET /api/models`, validate submitted IDs through `DeepSeekModelCatalog`, and pass the chosen model into `analyze_github_issue()` and `LLMEnhancer`.
- [x] **Step 5: Re-run the focused tests** and confirm they pass.

### Task 3: Web selector and secure request payload

**Files:**
- Modify: `issuegate/web/index.html`
- Modify: `issuegate/web/app.js`
- Modify: `issuegate/web/styles.css`
- Modify: `tests/test_api.py`

- [x] **Step 1: Add a failing homepage test** for the `modelSelect` control and a source/status element.
- [x] **Step 2: Run the homepage test** and confirm it fails because the elements are absent.
- [x] **Step 3: Add the selector markup and styles.** On `DOMContentLoaded`, fetch `/api/models`, render escaped options, select `default_model`, show remote/fallback/rule-mode status, and include `model` in `/api/analyze`. Keep `/api/demo` unchanged.
- [x] **Step 4: Re-run API tests** and confirm the page contract passes.

### Task 4: Defaults and documentation

**Files:**
- Modify: `start-deepseek.ps1`
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `tests/test_resources.py`

- [x] **Step 1: Add a failing resource/config test** asserting the launcher and example environment use `deepseek-flash` and the README explains dynamic account model discovery.
- [x] **Step 2: Run that test** and confirm it fails on the old `deepseek-chat` or OpenAI default.
- [x] **Step 3: Update defaults and setup documentation** without adding a real credential. Explain the difference between fallback options and the authenticated account list.
- [x] **Step 4: Re-run resource/config tests** and confirm they pass.

### Task 5: Regression and browser verification

**Files:**
- Modify only files required by failures found here.

- [x] **Step 1: Run `\.\.venv\Scripts\python.exe -m pytest -q`** and fix only regressions caused by this feature.
- [x] **Step 2: Start IssueGate on an unused local port without a key** and verify `/api/models` returns fallback mode and the page remains usable.
- [x] **Step 3: Verify with a locally entered key** that no key appears in `/api/models`, HTML, logs, or request payload, and that changing the selector changes only the submitted model ID.
- [x] **Step 4: Review the final diff** for accidental credentials, unsupported model claims, and unrelated changes.
