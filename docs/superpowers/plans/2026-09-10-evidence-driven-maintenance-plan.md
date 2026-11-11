# IssueGate Evidence-Driven Maintenance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-subagents (recommended) or $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking via update_plan.

**Goal:** Upgrade IssueGate from shallow rule triage to a DeepSeek-powered maintainer decision card and evidence-backed development maintenance plan.

**Architecture:** Use two typed DeepSeek calls inside the existing LangGraph. The first extracts technical clues and selects bounded retrieval; GitHub tools then collect historical discussion, documents, and verified code context; the second produces the two-layer result. Deterministic backend checks continue to control public-repository access, paths, citations, admission, budgets, and fallback.

**Tech Stack:** Python 3.12, FastAPI, LangGraph, HTTPX, Pydantic v2, SQLite FTS5, DeepSeek OpenAI-compatible API, pytest, HTML/CSS/JavaScript.

**Spec:** `docs/superpowers/specs/2026-09-10-evidence-driven-maintenance-design.md`

---

### Task 1: Add two-layer domain contracts

**Files:**
- Modify: `issuegate/domain.py`
- Modify: `tests/test_domain.py`

- [ ] Write failing tests for `AnalysisMode`, `MaintainerDecision`, `ConfidenceBreakdown`, `RootCauseHypothesis`, `AffectedCode`, and `MaintenancePlan`.

```python
def test_ready_decision_requires_verified_code_evidence():
    with pytest.raises(ValueError, match="code evidence"):
        make_result(disposition="ready_for_coding", affected_code=[{"path": "guessed.py", "evidence_id": "missing"}])

def test_fallback_cannot_claim_deep_maintenance_plan():
    with pytest.raises(ValueError, match="fallback"):
        make_result(analysis_mode="rule_fallback", maintenance_plan=complete_plan())
```

- [ ] Run `.\.venv\Scripts\python.exe -m pytest tests/test_domain.py -q`; confirm failure because the new contracts are absent.
- [ ] Implement the six models and extend `Evidence` with `path`, line range, `commit_sha`, and `retrieved_at`.
- [ ] Add validators: all rationale/hypothesis/path references must exist; affected paths must match code Evidence; `ready_for_coding` requires a verification path, code evidence, tests, and acceptance criteria; fallback cannot include a maintenance plan.
- [ ] Run focused and full tests.
- [ ] Stage `issuegate/domain.py tests/test_domain.py`.

---

### Task 2: Extract technical clues before asking questions

**Files:**
- Create: `issuegate/clues.py`
- Create: `tests/test_clues.py`

- [ ] Write failing tests using LangGraph #8859 and #8861 excerpts.

```python
def test_extracts_existing_technical_evidence():
    clues = extract_clues("perf O(tasks^2)", "libs/langgraph/pregel/_runner.py:131 scans self.done; pytest tests/test_runner.py -q")
    assert clues.paths == ["libs/langgraph/pregel/_runner.py"]
    assert "self.done" in clues.symbols
    assert clues.commands == ["pytest tests/test_runner.py -q"]

def test_feature_proposal_does_not_require_bug_fields():
    clues = extract_clues("Could durable memory be supported?", "Add an optional adapter.")
    assert clues.missing_bug_fields == []
```

- [ ] Run the focused test and confirm import failure.
- [ ] Implement `TechnicalClues`, safe repository-relative path parsing, symbols, exceptions, commands, benchmarks, complexity, versions, platforms, reproduction, proposed fixes, and proposal points.
- [ ] Implement `merge_clues()` so model clues can add information but cannot delete rule-extracted facts.
- [ ] Run focused and full tests; stage the new files.

---

### Task 3: Implement the DeepSeek boundary

**Files:**
- Create: `issuegate/deepseek.py`
- Create: `tests/test_deepseek.py`
- Modify: `.env.example`

- [ ] Write failing transport tests for the retrieval plan, synthesis response, timeout, empty `choices`, null content, malformed JSON, and API-key redaction.

```python
@pytest.mark.asyncio
async def test_retrieval_call_returns_typed_plan():
    plan = await client.plan_retrieval(issue, clues)
    assert plan.category == "performance"
    assert plan.requested_tools == ["history", "code"]

@pytest.mark.asyncio
async def test_invalid_response_is_controlled():
    with pytest.raises(ModelResponseError, match="choices"):
        await empty_choices_client.plan_retrieval(issue, clues)
```

