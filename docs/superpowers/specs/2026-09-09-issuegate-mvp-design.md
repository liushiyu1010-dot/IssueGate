# IssueGate MVP Design

## Product goal

IssueGate is a read-only GitHub Issue triage and development-admission assistant for maintainers of active open-source repositories. It classifies a new Issue, identifies missing context, searches repository documentation and historical Issues, cites evidence, and routes the Issue to documentation help, information request, duplicate review, or coding-ready work.

## MVP scope

- Analyze one public GitHub repository and Issue URL at a time.
- Fetch the target Issue and repository metadata through the GitHub API, and reject private repositories before indexing or model enhancement.
- Index repository markdown documentation and historical Issues in SQLite FTS5.
- Dynamically decide whether documentation search, historical Issue search, or clarification is needed.
- Produce a structured evidence card and, for valid bugs, a Coding Agent handoff packet.
- Remain read-only. Users review and copy suggested replies manually.
- Run without an LLM key using deterministic heuristics; optionally use an OpenAI-compatible model to polish the conclusion, next action, and reply draft without changing backend decisions.
- Include a local demo dataset and an offline evaluation command.

## User flow

1. User enters a GitHub Issue URL and optional token.
2. The UI shows the analysis stages.
3. The service fetches the Issue, extracts structured context, and selects search tools.
4. The service returns classification, missing information, related Issues, document evidence, route, confidence, next action, reply draft, and optional coding packet.
5. The user reviews source links and copies or edits the reply.

## Decision rules

- Usage questions search documentation first.
- Reproducible bug reports search historical Issues first.
- Incomplete bug reports generate clarification requests and may still search for strong duplicate candidates.
- Feature requests search historical proposals but never produce a coding-ready packet automatically.
- A coding-ready route requires bug classification, sufficient reproduction information, and no confirmed duplicate.
- External claims must reference evidence IDs that map to real URLs.
- The agent stops after six tool calls, five Issue candidates, sufficient evidence, or a 45-second deadline.

## Evaluation

The evaluation runner compares direct generation, fixed retrieval, and dynamic-agent strategies over JSONL cases. It reports adoption score, citation support proxy, duplicate precision/recall/F1, latency, and tool-call count. Historical cases carry a cutoff timestamp so later comments and resolutions are excluded.

## Architecture

- `issuegate/domain.py`: typed domain objects and output schema.
- `issuegate/github.py`: GitHub URL parsing and read-only API client.
- `issuegate/store.py`: SQLite/FTS5 indexing and retrieval.
- `issuegate/heuristics.py`: deterministic classification, completeness, routing, and drafting.
- `issuegate/agent.py`: LangGraph orchestration and execution budget.
- `issuegate/service.py`: application use cases and demo mode.
- `issuegate/api.py`: FastAPI endpoints and static UI hosting.
- `issuegate/evaluation.py`: repeatable offline comparison metrics.

## Acceptance criteria

- `pytest` covers URL parsing, completeness checks, FTS retrieval, routing, citation integrity, budget behavior, API demo analysis, and evaluation metrics.
- `python -m issuegate.cli demo` prints a structured recommendation without network or API keys.
- `uvicorn issuegate.api:app` serves an interactive Chinese UI.
- README documents setup, architecture, product decisions, API usage, evaluation, and resume-safe claims.
