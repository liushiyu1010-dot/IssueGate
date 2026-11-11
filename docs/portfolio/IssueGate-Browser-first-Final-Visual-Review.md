# IssueGate Browser-first Final Visual Review

日期：2026-09-18。以正在运行的 `http://127.0.0.1:4173/` 为基线，先通过浏览器查看五页及 Replay，确认后端连接，再进行局部视觉调整。没有重做产品或改变分析语义。

## 1. 修改前最明显的 10 个视觉问题

以下来自当前页面截图审阅，而非假定旧版本存在的问题：

1. Guardrail 位于 Evidence 与充分性之后，产品核心能力需要滚动很久才出现。
2. Live 结果两列各自堆叠，右列明显更长，左列底部留下空白。
3. Agent Run、Issue 概览和运行详情与主要动作使用相似卡片，层级接近。
4. Result 的 24px 中文标题与普通卡片区分不足，路线颜色没有实际挂到标题上。
5. 建议回复的复制按钮较小，位于顶栏，与内容编辑后的操作顺序不一致。
6. 输入区额外的“从一个问题开始”标题占用高度，URL 本身不够直接。
7. Hybrid RAG / Agent 等能力说明在头部和输入卡重复，模型说明过长。
8. Evidence 摘要使用等宽字体并保留大量换行，少量文本也容易占据数行。
9. Evaluation 的巨大 22 与六张同权重 KPI 卡混排，基准背景、路线表现和安全统计未分组。
10. 首页的 63.6% 使用与其他主要指标相同的强调色，同时流程节点和统计都有边框，形成较强的卡片堆叠感。

已有 URL 高度、基本空态、错误重试与复制逻辑是正常的，本轮沿用它们，没有把正常部分报告为缺陷。

## 2. Live 页调整

顶部使用 LIVE ANALYSIS、明确的输入说明、Runtime 状态及低调能力标签。Replay 模式同步改为 FROZEN REPLAY。去掉输入区重复标题与能力说明，URL 保持主要宽度；输入、Model 和开始按钮均保持 52px，模型仍从 `/api/models` 读取。默认目录与回退目录的提示继续区分。

空态使用分隔线和三步说明，避免再套一张大卡。真实等待显示 RUNNING、六个中性步骤及 Request duration；明确完整 trace 在响应后展示，不模拟流式完成状态。

## 3. Result Summary

结果横跨工作区，中文标题提升至 32px，增加由真实 route 驱动的视觉区分：needs_info 为 amber，ready_for_coding 为 green，docs_help 为淡蓝。最终 BLOCKED 保留小范围 danger accent，整卡不染红。

摘要仍显示后端结论与下一步，不重写判断。事实栏保留 Agent Decision、Final Admission，并显示实际 Evidence 数量；请求耗时继续标为“本次请求耗时”，没有冒充模型耗时。

## 4. Guardrail

移至摘要后的第一组卡片，与回复并排。使用 Development Admission Gate 副标题和稳定的紫色上边框，推荐 → 规则 → 最终准入纵向清晰可读。五项 checklist、未返回状态和执行日志限制说明保持不变。底部补充“LLM 可以提出建议，但不能直接授权进入开发”。

## 5. Suggested Reply

与 Guardrail 同行，先于 Evidence。中文 / English 位于右上，文本可编辑；明显的主色复制按钮放在文本下方。保留草稿、复制成功提示、剪贴板失败提示以及不会自动发送的说明。生成逻辑所在的 `presentation.js` 未修改，不增加第二次 LLM 请求。

## 6. Evidence

保留六类 tabs、计数、ID、类型、来源和展开详情。摘要使用可读的 15px 正文字体、三行截断，减少条目间距与源码 URL 周边空白；全文仍保留原始排版。列表有高度上限和内部滚动，桌面截图能看到约 3–4 条完整/部分证据，不会无限拉长页面。

布局使用共享 grid：第一排 Guardrail / Reply；下层 Agent Run + Sufficiency / Evidence；最后是跨列 Run Details。Issue 概览随运行详情折叠，所有内容仍可访问。移动端按结果、准入、回复、运行、证据、充分性、详情排列。

## 7. 首页

产品主标题、CTA 与主张保留。流程中普通节点去掉重复边框，只强调准入节点；指标合为简洁统计行。首页改展示 **13 / 14 needs_info Route 准确数**，没有将其包装为整体准确率。22、0 无依据引用、0 过度开发、5/5 保留。Why 区用分隔线代替同权重卡片。

## 8. Evaluation

改为 Benchmark Context / Primary Route Accuracy / Repeatability 概览，再展示 Route Breakdown、Safety Metrics 和 Safety–Autonomy Insight。63.6% 使用 amber，并紧邻 14 / 22 与严格人工审核基准说明。13/14、0/5、1/3 和安全 0/0/0/0/1 均保留。5/5 明确解释为五个案例每例三次的路线一致性。

Benchmark 演进改为紧凑可换行文字流程，避免七张宽卡占据大量高度。现有安全性与自主性结论原样保留。

## 9. Architecture

Architecture section 的 DOM 与文字逐字一致。横向 Agent Core、Hybrid Retrieval、Evidence、Sufficiency、Guardrail、Human Review 均保留。仅减弱 INPUT 内框、来源小标签、Why Single Agent 和 Tech Stack 的卡片边框，使系统图和准入节点成为中心。

