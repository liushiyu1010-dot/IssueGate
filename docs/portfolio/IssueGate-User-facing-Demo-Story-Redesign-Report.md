# IssueGate User-facing Demo Story Redesign Report

## 1. 原 Demo 为什么外行看不懂

原页面把 Issue、Evidence、Evidence Sufficiency、Guardrail、Suggested Reply 和 Agent Run 作为并列的技术面板展示。用户能看到很多字段，却缺少一条解释链：输入的 Issue 发生了什么、系统查到了什么、为什么不能直接开发，以及用户下一步要做什么。Replay 还会在进入后直接展开调试信息，导致“技术状态”先于“产品结论”。

## 2. 新 Demo 的核心用户问题

页面现在围绕一个问题组织：

> 这个 GitHub Issue 现在适合交给 Coding Agent 开发吗？

用户先看到输入、判断路径和最终行动。内部术语继续保留在小标签、Evidence 分类和 Run Details 中，用于技术核验与复盘。

## 3. 新动态流程图

Live 输入框下方新增五步解释流程：

1. **读取 Issue**：先了解用户到底报告了什么问题。
2. **查找相关信息**：去源码、文档、评论和历史 Issue 找依据。
3. **判断信息是否足够**：确认是否知道问题是什么、该改哪里、怎么验证。
4. **做开发准入检查**：即使模型觉得可以做，也要检查代码定位、测试和验收条件。
5. **告诉你下一步**：明确应该开发、补信息、看文档，还是人工确认。

请求进行中只显示“正在执行分析流程”和当前等待状态；非 streaming API 不会把未返回的步骤标成已完成。返回后，完成状态只来自真实 timeline、tool trace、eval trace 和最终 route。

## 4. 每一步为什么存在

- 读取 Issue 避免只凭标题或模型猜测理解问题。
- 查找相关信息是为了把判断放到真实源码、文档和历史上下文中。
- 信息充分性检查用于发现复现、环境、实现目标、测试方式或验收标准的缺口。
- 开发准入检查把模型建议和最终许可分开，降低过早开发风险。
- 下一步输出让用户能直接行动，而不是自己从多个内部字段推断结论。

## 5. Result 如何通俗化

结果顶部按“发生了什么 → 结论 → 为什么 → 下一步”展示：

- `ready_for_coding` 显示“可以进入开发”。
- `needs_info` 显示“暂时不建议直接进入开发”。
- `docs_help` 显示“这个问题更适合先通过文档解决”。
- `duplicate_review` 或可能相关候选显示“发现可能相关的 Issue，需要人工确认”。

内部 route、最终准入状态和 Evidence 数量降级为 secondary metadata。结果不再只以 `needs_info` 或 `BLOCKED` 作为第一眼文案。

## 6. needs_info 如何解释

`needs_info` 现在说明：直接让 Coding Agent 开始开发，可能因为缺少上下文而改错位置或误解需求。页面只展示真实返回的 `missing_information`，不补造复现步骤、运行环境或验收标准。

第一条 Replay 案例额外说明：它的 `ready_for_coding_eligible` 为 true，代表能力标签判断它有进入实现准备阶段的潜力；但最终 route 仍是 `needs_info`，Guardrail 为 `BLOCKED`，所以“找到代码依据”不等于“获得开发许可”，不能直接交给 Coding Agent。

## 7. Evidence 如何解释

Evidence 区域标题改为“IssueGate 找到了哪些判断依据？”，并解释系统会从真实仓库寻找可验证的信息。每条 Evidence 增加“为什么与当前判断有关？”：

- 当前 Issue：帮助确认用户报告的问题。
- 评论：补充讨论上下文，不能单独证明可以开发。
- 源码：帮助定位可能受影响的实现或测试模块。
- 项目文档：帮助判断已有文档是否能解决问题。
- 历史 Issue：提供相似线索，相似不等于重复。

这些是基于 Evidence 类型的保守 presentation 文案，没有新增 root cause 或事实判断。

## 8. Evidence Sufficiency 如何解释

“信息够不够？”区域用用户语言展示：

- 问题是否解释清楚
- 是否找到相关代码
- 是否知道如何测试
- 是否有验收标准

内部的 `Resolution Evidence`、`Coding Evidence`、`Implementation Target` 等字段不再作为主要标题。未返回字段仍显示为未知，不被推断为通过或失败。

## 9. Guardrail 如何解释

Guardrail 卡片改为“最终开发准入检查”，流程文案为：

**Agent 建议 → 最终开发准入检查 → 最终结果**

核心提示是“模型建议 ≠ 最终开发许可”。真实 checklist、准入状态和冻结案例结果继续保留；页面没有修改 Guardrail 执行逻辑或策略。

## 10. Suggested Reply 如何成为下一步

“下一步怎么回复？”紧跟结果与准入检查。说明文字明确回复来自本次分析，用户可以修改后复制到 GitHub，系统不会自动发送。模板只使用真实 `missing_information`、有依据的路径、引用和关系线索。

## 11. Replay 如何故事化

每个 Replay 案例顶部新增“案例背景”，按四块说明：

1. 发生了什么？
2. 这次要判断什么？
3. IssueGate 找到了什么？
4. 最终要看什么？

案例按钮切换时背景和结果同步更新。可能相关案例只写“可能相关、需要人工确认”，不会把相似线索自动写成 duplicate。

## 12. Live 页面如何解释产品

Live 顶部标题使用“这个 GitHub Issue 现在可以进入开发吗？”。副标题解释：输入公开 Issue，系统会先查找真实依据，再判断是否适合直接交给 Coding Agent，还是应该补信息、看文档或人工确认。

## 13. Advanced Technical Details 如何折叠

Run Details 保持为底部折叠区，里面保留运行模式、实际模型、Tool Calls、Replans、stop_reason 以及工具和评估 trace。Evidence ID、检索方式和 route 作为次级信息保留，主流程只展示用户需要的判断结果。

## 14. 是否修改 Agent

没有修改 Agent、状态机、检索策略、Guardrail 逻辑或真实分析语义。改动限于 Portfolio 展示层和 presentation copy。

## 15. 是否修改 Benchmark

没有修改 `portfolio/demo_cases.json`、Benchmark 数值、Human Gold、route 或冻结评测数据。Replay 只读取并解释已有数据。

## 16. 是否新增 LLM 调用

没有新增 LLM 调用。新增的结论解释、Evidence 说明、Replay 故事和流程状态均由现有返回字段和确定性 presentation helper 生成。

## 验证

已运行：

- `node tests/portfolio_presentation.cjs` — 14/14 通过
- `node tests/portfolio_browser.cjs` — Browser regression passed
- `node tests/portfolio_release.cjs` — 5 pages × 6 viewports 通过
- `node tests/portfolio_polish.cjs` — Final polish boundary checks passed
- `node artifacts/issuegate-visual-check.cjs` — 30 个页面/视口组合通过，无页面错误、无横向溢出、无可见 Unicode 流程箭头

PRODUCT PURPOSE CLARITY = READY
DEMO STORY = READY
RESULT EXPLANATION = READY
NEEDS_INFO EXPLANATION = READY
USER NEXT ACTION = READY
TECHNICAL DETAIL DISCLOSURE = READY
