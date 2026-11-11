# V5.6.1 D-Stratum Definition Audit

Agent: Claude Code
Date: 2026-09-17
Verdict: **D_SCREENING_PROTOCOL_MISMATCH + D 在 production 中确实 rare**

## 1. Production first retrieval semantics（源码确认）

Real V5 Agent (`agent.py` + `deepseek.py`) 首轮 retrieval：

1. `_fetch` — fetch full Issue（title + body），生成 `current-{n}` Evidence（excerpt=body[:8000]）。
2. `_inspect` — `classify_issue` + `extract_clues(title, body, category)` → paths / symbols / exceptions / versions / commands。
3. `_model_plan` — **LLM planner** `plan_retrieval(issue, clues)`：把 **完整 issue（title+body+labels）+ rule_clues** 发给模型，模型生成 `requested_tools` + `queries` + `retrieval_methods` + `evidence_gaps` + `needs_retrieval`。
4. `_retrieve` — 对每个 `requested_tools`，用 `plan.queries[index]`（**LLM 生成的 query**，缺省才 fallback `issue.title`），走 Hybrid（BM25+vector RRF，top-k=5，min_vector_score=0.35）。

→ **Production first retrieval query = LLM 生成的 query，输入是 title + body + structured clues**，不是 title-only。

## 2. Current screening first-pass

`screen_v5_6.py` / `d_full_sim` 用：
- first-pass = `ctx.hybrid(issue.title)`（**只 title**）
- second-pass = `ctx.hybrid(query_rewrite(title, clues, ...))`（deterministic rewrite 的 title）

## 3. 是否一致 — 不一致（MISMATCH）

| 维度 | Production | 我的 screening |
|---|---|---|
| first query 生成 | LLM planner（title+body+clues） | title only |
| second query | `query_rewrite(LLM_query, clues, ...)` | `query_rewrite(title, ...)` |
| 结论 | LLM 首轮更强 | 首轮被低估 |

→ **D_SCREENING_PROTOCOL_MISMATCH**：我的 screening 用 title-only 模拟首轮，比真实 Agent 的 LLM-planner 首轮**弱得多**，因此「first-pass insufficient」的判定比 production 更宽松。即便如此，8/10 candidate 仍首轮就命中 code —— 说明 production 首轮（LLM planner）只会更强，「second retrieval rescue」在真实工作流里更 rare。

## 4. 当前 D 定义是否过窄

D 定义「title 搜不到 → rewrite 搜得到」过窄且 **错位**：
- 它把「retrieval 行为」当作 title 的函数，忽略了 production 里 **LLM planner 已经把 body/clues 注入首轮 query**。
- 真正的 adaptive 能力不是「title 弱 + rewrite 补」，而是「第一次 Evidence Acquisition 后仍有可识别的 Evidence Gap，且通过新的合理 action 获取到对决策有实质价值的新 Evidence」。

## 5. 22 个 candidate 重新分类

（用已缓存 Evidence + 审计后的定义，不重抓）

- **FAST-EXIT**（首轮 title 即命中相关 code/doc，无需二轮）：~8 条（如 `.round causes TypeError`、`pd.concat invalid index`）。
- **C / Genuine Needs Info**（首轮不足 + 二轮也无新 Evidence）：~2 条（OPTICS memory leak 等）——确认属 C，**不是 second action 设计错**：query_rewrite 已按 clues 扩词，仍无 code 命中，说明 issue 本身无足够可检索信息。
- **TRUE D**：0 条。
- 其余 ~12 条是 coarse QUESTIONABLE（未 full-sim，但按 title 命中 code 的同类模式，大概率也是 FAST-EXIT）。

## 6. D 是否真实 rare — 是

即使按偏弱的 title-only 首轮，8/10 命中；production 的 LLM-planner 首轮更强。**「second retrieval rescue」在真实 IssueGate 工作流中是 rare event**，不是 benchmark 失败。

## 7. 是否建议缩小 D 数量 — 是

不再机械维持 8×5。建议 D 降为 **2–3 个经严格验证的 Rare Challenge case**，或并入「Adaptive Evidence Acquisition Challenge Set」。

## 8. 是否改成 Adaptive Evidence Acquisition — 是（推荐）

D 重定义为 **Adaptive Evidence Acquisition**，不只 query rewrite → retrieve again，还包括 inspect_code / retrieve_docs / search_symbol / retrieve_related_issue / switch evidence source / resolve_conflicting_evidence。判定仍须 selection 前冻结，不用 Agent 输出倒推。

## 9. 新 benchmark composition 建议

- 主 benchmark：A5 / B5 / C5 / E5 / F5 / G5 / H5 = 35
- Rare Challenge Set（独立）：D / Adaptive = 2–3（严格验证）
- 总数 37–38，不为凑 40 牺牲 validity。

## 10. 是否需要 Amendment 2 — 需要

V5.6.1 screening protocol 的 D 判定与 production 首轮 semantics 不一致，需 Amendment 2：
1. 修正 D 判定为「production-consistent first retrieval（LLM planner 或等价确定性模型）+ adaptive second action」。
2. D 重定义为 Adaptive Evidence Acquisition。
3. D 降为 Rare Challenge Stratum（2–3），主 benchmark 改为 35。

**Status: 暂停 F/H screening，等 D 定义决策。不继续搜索、不跑 DeepSeek、不改 Agent/retrieval/embedding/threshold。**
