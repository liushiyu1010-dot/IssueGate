# Shared Analysis Task API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Make the production backend serve the same asynchronous analysis-task API already used by the current website and the V1.2.5 desktop client, with both paths running the existing IssueGate analysis core.

**Architecture:** Add an in-process, bounded task registry with idempotency-key lookup, status polling, and cancellation. Run `analyze_github_issue` through the existing model catalog, concurrency guard, and `ReviewStore`; expose only safe task snapshots. Carry BGE-M3 query diagnostics through the result model and SQLite snapshot so the website and desktop can verify the actual analysis path. Keep the website files and UI unchanged.

**Tech Stack:** FastAPI, asyncio, Pydantic, SQLite-backed `ReviewStore`, pytest, Docker, SSH/SFTP.

---

### Task 1: Lock the task API contract with backend tests

**Files:**
- Modify: `tests/test_api.py`
- Test: `tests/test_api.py`

- [ ] Add a test that posts a valid GitHub Issue URL with `Idempotency-Key`, expects HTTP 202 and a `queued` task ID, then polls until `succeeded` and verifies the saved `AnalysisResult` is returned.
- [ ] Add a test that repeats the same key and request and receives the same task ID without a second analysis call; reuse the key with a different request and expect HTTP 409.
- [ ] Add tests for failed model execution returning a terminal `failed` task with a safe `error_code` and `error_summary`, and for cancelling a queued task by task ID or idempotency key.
- [ ] Run `..\\.venv\\Scripts\\python.exe -m pytest tests/test_api.py -q`; first confirm the new route tests fail because `/api/analysis-tasks` is missing.

### Task 2: Preserve truthful BGE-M3 diagnostics in analysis results

**Files:**
- Modify: `issuegate/domain.py`
- Modify: `issuegate/retrieval.py`
- Modify: `issuegate/agent.py`
- Test: `tests/test_api.py`

- [ ] Add optional `embedding_provider`, nonnegative `semantic_query_count`, and nonnegative `vector_hit_count` fields to `AnalysisResult`.
- [ ] Count actual semantic query embeddings and accepted vector hits in `HybridRetriever`; do not count indexing embeddings as query calls.
- [ ] Populate the three result fields from the active retriever in `IssueGateAgent`, leaving defaults when the retriever is unavailable.
- [ ] Verify a `ReviewStore.save_analysis` round trip keeps all three fields and the existing synchronous `/api/analyze` response shape remains valid.

### Task 3: Add the asynchronous task registry and routes

**Files:**
- Create: `issuegate/analysis_tasks.py`
- Modify: `issuegate/api.py`
- Modify: `tests/test_api.py`

- [ ] Store task ID, idempotency key, request fingerprint, model, status, stage, result, safe error fields, timestamps, and runner task in a lock-protected registry; expire completed entries after one hour and cap retained entries at 512.
- [ ] Implement `POST /api/analysis-tasks`: validate the URL, model catalog, and 8–200 character ASCII idempotency key; return the existing task for an identical retry; reject key reuse with a different request; reserve the existing production rate/concurrency slot; respond HTTP 202 before analysis finishes.
- [ ] Implement `GET /api/analysis-tasks/{task_id}` with `queued`, `running`, `succeeded`, `failed`, and `cancelled` snapshots; serialize successful results from the saved `AnalysisResult`.
- [ ] Implement `POST /api/analysis-tasks/{task_id}/cancel` and `POST /api/analysis-tasks/cancel` using `Idempotency-Key`; cancellation must be idempotent and must release an acquired analysis slot exactly once.
- [ ] Run task analysis through `analyze_github_issue` and `ReviewStore.save_analysis`, matching the server-owned credential behavior of `/api/analyze`; map known analysis errors to stable safe codes and summaries.
- [ ] Add `Idempotency-Key` to allowed CORS request headers. Do not change website HTML, CSS, or JavaScript.
- [ ] Run `..\\.venv\\Scripts\\python.exe -m pytest tests/test_api.py -q` and the current portfolio task-flow contract test.

### Task 4: Verify and publish V1.2.5 and the backend

**Files / artifacts:**
- Modify only backend implementation and tests listed above.
- Generate V1.2.5 artifacts inside `软件客户端\\dist`.
- Upload versioned release files under `/opt/issuegate/portfolio/downloads`; preserve all existing releases.

- [ ] Build and audit the V1.2.5 directory ZIP and standalone EXE from the isolated V1.2.2 source copy; compare UI/assets against V1.2.2 and verify its EXE hash is unchanged.
- [ ] Build the backend image from the current project source, tag the deployed image for rollback, and preserve `/var/lib/issuegate`, `.env`, Caddy configuration, and `issuegate-proxy`.
- [ ] Deploy the new image, verify `/api/health`, `/api/models`, `POST`/`GET` task behavior with one controlled online analysis, and verify the new versioned download URL and SHA-256.

**Verification commands:**
- `..\\.venv\\Scripts\\python.exe -m pytest tests/test_api.py -q`
- `node tests/portfolio_task_flow.cjs`
- `python 软件客户端\\.build-v1.2.5\\source\\软件客户端\\build.py --verify 软件客户端\\dist\\IssueGate Desktop v1.2.5`
- `python 软件客户端\\.build-v1.2.5\\source\\软件客户端\\build.py --single-file --verify 软件客户端\\dist\\IssueGate-Desktop-v1.2.5-windows-x64.exe`

