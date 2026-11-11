# IssueGate Final Polish

Current Claude implementation is the baseline; do not restore earlier Portfolio versions.

- [x] Read all five Portfolio files and snapshot current code plus protected backend/evaluation hashes.
- [x] Reproduce desktop regression: Architecture and Story styles are incorrectly nested in max-width:760px. Browser checks also expose a selectable single-model catalog.
- [x] Restore desktop CSS scope; retain the existing horizontal Agent Core and 3x2 Story layout. Unify surface, radius, spacing and typography tokens; safely remove dead legacy styles and inline bar widths.
- [x] Move existing reply card immediately after summary in reading order; compact runtime badge; polish existing empty/error states and single-model/clipboard feedback behavior. Preserve API and reply grounding.
- [x] Run presentation/browser regressions, five-page/six-viewport release checks, visual inspections at 1440/1920 and live smoke verification. No benchmark execution.
- [x] Verify protected hashes, evaluation text, secrets, GitHub hiding, keyboard controls and report release readiness. Stop after completion.
