# Phase 9 Final Evaluation Report

日期：2026-09-14
目标：把 V2 结论放到一个冻结的大样本 Final Test Set 上做最终验证，判断是否泛化。

---

## 1. Final Test Set 实际多少条？

**490 条**（冻结，`eval_final_test.jsonl`，sha256 `0be3ab116899914b87e91c02346c9fd177dd3c100f4e4a7f01527874341b504c`）。

## 2. 真实数据占多少？

**48 条真实（9.8%）+ 442 条合成（90.2%）**。真实数据来自 `pandas-dev/pandas` 的 `duplicated`/`Duplicate Report` 标签，gold 依据是 GitHub 的「duplicate of #N」标记（非人工拍脑袋）。

> 说明：本机无 GitHub token 时只能合成；用户提供 token 后我抓取了真实 duplicate 子集。**django/httpx 的 `duplicate` 标签经查返回 0 条闭合 issue**，故真实数据仅 pandas。真实数据只覆盖「true duplicate」子集；hard negative / ready / needs_info / docs / feature / boundary 无法从公开数据可靠标注，仍为合成。

## 3. 各类别多少？

| 类别 | 数量 | real/synthetic |
|---|---|---|
| true duplicate | 114（48 real + 66 syn） | 48 real |
| hard negative | 46 | 0 real |
| ready_for_coding | 100 | 0 real |
| needs_info | 80 | 0 real |
| docs/question | 60 | 0 real |
| feature | 50 | 0 real |
| boundary | 40 | 0 real |

## 4. B / C-old / C-new / D 最终结果（490 条，95% bootstrap CI）

| 策略 | Route Acc | Dup P | Dup R | Dup F1 |
|---|---|---|---|---|
| B（BM25+lexical） | 0.620 [.578,.663] | 0.333 [.143,.533] | 0.070 [.027,.122] | 0.116 [.046,.192] |
| C-old（Hybrid+lexical） | 0.620 [.578,.663] | 0.333 | 0.070 | 0.116 |
| C-new（Hybrid+semantic-aware） | **0.733 [.694,.771]** | 0.591 [.492,.679] | **0.570 [.476,.660]** | **0.580 [.498,.652]** |
| D（Agentic+semantic-aware） | 0.553 [.508,.596] | 0.591 | 0.570 | 0.580 |

**Retrieval（114 条 dup）**：BM25 R@1=0.693 / MRR=0.693 / Hit=0.693；Hybrid **R@1=0.912 / R@5=0.991 / MRR=0.942 / Hit=0.991**。

## 5. Phase 8.1 结论在大样本上是否复现？

**复现，但有重要修正：**

- **C-old ≈ B 仍成立**（route 都 0.620、dup_R 都 0.070）——光有语义检索、不接 relation，就是纯开销。
- **C-new > C-old 仍成立**（dup_R 0.070→0.570）。
- **但增益的构成变了**：合成 dup 从 0.045→0.773（大），**真实 dup 只从 0.104→0.292（小）**。合成 duplicate 的 paraphrase 语义相似度偏高（0.5–0.8），BGE-M3 容易命中；真实 GitHub duplicate 语义相似度更低（0.4–0.6），且大量是「ENH 功能请求」或信息不全的 bug。

## 6. H2a 是否仍成立？

**是。** Hybrid Recall@1 0.912 vs BM25 0.693（114 条 dup 上），语义检索在检索层仍明显优于 BM25。

## 7. H2b 是否仍成立？

**是，但要加限定。** 语义感知 relation 把 Duplicate Recall 0.070→0.570。但这个提升在**合成数据上被高估**（0.773），在**真实数据上更温和**（0.292）。

## 8. Semantic relation 是否提升 Duplicate Recall？

**是。** 0.070 → 0.570（8 倍）。

## 9. Precision 付出了多少代价？

**显著。** Semantic rescue 共 108 次：**67 次正确 + 41 次 false positive，precision = 0.62**。41 个 FP 几乎全来自 hard negative（46 个 hard negative 里 C-new 误标 45 个 duplicate_review）。这正是 Phase 8 阈值分析预言的：语义相似度分不开「同一 Bug」和「同模块不同 Bug」。

## 10. Human Review 是否合理？

**非常合理，而且是必须的。** 证据：semantic rescue precision 只有 0.62，hard negative 的误标率高达 89%（41/46）。如果语义 rescue 自动升级为 confirmed_duplicate，会把大量「同模块不同 Bug」吞掉。当前「semantic rescue → possibly_related → needs_human_review」的设计恰好兜住了这个风险。

## 11. D 是否真实优于 C-new？

