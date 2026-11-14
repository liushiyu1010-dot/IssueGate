# IssueGate MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-subagents (recommended) or $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking via update_plan.

**Goal:** Build a locally runnable, read-only GitHub Issue triage Agent with evidence-backed recommendations, a coding handoff packet, an interactive UI, and offline evaluation.

**Architecture:** A FastAPI application exposes a small domain service. LangGraph orchestrates read-only GitHub and SQLite FTS5 tools, while deterministic heuristics provide an API-key-free baseline and stable tests. A static HTML interface consumes the JSON API, and a CLI supports demo and evaluation workflows.

**Tech Stack:** Python 3.12, FastAPI, LangGraph, HTTPX, Pydantic, SQLite FTS5, pytest, HTML/CSS/JavaScript.

---

### Task 1: Project foundation and domain contracts

**Files:**
- Create: `pyproject.toml`
- Create: `issuegate/__init__.py`
- Create: `issuegate/domain.py`
- Test: `tests/test_domain.py`

- [x] Write failing tests that construct an Issue, validate evidence IDs, and serialize an AnalysisResult.
- [x] Run `pytest tests/test_domain.py -q` and confirm imports or types fail because production code does not exist.
- [x] Implement enums and Pydantic models for Issue, Evidence, RelatedIssue, CodingPacket, AnalysisRequest, and AnalysisResult.
- [x] Run the test and full suite; require exit code 0.

### Task 2: GitHub read-only client

**Files:**
- Create: `issuegate/github.py`
- Test: `tests/test_github.py`

- [x] Write failing tests for supported Issue URLs, invalid URLs, response mapping, cutoff filtering, and API error translation.
- [x] Run the focused tests and confirm the missing client failure.
- [x] Implement URL parsing plus an injected-transport async client for repository metadata, Issue search, and markdown documents.
- [x] Run focused and full tests; require exit code 0.

### Task 3: Local evidence index

**Files:**
- Create: `issuegate/store.py`
- Test: `tests/test_store.py`

- [x] Write failing tests for indexing documents/Issues, FTS search, repository isolation, and cutoff filtering.
- [x] Run focused tests and confirm the store is missing.
- [x] Implement SQLite schema, FTS5 tables, upsert methods, and ranked searches returning typed evidence.
- [x] Run focused and full tests; require exit code 0.

### Task 4: Product rules and drafting

**Files:**
- Create: `issuegate/heuristics.py`
- Test: `tests/test_heuristics.py`

- [x] Write failing tests for classification, missing fields, four route outcomes, three-level duplicate decisions, confidence, and reply/coding-packet generation.
- [x] Run focused tests and confirm missing behavior.
- [x] Implement deterministic Chinese/English heuristics with explicit evidence requirements.
- [x] Run focused and full tests; require exit code 0.

### Task 5: Dynamic Agent orchestration

**Files:**
- Create: `issuegate/agent.py`
- Create: `issuegate/service.py`
- Test: `tests/test_agent.py`

- [x] Write failing tests using in-memory tools for documentation-first, history-first, clarification, evidence integrity, and six-call budget behavior.
- [x] Run focused tests and confirm missing Agent.
- [x] Build a LangGraph state graph with fetch, inspect, search, synthesize, and final validation nodes; expose a service with network and demo modes.
- [x] Run focused and full tests; require exit code 0.

### Task 6: API and interactive UI

**Files:**
- Create: `issuegate/api.py`
- Create: `issuegate/web/index.html`
- Create: `issuegate/web/app.js`
- Create: `issuegate/web/styles.css`
- Test: `tests/test_api.py`

- [x] Write failing API tests for health, demo analysis, validation errors, and structured output.
- [x] Run focused tests and confirm missing routes.
- [x] Implement FastAPI routes and a Chinese evidence-card UI with loading and error states.
- [x] Run focused and full tests; require exit code 0.

### Task 7: Evaluation and demo assets

**Files:**
- Create: `issuegate/evaluation.py`
- Create: `issuegate/cli.py`
- Create: `issuegate/resources/demo_repository.json`
- Create: `issuegate/resources/eval_cases.jsonl`
- Test: `tests/test_evaluation.py`

- [x] Write failing tests for adoption rate, citation support, duplicate precision/recall/F1, average latency, and strategy comparison.
- [x] Run focused tests and confirm missing metrics.
- [x] Implement the evaluation runner, CLI commands, and reproducible sample data.
- [x] Run focused and full tests; require exit code 0.

### Task 8: Documentation and end-to-end verification

**Files:**
- Create: `README.md`
- Create: `.env.example`
- Create: `.gitignore`
- Create: `Dockerfile`

- [x] Document product rationale, screenshots placeholder-free UI instructions, architecture, setup, configuration, API examples, evaluation protocol, and honest resume reporting.
- [x] Install the package in a local virtual environment.
- [x] Run `pytest -q`, `python -m issuegate.cli demo`, `python -m issuegate.cli evaluate`, and an HTTP health/demo smoke test.
- [x] Inspect the final file tree and verify no secret, cache, database, or virtual-environment artifacts are tracked.

## Verification

- `pytest -q`
- `python -m issuegate.cli demo`
- `python -m issuegate.cli evaluate`
- Start `uvicorn issuegate.api:app --host 127.0.0.1 --port 8000`, then request `/api/health` and `/api/demo`.

## Next skill

`$superpower-executing-plans`
