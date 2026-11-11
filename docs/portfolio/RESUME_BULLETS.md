# IssueGate — Resume Bullets

## 2-line version
Designed IssueGate, an evidence-aware agentic GitHub-issue triage assistant that combines hybrid
retrieval with a deterministic safety guardrail and human-in-the-loop review; shipped a
Human-Verified 22-case real-issue benchmark with 0 over-development and 100% evidence grounding.

## Standard 3-bullet version
- Designed and built an **agentic issue-triage product** (LangGraph + DeepSeek + BGE-M3 hybrid
  retrieval) that retrieves cutoff-frozen evidence and decides whether an issue is ready for coding,
  a duplicate, answerable from docs, or missing information.
- Defined a **deterministic safety boundary** (ready-for-coding admission, evidence-grounding, no
  auto-confirm-duplicate) and a **human review loop** persisted to SQLite, keeping GitHub read-only.
- Ran a **Human-Verified 22-case real-issue evaluation** (14/22 route accuracy, 0 over-development,
  0 ungrounded citations, 0 unsupported plans) and drove a multi-round benchmark-design audit that
  retired the balanced-strata model in favor of a two-layer route + capability-tag design.

## Detailed interview version
**What**: IssueGate is an evidence-aware agent that triages GitHub issues for open-source maintainers.
Given an issue, it fetches cutoff/commit-frozen evidence (source code, docs, comments, historical
issues) via BM25 + BGE-M3 hybrid retrieval, plans retrieval, evaluates evidence sufficiency, and
emits a grounded recommendation (needs_info / ready_for_coding / docs_help / duplicate_review).

**Product thinking**: The core insight was that an agent's value is not "call more tools" but
*knowing when to stop*. V4's real DeepSeek run showed an agent tying a cheaper deterministic
workflow on route accuracy (55% vs 55%) while being ~200x slower — but more importantly it exposed
**over-development**: the model claimed `ready_for_coding` while admitting `evidence_sufficiency=
partial`. I fixed this with (1) an explicit Evidence Sufficiency Gate separating "enough to resolve"
from "enough to code", (2) a Stop/Continue decision, and (3) a prompt rule tying evidence
sufficiency to disposition. The final run hit **0 over-development** and **0 ungrounded citations**.

**Evaluation rigor**: I discovered that the frozen dataset's `case_type` labels don't map to
evidence-level strata, and that "requires second retrieval" is genuinely rare in real GitHub issues
(NOT_EXERCISED). I retired the balanced-strata benchmark and rebuilt it as a **22-case
Human-Reviewed Real-Issue Core + non-exclusive capability tags**, with every gold label going
through human review (APPROVE/MODIFY/UNSURE) and a full audit chain of hashes.

**Safety**: `ready_for_coding` always passes a deterministic guardrail (grounded code + test +
acceptance); every claim traces to a real evidence ID; `possibly_related` never auto-upgrades to
`confirmed_duplicate`; GitHub is read-only throughout.

**Measured results** (final 22-case run): route accuracy 14/22, over-development 0, ungrounded
citations 0, unsupported plans 0, 1 guardrail downgrade, ~3.8 avg tool calls, ~0.27 avg replans.
Limitations recorded honestly: cost NOT_MEASURED (no public pricing), repository concentration, and
adaptive second-retrieval not quantitatively exercised.
