# Evaluation Design — A/B/C/D 评测链

## 四条策略

| 策略 | 含义 | 检索 | 分诊 |
|---|---|---|---|
| A | direct | 无 | `analyze_issue(issue, [])` |
| B | fts5 | BM25 固定 | `analyze_issue(issue, bm25)` |
| C | hybrid | BM25+Vector+RRF 固定 | `analyze_issue(issue, hybrid)` |
| D | hybrid+agentic | 动态 + evaluate + replan | `IssueGateAgent(ScriptedDeepSeek)` |

## 三条铁律（保证同一测试集）

1. **证据宇宙唯一**：`FixtureContext` 把 case 的 issue/historical_issues/documents/comments/discussions/code_snapshots 全部装入同一 store + vector，四链只从它取证据，不访问真实 GitHub。
2. **Embedding 一次生成**：context 构建时 `index_evidence` 一次，四链复用同一份向量（当前为 HashEmbeddingProvider 确定性词法向量）。
3. **同 cutoff 过滤**：所有检索套用 `case.cutoff`。

## 指标

- **检索**：Recall@K、MRR、Hit Rate（基于 `retrieval_gold.relevant_ids`；无 gold 的旧用例为 NaN/向后兼容）。
- **分诊路由**：route_accuracy、category_accuracy、duplicate_precision/recall/f1。
- **生成 grounding**：citation_support_rate、hallucination_rate（=1−support）。
- **Agent**：average_tool_calls、average_replans、early_stop_rate、stop_reason 分布。
- **产品**：average_latency_ms、p95_latency_ms。
- **未测**：cost per issue、developer handling time、human override rate → NOT_MEASURED。

## 假设

- **H1**：B 优于 A（检索比直接分诊更可靠）——已测，成立（route_accuracy 33%→100%）。
- **H2**：C 优于 B（语义检索解决 BM25 召回不足）——**未测**，需 BGE-M3。
- **H3**：D 优于 C（agentic 循环有增益）——部分测（D 增加 replan/tool-calls，当前简单 fixture 上最终路由一致）。
- **H4**：D 的时延/工具调用开销是否值得——已测（D 时延与工具调用明显更高）。

## 数据格式（新增字段）

```json
{
  "code_snapshots": [{"id":"code-import","kind":"code","path":"src/import.py","commit_sha":"abc","...":"..."}],
  "retrieval_gold": {"relevant_ids":["code-import"], "expected_paths":["src/import.py"]}
}
```

## Semantic Retrieval Challenge Set（Phase 7 新增）

`issuegate/resources/eval_semantic_challenge.jsonl`：8 条专门覆盖「BM25 易失败、语义应成功」的样本 —— 同义表达、中英跨语言、用户语言↔代码符号、长文档 paraphrase、历史 Issue paraphrase、hard negative。

## Phase 7 实测（BGE-M3 semantic）

**BM25 vs Vector vs Hybrid（challenge set，8 样本）**

| 策略 | Recall@1 | Recall@5 | MRR | Hit |
|---|---|---|---|---|
| BM25 | 0.250 | 0.500 | 0.375 | 0.500 |
| Vector(BGE-M3) | **0.875** | **1.000** | **0.938** | **1.000** |
| Hybrid | 0.625 | 1.000 | 0.813 | 1.000 |

结论：H2 检索层成立；hybrid 等权 RRF 在语义样本上低于纯 Vector（被 BM25 噪声拖累）。详见 `2026-09-14-phase7-semantic-rag-report.md`。

## 实验演进标记

- 旧结果（2026-09-14 下午，HashEmbeddingProvider）＝ **Pre-semantic / lexical fallback experiment**（见 v2 报告第 20 节）。
- 新结果（Phase 7，BGE-M3）＝ **BGE-M3 semantic experiment**（本文件 + Phase 7 报告）。

## Product Closure Evaluation（Phase 8 新增，H2b）

`eval_product_closure.jsonl`：6 例（4 真重复 + 2 hard negative），每例 issue 是完整 Bug，验证 semantic-aware relation 是否真正改善 `duplicate_review` 路由。

**H2b 结果（BGE-M3）**

| 策略 | route_acc | Dup Prec | Dup Recall | Dup F1 | rescue(对/错) |
|---|---|---|---|---|---|
| B（BM25 + lexical） | 0.167 | 0.000 | 0.000 | 0.000 | 0 |
| C（hybrid + semantic-aware） | 0.667 | 0.667 | 1.000 | 0.800 | 5(4/1) |
| D（agentic + semantic-aware） | 0.667 | 0.667 | 1.000 | 0.800 | 5(4/1) |

结论：H2b 成立（semantic-aware relation 把 Duplicate Recall 0→1.0），但 precision 0.667（语义 rescue 1/5 false positive），必须 human review 兜底。详见 `2026-09-14-phase8-product-closure.md`。
