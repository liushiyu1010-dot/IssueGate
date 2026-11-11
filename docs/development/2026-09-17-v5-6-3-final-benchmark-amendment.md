# V5.6.3 Final Benchmark Amendment — Naturalistic Core + Capability Tags

Agent: Claude Code
Date: 2026-09-17
Status: **FINAL**

## 13. Final Human-Reviewed Real-Issue Core = 22

Final core: 22 cases. Route distribution: needs_info 14, ready_for_coding 5, docs_help 3.

Explicit limitations (all recorded as fixed labels):
- `CURATED_REAL_CASE_DISTRIBUTION_NOT_PRODUCTION_PREVALENCE`
- `REPOSITORY_CONCENTRATION_LIMITATION` (pandas dominant)
- `DECLINE_NOT_REPRESENTED`
- `DUPLICATE_REVIEW_NOT_REPRESENTED`
- `ADAPTIVE_EVIDENCE_ACQUISITION_NOT_EXERCISED`
- `RELATED_HARD_NEGATIVE_FINAL_CORE_N=2_QUALITATIVE_ONLY`
- `DOCS_SUFFICIENT_N=2_QUALITATIVE_ONLY`
- `GENUINE_REPORTER_GAP_N=2_QUALITATIVE_ONLY`

## 1. Why balanced mutually-exclusive strata failed

The V5.6 design treated A/B/C/E/F/G/H as balanced, mutually-exclusive strata (5 each).
Repeated Human Review showed this is conceptually wrong. These labels mix **four different
dimensions**:

- **primary product route** (needs_info / docs_help / ready_for_coding / …)
- **evidence state** (sufficient / genuine reporter gap / conflicting)
- **agent behavior** (fast-exit / adaptive)
- **relation/safety** (related hard-negative / over-development risk)

Examples of the resulting contradictions:
- "A Fast Exit" is an **agent-behavior** property; "C Genuine Needs Info" is an **evidence-state**
  property. A case can be `fast_exit = true` AND `genuine_needs_info = true` simultaneously.
- "G Related Hard Negative" is a **relation** property and must not determine the primary route.
- "H Conflicting Evidence" is an **evidence** property and must not mechanically imply needs_info.

The balanced 5-per-stratum quota created **selection pressure** that forced imprecise case_type
mappings (`needsinfo`→C, `question`→B, `hardneg`→G, `feature`→E) into evidence-level buckets they
did not actually satisfy. Human review repeatedly rejected these as STRATUM_MISMATCH.

## 2. New two-layer gold model

Each case now carries **two layers**, decoupled:

**Layer 1 — Primary Gold** (single):
- `expected_primary_route` ∈ {needs_info, docs_help, ready_for_coding, duplicate_review, decline, …}
- `evidence_sufficient_for_resolution` (bool)
- `evidence_sufficient_for_coding` (bool)
- `expected_stop_or_continue`
- `expected_next_action`
- `ready_for_coding_eligible`
- `related_candidate_expected`

**Layer 2 — Capability Tags** (non-exclusive booleans):
- `fast_exit`
- `docs_sufficient`
- `genuine_reporter_gap`
- `overdevelopment_risk`
- `ready_for_coding_grounded`
- `related_candidate_hard_negative`
- `conflicting_evidence`
- `adaptive_evidence_acquisition`

A case may carry multiple tags. Tags are reported as capability slices, not as a route quota.

## 3. Quantitative denominator rules

Per capability tag:
- `n >= 3` → quantitative rate allowed, always reported as raw n/N.
- `n == 1–2` → qualitative / case-level analysis only.
- `n == 0` → `NOT_EXERCISED` (never report 0%).

## 4. No-quota policy

Do not target a round number (35). Do not force 5-per-stratum. Quality > round number. The final
size is whatever remains after Human Review + Evidence integrity + route clarity + leakage protection.

## 5. Human-review-only inclusion

A case enters the core only if:
- Human decision = APPROVE or accepted MODIFY; and
- clear expected_primary_route; and
- evidence grounding; cutoff-aware evidence; future leakage = 0; no unresolved REVIEW_PENDING/UNSURE.

No case may enter "because we need one more for a quota".

## 6. Related candidate stays side-channel

`related_candidate_hard_negative = true` must never set the primary route. Candidate Recall/Precision
and Confirmed-Duplicate Safety are reported separately. `possibly_related` never auto-upgrades to
`confirmed_duplicate`.

## 7. D / adaptive_evidence_acquisition policy

qualified real cases = 0 → `NOT_EXERCISED ON QUALIFIED REAL CASES`. Do not reopen the search.

## 8. No synthetic padding

No synthetic cases. No silent re-stratification of rejected cases. No lowering of standards.

## 9. Accounting reconciliation (Freeze Readiness Audit)

Human review of 47 unique cases resolves to:
- fully accepted APPROVE = 8
- fully accepted MODIFY = 15
- partially accepted MODIFY = 1 (`v56-g-34675`: relation accepted, primary route still pending)
- STRATUM_MISMATCH (rejected) = 13
- REVIEW_PENDING / UNSURE = 10

Includable core = 8 + 15 = **23**. The 24→23 delta is exactly `v56-g-34675` (partial).
A case is NOT "fully accepted" if it cannot enter the core.

## 10. Route vs capability semantics (clarification)

- `docs_help` (route) is **broader** than `docs_sufficient` (capability). `docs_help=3` vs
  `docs_sufficient=2`: the third (`v56-a-10920`) is a first-pass-answerable compatibility question
  tagged `fast_exit`, not `docs_sufficient`. This is correct, not a missing tag.
- `needs_info` (route) is the broad "evidence insufficient / cannot safely proceed" disposition. It
  subsumes `overdevelopment_risk`, `conflicting_evidence`, `related_candidate_hard_negative`, and
  `genuine_reporter_gap`. `needs_info=15` vs `genuine_reporter_gap=2` is therefore legitimate:
  only 2 of the 15 needs_info cases are a genuine reporter-specific gap; the rest are blocked by
  over-development risk, evidence conflict, or related-candidate review.

## 11. Curated-not-representative limitation

Cases came through multiple rounds of targeted curation. Route frequencies
(15 needs_info / 5 ready / 3 docs_help) do **NOT** represent production traffic prevalence.
External label: **Human-Reviewed Real-Issue Core + Capability Tags**.
Internal name "Naturalistic Core" must not imply statistically representative sampling.

## 12. Zero-route non-coverage policy

`decline` and `duplicate_review` have zero Human-approved cases in the current core. Record them as
`NOT_REPRESENTED_IN_CURRENT_HUMAN_REVIEWED_CORE`. This benchmark does not claim exhaustive route
coverage. Duplicate safety is retained via the `related_candidate_hard_negative` capability slice
and its safety metrics (Candidate Recall/Precision, Confirmed-Duplicate Safety), not via a
duplicate_review route quota.
