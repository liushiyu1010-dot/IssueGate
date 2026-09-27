# IssueGate Core Visual Story Redesign

## Delivery Status

```text
HOME PRODUCT JOURNEY = READY
WHY ISSUEGATE = READY
ARCHITECTURE CANVAS = READY
RAG VISIBILITY = READY
GUARDRAIL VISIBILITY = READY
USER CLARITY = READY
VISUAL QA = PASS
```

## Scope

This pass changes only the Portfolio presentation layer in `portfolio/index.html` and `portfolio/styles.css`. The homepage Product Journey, the homepage "为什么需要 IssueGate？" story, and the Architecture Canvas were rebuilt while existing navigation IDs, CTA hooks, replay behavior, and non-target pages were preserved.

## Product Journey

The original homepage flow described implementation steps before explaining the user's decision. The new structure starts with the real source, `提交 GitHub Issue`, then keeps the system work inside one dominant IssueGate processing panel:

1. `查找真实依据`
2. `判断信息是否足够`
3. `开发准入检查`

The panel makes the core question explicit: `这个 Issue 现在真的准备好开发了吗？` The final branch answers the question in user language with three outcomes: `需要补充信息`, `需要人工确认`, and `允许进入开发`. Technical route labels such as `needs_info`, `HITL / review`, and `ready_for_coding` remain as secondary labels for technical readers.

## User Language And Why Story

The value story now leads with one sentence:

> Coding Agent 最危险的问题，在于不会写代码，而是在信息还不够的时候就开始写代码。

Three scenarios use the same readable grammar: `问题` -> `风险` -> `IssueGate 对策`.

- Issue 描述不完整: the agent may start from an unstable understanding.
- 相关代码 ≠ 修改依据: nearby code is not automatically evidence for the requested change.
- 模型建议 ≠ 开发许可: a model recommendation still needs evidence and admission checks.

The takeaway closes the story as `模糊 Issue` -> `真实证据` -> `开发准入` -> `安全进入开发`, so the page explains the product decision before explaining implementation details.

## Architecture Canvas

The previous architecture view read as several independent technical cards. It is now an open canvas with one auditable path:

`GitHub Issue` -> `Agent Core` -> evidence and policy layers -> `Guardrail Gate` -> decision output.

The Agent Core is a five-step horizontal state machine: `观察`, `规划`, `检索`, `评估`, `决策`. The active retrieval step is visually emphasized without turning every stage into a separate framed panel.

### Hybrid RAG And Evidence

The Evidence layer explicitly shows two parallel retrieval sources:

- `BM25` for keyword retrieval
- `BGE-M3` for semantic retrieval

CSS connectors converge them into `Hybrid RRF`, then continue to `Evidence Snapshot`. The snapshot is the handoff artifact used by the agent for a traceable decision. The supporting source chips retain `GitHub Issue`, comments, docs, source code, and historical issues.

### Safety And Guardrail

The Safety + Admission region keeps `证据充分性`, `开发准入规则`, and `HITL` visible as policy checks. The Guardrail Gate makes the boundary explicit:

`Agent 建议` -> `确定性 Guardrail` -> `开发准入规则`

The note `Agent 建议 ≠ 最终开发许可` makes the product's safety claim understandable to a non-specialist.

### Decision Output

The gate branches into two primary outcomes with aligned CSS connectors:

- `需要人工处理 / 复核` for missing context, conflicting evidence, or boundary cases.
- `允许进入开发` when evidence, implementation goals, and acceptance conditions are sufficiently clear.

The desktop branch uses a shared horizontal joint. The mobile layout switches to a vertical connector so the order remains readable without hidden wrapping or misaligned arrows.

## Visual System Decisions

- Reduced card nesting by using open canvas rows, dividers, source chips, and one framed gate instead of cards inside cards.
- Kept arrows and joints in CSS pseudo-elements; no visible Unicode arrows are used in the target stories.
- Preserved stable tracks at intermediate widths, including the explicit 761px-1100px RAG layout, before switching to mobile stacks.
- Kept technical identifiers as compact badges and labels so user-facing language remains primary.

## Scope Safety

No changes were made to `portfolio/app.js`, Replay, Live analysis, Agent behavior, API behavior, `demo_cases.json`, or Benchmark data. Existing hooks such as `#home`, `#architecture`, `.flow`, `.why`, and `.agent-step` remain available.

## Browser QA

Fresh verification was run against the local server at `http://127.0.0.1:4173/`:

```text
Release layout passed: 5 pages x 6 viewports, desktop architecture/story and hidden GitHub.
Browser regression passed; viewports: 1440, 1600, 1920, 1366, 1024, 390
Final polish boundary checks passed.
Visual check: 30 page/viewport checks, replay rendered, 0 page errors, 0 visible Unicode arrows.
```

Checked viewports include 1920x1080, 1600x900, 1440x900, 1366x768, 1024x768, and 390x844. The checks covered horizontal overflow, hash navigation, hidden GitHub controls, Agent Core alignment, replay ordering, model/error states, keyboard tabs, clipboard fallback, and stale-response isolation.

