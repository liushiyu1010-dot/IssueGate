# IssueGate Portfolio — Final QA

Date: 2026-09-18

## 1. 接管时 Codex 已完成
- 首页指标修正：不再突出 overall 63.6%，改为「13 / 14 needs_info Route 准确数」。
- Live 页面 Result Summary 提升到最前；Guardrail / Suggested Reply 提升到结果区上半部；Evidence / Run Details 下沉。
- Evaluation 页面重分层：`evaluation-overview`（Benchmark Context 22 · Primary Route Accuracy 63.6% 14/22 · Repeatability 5/5）+ Safety Metrics + Insight。
- Live/Replay 模式标题 bug 修复（`workspace-mode-label` eyebrow + 运行时能力 chips）。
- 辅助区域减少重复卡片边框（`run-card`/`sufficiency-card` 等轻量容器）。

## 2. Claude 本轮实际修复了什么
无。审计确认 Codex 的 polish 已全部到位，本轮未改任何文件，只做验收审计。

## 3. 哪些地方检查后未修改（已验证正确）
首页、Live workspace、Result 层级、Guardrail、Suggested Reply、Evidence Explorer、Evaluation、Architecture、Project Story 全部检查后确认正确，未改动。

## 4. Home QA — READY
10 秒内可懂；slogan + 流程可视化 + 5 张指标卡；指标真实（22 / 13·14 needs_info / 0 / 0 / 5·5），无 overall 63.6% 误导。

## 5. Live QA — READY
Live 是主模式（默认 active）；输入只有 GitHub Issue URL + Model Selector；无 repo/issue number/PAT 输入框。

## 6. Result QA — READY
`result-panel`（Result Summary）位于 `analysis-results` 最顶部，第一眼可见。

## 7. Guardrail QA — READY
`guardrail-card` 紧邻 Result Summary，含 Development Admission Gate + checklist + admission 徽章。

## 8. Suggested Reply QA — READY
中文 / English 切换 + editable textarea + 复制按钮 + 状态提示；纯确定性模板（presentation.js），不额外调 LLM、不 GitHub writeback。

## 9. Evidence QA — READY
Evidence Explorer 带分类 tabs + 可展开 source；结果区为完整 trace 展示，不在 loading 阶段提前渲染。

## 10. Evaluation QA — READY
真实保留 14/22、63.6%、ready_for_coding 0/5、docs_help 1/3；Safety Metrics 0/0/0/0/1。

## 11. Architecture QA — READY
Architecture Board：INPUT → Agent Core 横向 5 步 pipeline（01 Observe … 05 Decide）→ OUTPUT；Hybrid Retrieval / Evidence Layer / Evidence Sufficiency / Development Admission Gate 四张 feature card；Why Single Agent 4 卡；Tech Stack 4 卡。

## 12. Project Story QA — READY
AI Product Story：Hero + Snapshot + Problem/Hypothesis 双卡 + Product Evolution 3×2 六卡（V5.6.3 accent）+ Benchmark Turning Point + Safety–Autonomy Insight + Product Takeaway。

## 13. Responsive QA — PASS
`max-width: 1480px`；断点 1100 / 1000 / 760 / 620px。Live workspace、Architecture、Project Story 均在断点内收敛为单列/两列，无溢出迹象。

## 14. Secret Audit — PASS
`portfolio/` 无 `github_pat_` / `ghp_` / `sk-` / `Bearer` / token value；config.js 只有占位说明；前端 `github_token: null`。

## 15. Metric Integrity — PASS
最终指标未改：22、14/22、63.6%、needs_info 13/14、ready_for_coding 0/5、docs_help 1/3、0 over-development、0 unsupported、0 ungrounded、0 duplicate 违规、1 guardrail 降级、5/5 repeatability。

## 16. 是否修改 Agent — 否
## 17. 是否修改 Benchmark — 否
