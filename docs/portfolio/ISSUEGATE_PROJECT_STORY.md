# IssueGate — Project Story

## Problem
Open-source maintainers are drowned by GitHub issues: bugs, feature requests, duplicates, and
questions all land in one queue. Manually triaging each one — deciding what's actionable, what's a
duplicate, what needs more info — is slow and inconsistent.

## User pain point
A maintainer cannot tell at a glance whether an issue is ready for coding, a duplicate of an existing
report, a question answerable from docs, or simply missing the information needed to act. Wrong
triaging wastes developer time and lets real bugs slip.

## Product design
IssueGate is an **evidence-aware agentic issue triage assistant**. Given a GitHub issue, it retrieves
cutoff-frozen evidence (source code, docs, comments, historical issues), decides a primary route,
and produces a grounded, maintainer-reviewable recommendation.

## Architecture
**Agent reasons, Retrieval grounds, Rules guard, Human confirms.**

- **Agent** (LangGraph, single-agent, budgeted) observes the issue, plans retrieval, retrieves
  evidence, evaluates sufficiency, and decides STOP vs CONTINUE.
- **Retrieval** uses BM25 + BGE-M3 vector fusion (hybrid RRF) over a cutoff/commit-frozen evidence
  snapshot — no future leakage.
- **Deterministic Guardrail** is the safety boundary: `ready_for_coding` admission requires grounded
  code + test + acceptance; every claim must trace to a real evidence ID; `possibly_related` never
  auto-upgrades to `confirmed_duplicate`.
- **Human** confirms duplicate/relation decisions and provides the final quality judgment.

## Evidence-aware Agent (V5)
The core product insight: the agent's job is not "call more tools", it is **knowing when evidence is
enough to stop, when it is not, and when it must admit insufficiency**. V5 added an explicit
Evidence Sufficiency Gate (separating "enough to resolve" from "enough to code"), a Stop/Continue
decision, a budget, and prompt constraints against over-development.

## Human-in-the-loop design
Server-side analysis snapshots + local human review are persisted to SQLite. A maintainer can
confirm/reject a duplicate candidate, correct a decision, and the workflow recovers after refresh.
GitHub is read-only throughout.

## Benchmark evolution
- **V3** (160 real issues): hybrid retrieval candidate recall 53/62; side-candidate routing.
- **V4** (20-case D-real, DeepSeek): found that a richer evidence universe does not help a naive
  agent, and exposed one over-development case (`feature-32076`).
- **V5** (evidence-aware agent): fixed over-development to 0, kept evidence grounding at 100% (0
  ungrounded citations), with a stop/continue decision replacing blind replan loops.
- **V5.6.3 final** (22 Human-Verified real issues): route accuracy 14/22, over-development 0,
  ungrounded citations 0, unsupported plans 0.

## Key evaluation findings
- **Adaptive second-retrieval rescue is rare** in real GitHub issues (NOT_EXERCISED on qualified
  real cases) — most issues are either first-pass-sufficient or genuinely missing info.
- **Over-development is the concrete failure mode the agent must avoid**; a deterministic guardrail +
  a prompt consistency rule eliminated it.
- **Evidence grounding is achievable and reliable** (0 ungrounded citations in the final run).

## Limitations
- Real DeepSeek cost not measured (no public `deepseek-flash` pricing).
- Repository concentration (pandas dominant); curated distribution ≠ production prevalence.
- `decline` and `duplicate_review` routes not represented in the final core.
- `docs_sufficient`, `genuine_reporter_gap`, `related_candidate_hard_negative` are n=2 (qualitative only).
- Adaptive evidence acquisition: implemented + unit-tested, not quantitatively exercised.

## Future work
- Expand the real-issue core with naturalistic cases as they appear.
- Re-run when `deepseek-flash` pricing is available to close the cost gap.