## 10. Project Story

Project Story section 的 DOM 与文字逐字一致。Snapshot 改为统计行，Problem / Hypothesis 和 Takeaway 使用分隔线；保留 3×2 Evolution、V5.6.3 强调、Before / After 及 Safety–Autonomy 大卡，形成疏密变化，没有新增故事内容。

## 11. Design System 与清理

沿用当前 surface、text、border、radius、spacing tokens。主要独立模块保留卡片，辅助信息使用留白与分隔线。工作区最大宽度继续为 1480px，架构/故事保持 1400px；正文 15–16px，次级信息 13–14px。输入占位文字对比度上调。

保留 160ms hover / focus、原生 accordion 和 reduced-motion。没有引入库、图标包、glow、渐变动画或新框架。删除移除 markup 对应的 input-heading、capabilities、big-num 等无用样式；没有大规模重构 app.js。Footer 保留原有简洁两行，GitHub 空配置继续隐藏且不占位。

修改文件：`portfolio/index.html`、`portfolio/styles.css`、`portfolio/app.js`；QA 脚本 `tests/portfolio_release.cjs`、`tests/portfolio_browser.cjs` 仅扩充本轮输出目录、尺寸截图及结果顺序检查；新增本轮计划与报告。旧发布准备文件和 Git index 未操作。

## 12. Responsive QA

真实 Chrome 浏览器访问五页，在 1920×1080、1600×900、1440×900、1366×768 四种要求尺寸生成截图；另外验证 1024×768 与 390×844，共 30 组页面布局。已视觉检查五页的桌面代表截图、1440 / 1920 Live 结果、Loading 和移动 Replay。当前应用内浏览器也在修改前后实际打开页面核对。

全部无横向溢出；标题未被固定导航遮挡；桌面 Agent Core 横排、Story 3×2 保持。Replay 六种尺寸检查摘要优先、准入与回复先于 Evidence、Run Details 最后，以及桌面动作卡底部对齐。

截图和几何记录保存在本地 `artifacts/browser-visual/`：`before-*`、`after-*`、`after-replay-*`、`live-*`。静态布局测试的模型目录使用明确标识的 QA fixture；真实 Live 产物来自单独的实际请求，二者未混作评测指标。

## 13. Accessibility QA

保留 URL、Model、回复语言和 textarea 标签；回复语言标签视觉隐藏但仍可被辅助技术读取。Evidence 方向键 / Home / End、aria-selected、可见焦点、复制反馈与错误文字检查通过。Evidence 与 Run Details 使用原生 details/summary 提供展开状态，无需额外伪造 aria-expanded。

状态均有文本解释，不只依赖颜色。检查是本轮基本可访问性 QA，不宣称完整 WCAG 认证。

## 14. Live Case QA

后端已运行，本轮没有重启或改配置。实际调用一次公开 `langchain-ai/langgraph#8866`：

- HTTP 200，deepseek-flash，Request wall clock **48.927 秒**。
- route = needs_info，11 条 Evidence。
- 等待时结果区隐藏，未显示假准入、证据值或回复；完成后使用真实返回内容。
- 中英回复、编辑/复制、Evidence tabs 和 1440 / 1600 / 1920 结果截图通过，无页面脚本错误。
- Error reset、过期请求隔离、Replay 错误隔离、单模型与默认模型通过合成错误响应回归验证；未故意破坏真实后端。

验证脚本：release、browser、polish 边界检查通过；presentation 8/8 通过。新增 UI 顺序断言与最终模式标题修正后，release / browser 再次通过。没有重新跑 Benchmark。

## 15. Agent 是否修改

否。75 个本轮保护的源码/最终评测文件哈希完全一致。API 请求语义、Agent、Prompt、RAG、检索、Embedding、Threshold、Sufficiency 与 Guardrail 逻辑未修改。`presentation.js`、`config.js`、`demo_cases.json` 字节一致。

## 16. Benchmark 是否修改

否。没有修改 Human Gold、冻结结果或重新运行 Benchmark。真实 Live 是一次单案例在线验收，不是 Benchmark 更新。

## 17. Metrics 与 Secret Audit

真实 Metrics 未改变。直接核算既有结果仍为 22 条、14 条命中；needs_info 13/14、ready_for_coding 0/5、docs_help 1/3。首页只改变选择展示哪项已存在指标；Evaluation 保留整体准确率和限制。

Portfolio 与本轮文本产物经过已知本地凭证值比对及 PAT / API key / Bearer 模式扫描，未发现真实凭证。值仅在进程内检查，不打印或写入。浏览器回归验证分析请求不携带 github_token；GitHub 导航仍 HIDDEN UNTIL PUBLISH。审计记录：`integrity-audit.json`。

```text
HOME VISUAL = READY
LIVE WORKSPACE = READY
RESULT HIERARCHY = READY
EVIDENCE UX = READY
GUARDRAIL UX = READY
SUGGESTED REPLY UX = READY
EVALUATION VISUAL = READY
ARCHITECTURE VISUAL = READY
PROJECT STORY VISUAL = READY
RESPONSIVE QA = PASS
METRIC INTEGRITY = PASS
SECRET AUDIT = PASS
PORTFOLIO VISUAL RELEASE = READY
```

本轮结束，停止开发。未 commit、push 或部署。