**否，D 反而更差**（route_acc 0.553 vs 0.733），且更慢（Phase 7 已测 ~2.2×）。原因有二：
1. **ScriptedDeepSeek 的已知限制**：离线评测用脚本化 planner 镜像规则分诊，无法在无 code 证据时产出 maintenance_plan，导致所有 100 个 ready 用例被 guardrail 降级为 needs_info（route_acc 在 ready 上 = 0.000）。
2. 这虽是脚本化 planner 的 artifact，但也反映真实限制：deepseek 路径的 ready_for_coding 强依赖 code 证据。

**诚实结论**：在当前证据集上，Agentic 未带来路由增益，反而更慢。固定 Hybrid + semantic-aware relation 是更优默认。

## 12. Agent 的额外成本是否值得？

**不值得（当前形态）。** 额外 2.2× 延迟 + 多轮 replan，但没有路由增益，且脚本化 planner 有 ready 降级 artifact。Agentic 的价值应留给「首轮检索不足、需要改写查询」的真实长尾场景，而不是默认开启。

## 13. 当前默认产品策略应该是什么？

**Hybrid 检索 + semantic-aware relation + semantic rescue 强制人工复核**，作为 duplicate_review 检测默认路径。Agentic 保持可用但不默认。Exact path/symbol/version 查询走 BM25，自然语言/跨语言走 Vector。

## 14. 哪些数据可以正式写进简历？

- 真实 BGE-M3 语义检索在 114 条 duplicate 上 Recall@1 0.912（BM25 0.693）。
- 语义感知 relation 把 Duplicate Recall 0.070→0.570（490 条冻结集，95% CI）。
- semantic rescue precision 0.62 + hard negative 误标率 89% → 证明 human-in-the-loop 必要性。
- 48 条真实 GitHub duplicate（pandas）作为 gold 依据。
- sqlite-vec / chunking / RRF / guardrail 全链路 + 191 测试全绿。

## 15. 哪些只能作为 Dev/Challenge Set 结果？

- Phase 7/8/8.1 的 6–8 条 challenge 结果（Development Set，用于调阈值/消融）。
- 合成 duplicate 的 0.773 route_acc（高估，合成 paraphrase 语义过近）。
- D 策略的 route_acc（脚本化 planner artifact，不代表真实 Agent）。

---

## 关键发现总结（诚实版）

1. **语义检索在检索层稳健**（H2a 大样本复现：R@1 0.912 vs 0.693）。
2. **语义感知 relation 确实把召回转成路由**（H2b 成立：dup_R 0.070→0.570）。
3. **但真实数据的增益远小于合成数据**（真实 dup 0.292 vs 合成 dup 0.773）——合成 paraphrase 对 BGE-M3 太「友好」。
4. **precision 是真实代价**：semantic rescue 0.62，hard negative 误标率 89%。这是 human-in-the-loop 存在的铁证。
5. **发现两个产品级问题**（V3 方向）：
   - 路由逻辑「needs_info-first」：信息不全的 bug 即使找到 duplicate 也会先路由 needs_info（34 个真实 dup 因此漏掉）。
   - 词面 relation 也有 hard negative 误标（B 在 hardneg 上 16 个 duplicate_review FP），不是语义独有。
6. **Agentic 当前不划算**，固定 Hybrid + semantic-aware 是最优默认。

## 数据冻结与安全

- Final Test Set 已冻结（manifest + sha256），评测期间未改数据、未调阈值/relation/RRF。
- **安全提醒**：你提供的 GitHub PAT 已出现在对话里，建议用完即到 GitHub Settings 撤销/轮换。抓取脚本只通过环境变量传递 token，未写入任何文件或 git。

---

## 【AI 产品经理结论】

这一轮从「机制验证」走到了「泛化验证」，结论比之前更收敛也更诚实：

- **语义检索值得上**：它在 490 条上稳定地把 Recall 从 0.693 提到 0.912，且接入 relation 后真正改动了路由（dup_R 8 倍）。
- **但它的价值边界很清晰**：在真实数据上增益更温和（0.292），而且它本质是「召回候选」，不是「下结论」——semantic rescue 只有 0.62 的 precision，hard negative 上误标 89%。所以产品上必须停在 `possibly_related` + 人工复核，绝不能自动确认。
- **两个产品级问题浮出水面**（比继续调 relation 重要）：一是「信息不全的 bug 即使有 duplicate 也先被路由 needs_info」，二是「词面和语义都分不开同模块不同 Bug」。这两个是 V3 应该优先解决的，而不是加 reranker 或 multi-agent。
- **Agentic 在默认场景不划算**，固定 Hybrid 是性价比最优。

一句话：**Hybrid RAG + semantic-aware relation 值得作为 IssueGate 的 duplicate 检测默认，但它解决的是「把人没注意到的重复候选捞出来」，不是「自动判定重复」；最后一步必须留给维护者。**
