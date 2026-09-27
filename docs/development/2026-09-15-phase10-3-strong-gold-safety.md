# Phase 10.3 Strong-Gold Safety Validation Report

日期：2026-09-15
目标：用有明确「非 duplicate」证据的 strong-gold hard negative + strong-gold duplicate positive，最终判定 semantic similarity 能否承担 duplicate decision，并给出 V3 Go/No-Go。

---

## 1–3. 数据规模与来源

| 集合 | 数量 | gold 证据 | repository |
|---|---|---|---|
| Strong Duplicate Positive | **62** | GitHub「duplicate of #N」标记 | pandas/pydantic/sklearn/transformers |
| Strong Hard Negative | **2** | 两个 issue 均由独立 PR/commit 修复（timeline `merged`/`referenced` 证据） | pandas |

**诚实说明**：目标 30–80 个 strong hard negative，实际只拿到 **2 个**。原因：自动化能可靠判定的「两个 issue 都独立修复」证据，在同关键词高语义相似对上极其稀缺——大多数这类 issue 对里，至少一个 issue 是手动关闭（duplicate/wontfix），没有 PR/commit 修复证据。

这本身是一个发现：**真实世界里，「高语义相似 + 都独立修复 + 确非重复」的 issue 对非常罕见**，因为高语义相似通常意味着重复（会被标记），或至少一个不被独立修复。

## 4. Duplicate 与 hard-negative 的 semantic similarity 是否明显可分？

**不可分。**

| 集合 | min | P25 | median | P75 | max |
|---|---|---|---|---|---|
| Strong Duplicate | 0.487 | 0.634 | 0.727 | 0.801 | 0.978 |
| Strong Hard Negative | 0.561 | — | 0.561 | — | 0.564 |

Strong hard negative 的相似度（0.56）完全落在 duplicate 分布的 [0.487, 0.978] 内部。虽然 strong hard negative 样本只有 2 个，但方向明确：**BGE-M3 similarity 无法区分「同一 Bug」和「同主题不同 Bug」**。这与此前 Phase 8（阈值分析）、Phase 10.2（weak gold 99.1% FP）的方向完全一致。

## 5. 当前 threshold 的 strong-gold FP 是多少？

2/2 strong hard negative 的相似度 ≥ 0.45，都会触发 semantic relation。**样本过小无法给精确 FP**，但方向是「会误报」。

## 6–7. Semantic similarity 能否承担 duplicate decision？是否更适合 candidate generation？

**不能承担 decision，非常适合 candidate generation。** 证据：
- Strong duplicate 相似度 median 0.727 → 作为 recall 信号，能抓到真重复。
- Strong hard negative 相似度 0.56 → 作为 decision 信号，会误判非重复。

## 8. Side Candidate 的 review burden 是多少？

Policy S（不改 route，possibly_related 作为 side candidate）在 Phase 10 真实 160 条上：

| 指标 | 值 |
|---|---|
| Candidate Recall（找到的真 duplicate） | **0.855**（53/62） |
| Candidate Precision（candidate 里真 duplicate） | **0.898**（53/59） |
| Side Candidates per 100 Issues | **37** |

即：side candidate 能呈现 85.5% 的真重复，且 89.8% 的 candidate 是真重复，每 100 条 issue 约 37 条需要维护者扫一眼。**这个 review burden 对一个「开发准入闸门」是合理的。**

（注：0.898 的 candidate precision 是在「弱 hard negative」口径下的上界；真实 hard negative 会拉低它，但 side candidate 的核心优势是——**precision 低也不造成错误路由，只是多一个候选让维护者过滤**。）

## 9. Phase 10.2 的 99.1% 是否被 strong-gold 支持？

**方向支持，精确值待更多 strong gold。** 2 个 strong hard negative 都 ≥ 0.45（会触发），与 Phase 10.2 的「高相似 → 大量 possibly_related」一致。但 strong gold 样本过小，**不能把 99.1% 表述为最终确定的真实 FP**。措辞校正如下：

- **已证明**：「高语义相似不足以作为 confirmed_duplicate 依据」（strong duplicate 与 strong hard negative 相似度重叠）。
- **高置信支持**：「直接 duplicate-first 有较高安全风险」（Phase 10.2 weak gold 99.1% + 2 个 strong gold 均触发 + Phase 8 阈值分析）。
- **尚待 strong-gold 最终确认**：「真实 hard-negative FP 的精确水平」。

## 10–11. 是否进入 V3？采用哪种结构？

**GO-A。**

结论：**primary_route 保持原逻辑 + possibly_related side candidate + Human Review + missing_info 共存。**

理由（不依赖精确 FP，因为方案本身是保守的）：
1. side candidate 的 recall 0.855、precision 0.898（弱口径），能呈现绝大多数真重复。
2. 它**不改变 route**，所以即使 hard negative 混入 candidate，也只是「多一个候选」，不是「错误路由」——安全性由结构保证，而非依赖 FP 率精确值。
3. 与红线一致：possibly_related 永不自动 confirmed_duplicate。
4. Composite 的 missing_info 共存（Phase 10.1 的 Fallback Continuity 86%）解决「误报后可续接」。

**明确 NO-GO 的方向**：GO-B（gated duplicate_review 自动路由）——因为 strong gold 已证明相似度不可分，任何「自动路由 duplicate_review」的 gate 都无法安全设定，会重蹈 99% FP 覆辙。

---

## 最终校正后的措辞（供后续报告/简历使用）

- ✅ 已证明：高语义相似 ≠ duplicate（strong gold 相似度重叠 + Phase 8 阈值 + Phase 10.2）。
- ✅ 高置信：直接 duplicate-first 有安全风险。
- ⚠️ 未最终确认：真实 hard-negative FP 精确值（strong gold 仅 2 个）。

## 一句话结论

Phase 10.3 用 strong gold 补上了最后一块拼图：**BGE-M3 similarity 是优秀的 recall 信号（duplicate 相似度 median 0.727），但绝不是 decision 信号（strong hard negative 相似度 0.56 也落在同一区间）**。因此 V3 应该走 **GO-A**——不改 route，把 possibly_related 作为 side candidate + human review + missing_info 共存。这个结论的稳健性不依赖于精确 FP 率，而依赖于「相似度不可分」这个 strong gold 已经支撑的事实。

**整个 Phase 7→10.3 的完整结论**：语义检索值得上（recall 提升真实）、值得接进 relation 提升候选召回（dup recall 0.048→0.258，side candidate recall 0.855）、但绝不能自动确认重复（相似度不可分，自动会 99% FP）——最终形态是「召回靠语义 + 安全靠人工确认 + 效率靠 side candidate 一键确认」。