- [ ] Confirm RED with `.\.venv\Scripts\python.exe -m pytest tests/test_deepseek.py -q`.
- [ ] Implement `DeepSeekClient` using `https://api.deepseek.com`, default model `deepseek-chat`, temperature `0.1`, JSON response format, 30-second request timeout, and strict Pydantic response schemas.
- [ ] Keep separate prompts for clue/retrieval planning and evidence-bound synthesis. The first cannot decide admission; the second must label facts, hypotheses, risks, and open questions.
- [ ] Add only empty values to `.env.example`: `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL=deepseek-chat`, `DEEPSEEK_BASE_URL=https://api.deepseek.com`.
- [ ] Run focused/full tests and stage the three files. Never place a real key in a command, file, fixture, log, or commit.

---

### Task 4: Retrieve discussion snapshots and verified code context

**Files:**
- Modify: `issuegate/github.py`
- Modify: `issuegate/service.py`
- Modify: `issuegate/store.py`
- Modify: `tests/test_github.py`
- Modify: `tests/test_service.py`
- Modify: `tests/test_store.py`

- [ ] Write failing tests for cutoff-filtered comments, commit SHA resolution, source-file reads, five-file limits, and path traversal.

```python
@pytest.mark.parametrize("path", ["../secret", "/etc/passwd", "https://evil.test/x.py"])
def test_rejects_non_repository_paths(path):
    with pytest.raises(ValueError, match="repository-relative"):
        validate_repo_path(path)

@pytest.mark.asyncio
async def test_code_evidence_is_immutable_and_traceable():
    item = await client.fetch_code_file("a", "b", "src/store.py", ref="abc123")
    assert item.path == "src/store.py"
    assert item.commit_sha == "abc123"
```

- [ ] Confirm RED in the three focused test files.
- [ ] Implement `fetch_issue_discussion(..., cutoff, comment_limit=20)`, `resolve_commit_sha()`, `search_code_paths(..., limit=5)`, `fetch_code_file(..., max_chars=8000)`, and strict `validate_repo_path()`.
- [ ] Limit concurrent reads to five, total source context to 30,000 characters, and all reads to the target public repository.
- [ ] Persist enriched code/snapshot metadata in an ordinary companion table so existing FTS databases migrate safely.
- [ ] Run focused/full tests and stage all six files.

---

### Task 5: Replace the shallow graph with two-stage dynamic retrieval

**Files:**
- Modify: `issuegate/agent.py`
- Modify: `issuegate/service.py`
- Modify: `issuegate/heuristics.py`
- Modify: `tests/test_agent.py`
- Modify: `tests/test_heuristics.py`

- [ ] Write failing tests for these workflows: performance issue → history + referenced code; sufficient evidence → early stop; irrelevant docs → no docs answer; model error → labeled fallback without maintenance plan; six-call/45-second limits remain enforced.

```python
@pytest.mark.asyncio
async def test_performance_issue_builds_code_grounded_plan():
    result = await agent.analyze(issue.url)
    assert tools.calls == ["fetch", "history", "code"]
    assert result.analysis_mode == "deepseek"
    assert result.maintenance_plan.affected_code[0].path.endswith("_runner.py")

@pytest.mark.asyncio
async def test_model_failure_is_explicit_fallback():
    result = await failing_agent.analyze(issue.url)
    assert result.analysis_mode == "rule_fallback"
    assert result.maintenance_plan is None
```

- [ ] Confirm RED.
- [ ] Implement nodes: `fetch -> extract_rules -> model_plan -> bounded retrieval loop -> validate_evidence -> model_synthesis -> enforce_admission -> finish`.
- [ ] Prevent duplicate normalized tool queries; stop on sufficient evidence, exhausted budget, or insufficient remaining time.
- [ ] Add `performance` and `test_flake` categories. Credit file paths, commands, benchmarks, and author root-cause hypotheses as evidence. Feature proposals use value/scope/integration/governance criteria instead of Bug fields.
- [ ] Require directly relevant quoted documentation before `docs_help`; otherwise return the real evidence gap.
- [ ] Run focused/full tests and stage the five files.

---

### Task 6: Calculate explainable confidence and enforce the plan

**Files:**
- Create: `issuegate/confidence.py`
- Create: `tests/test_confidence.py`
- Modify: `issuegate/agent.py`

- [ ] Write failing tests for weighted components and unsupported claims.

```python
def test_total_is_derived_from_verified_components():
    result = calculate_confidence(.9, .8, 1.0, 1.0, 1.0)
    assert result.total == pytest.approx(.94)

def test_model_cannot_supply_total_confidence():
    assert "confidence" not in SynthesisDraft.model_fields
```

- [ ] Confirm RED.
- [ ] Implement deterministic weights: classification 20%, completeness 20%, evidence relevance 30%, code localization 20%, constraint satisfaction 10%.
- [ ] Before return, remove unsupported rationale, downgrade unsupported causes to hypotheses, remove nonexistent paths, and downgrade failed `ready_for_coding` results with warnings.
- [ ] Run focused/full tests and stage the three files.

---

### Task 7: Present the two-layer result

**Files:**
- Modify: `issuegate/api.py`
- Modify: `issuegate/web/index.html`
- Modify: `issuegate/web/app.js`
- Modify: `issuegate/web/styles.css`
- Modify: `tests/test_api.py`

- [ ] Write failing API tests asserting `analysis_mode`, decision, confidence breakdown, and maintenance plan. Assert fallback mode has no plan.
- [ ] Confirm RED.
- [ ] Render: mode banner; disposition/priority/impact/sufficiency; confidence components; evidence-linked actions; hypotheses with fact/hypothesis labels; verified code paths/SHA; recommended and alternative approaches; steps; tests; acceptance; risks; open questions; copyable Coding Agent packet.
- [ ] Keep all model content in `textContent` or the existing escaping path. Add states for no code evidence, rejected plan, fallback, limit, and timeout.
- [ ] Run API/full tests, start Uvicorn, inspect desktop/mobile layouts, and stage all files.

---

### Task 8: Evaluate value on 20 real Issue snapshots

**Files:**
- Add: `issuegate/resources/real_audit_cases.jsonl`
- Modify: `issuegate/resources/__init__.py`
- Modify: `issuegate/evaluation.py`
- Modify: `issuegate/cli.py`
- Modify: `tests/test_evaluation.py`
- Modify: `tests/test_resources.py`

- [ ] Write failing schema tests requiring unique case ID, public source URL, timezone-aware cutoff, immutable commit SHA, review notes, gold category/disposition, and no post-cutoff evidence.
- [ ] Add 20 public snapshots: six bugs, four performance issues, three test flakes, three feature proposals, two questions, and two documentation issues. Include LangGraph #8871, #8881, #8859, and #8861.
- [ ] Write failing tests that execute `rules`, `direct_llm`, `fixed_retrieval`, and `dynamic_agent` on every case and return exactly 80 records.
- [ ] Add metrics: decision adoption, plan executability, unnecessary-question rate, irrelevant-citation rate, path accuracy, supported-hypothesis rate, latency, model tokens, and logical tools.
- [ ] Run the untouched audit once, classify every zero-score result, make one bounded improvement for the largest failure class, and rerun the full set.
- [ ] Stage dataset, loaders, runner, CLI, and tests. Do not write measured percentages until produced by this command.

---

### Task 9: Documentation, packaging, and independent verification

**Files:**
- Modify: `README.md`
- Modify: `pyproject.toml`
- Modify: `Dockerfile`

- [ ] Document DeepSeek setup without a real key, model responsibilities, fallback, retrieval limits, metric definitions, and measured results with synthetic/real labels.
- [ ] Run:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m compileall -q issuegate
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m issuegate.cli demo
.\.venv\Scripts\python.exe -m issuegate.cli evaluate
.\.venv\Scripts\python.exe -m issuegate.cli audit
git diff --check
git diff --cached --check
```

- [ ] Verify `/api/health`, `/api/demo`, DeepSeek `/api/analyze`, and controlled fallback through HTTP.
- [ ] Build and install a wheel into an isolated target; run demo, evaluation, audit, and resource loading outside the source checkout.
- [ ] Request independent review of prompt injection, credentials, path traversal, citations, unsupported hypotheses, model failures, evaluation leakage, UI escaping, and README claims.
- [ ] Stage all final files. Commits remain blocked until a real Git username and email are configured; never invent them.

---

## Completion gates

- DeepSeek and fallback paths both pass automated and HTTP tests.
- Rule fallback is visibly labeled and contains no speculative development plan.
- Every displayed code path exists at the referenced SHA.
- Every external conclusion and hypothesis maps to valid evidence.
- The dynamic strategy runs on 20 untouched real snapshots.
- Acceptance targets are measured rather than copied from the design.
- No credential, database, model response, or generated audit artifact is tracked.

## Plan self-review

- All design requirements map to Tasks 1–9.
- No TBD, TODO, placeholder result, or undefined implementation decision remains.
- Domain and clue types are introduced before DeepSeek, retrieval, graph, UI, and evaluation use them.
- Automatic repository writes remain outside scope.

## Next skill

`$superpower-executing-plans` for inline execution in the current project. Subagent execution requires an explicit user request.
