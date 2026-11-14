# IssueGate Evidence Gate 视觉重构设计

## Summary

IssueGate 当前已经具备暖白编辑型基调，但首页、系统架构和结果页仍有重复流程、装饰性轨道、空白区与信息层级不一致的问题。此次重构把整站统一成一个可识别的产品叙事：

```text
Issue → Evidence → Gate → Human Review / Coding Agent
```

目标是让访客在首屏理解产品价值，在架构页看懂系统如何工作，在在线分析页快速开始并先看到“下一步”和 Guardrail，在评测页同时看到安全边界与过度保守，在项目介绍页看到从问题到决策的因果演进。

## Chosen approach

保留暖白纸面与编辑型气质，减少光晕、轨道、圆环和卡片堆叠。正文使用深墨色，靛蓝只表示智能体和证据链，琥珀表示待补充或人工判断，薄荷绿表示准入或安全信号。Gate 图形采用开放边界加通过信号的品牌徽记，菱形只做徽记；Gate 的四项准入条件用清晰的信息模块呈现。

## Page decisions

### Home

- 保留主问题标题和真实冻结案例 `pandas-dev / pandas #50296`。
- 让 Decision Record 成为主视觉：Issue、Evidence、Gate、最终路线、9 条依据、3 次工具调用和评测发现都在同一模块中。
- 流程只出现一次，使用开放分隔线和轻量状态信号，不重复绘制第二套流程图。
- 保留 22、13 / 14、5 / 5 等真实指标与安全说明。

### Online analysis

- 输入模块前置，首屏即可粘贴链接并开始分析。
- 示例判断明确标注 `CASE PREVIEW / 示意判断`，避免静态展示被误解为在线结果。
- 结果阅读顺序固定为路线与准入 → 下一步 → Guardrail → Suggested Reply → 重点 Evidence → 全部 Evidence → Run Details。
- 现有动态 hooks、表单、回复编辑、证据 tabs、运行详情和 mode 切换保持可用。

### Evaluation

- 采用“校准报告”语法，区分主路线准确率、路线表现、开发自主性和安全观测。
- 保留真实指标：22 条人工核验 Issue、14 / 22、63.6%、needs_info 13 / 14、ready_for_coding 0 / 5、docs_help 1 / 3、重复运行 5 / 5、安全违规 0。
- 不再用相同图表表达两个不同含义的 0；安全 0 使用观测清单，开发准入 0 / 5 使用路线条。

### Architecture

- 在一个约 760–860px 的桌面画布内完成阅读：GitHub Issue → Observe / Plan / Retrieve / Assess / Decide → Evidence Lane → Admission Gate → 两个出口。
- Evidence Lane 统一放置 Issue、评论、文档、源码、历史 Issue、BM25、BGE-M3、Hybrid RRF 和 Evidence Snapshot。
- Gate 作为中央信息模块，展示代码依据、实现目标、测试计划、验收条件；菱形只保留为品牌徽记。
- 去掉大面积环形装饰和发光轨道，连接线只表达数据方向。
- 保留 `data-arch-node`、Tab / hover 聚焦、Escape 清除和移动端纵向阅读。

### About

- 只保留一张总路径图。
- V1–V5.6.3 时间线每项突出发现的问题、设计决策和下一步问题。
- 增加真实产物关系：Issue、Evidence Snapshot、Guardrail、Human Review、Decision。

## Visual system

- Background: warm paper `#F6F4EF` with one low-contrast paper texture layer.
- Surface: `#FFFDF9` and raised paper `#F1EFE9`.
- Text: ink `#20262B`; muted `#697177`; line `#D9D6CE`.
- Accent: indigo `#5B5C88`; warning: amber `#A8752B`; success: mint `#47745F`.
- Corner radius stays small (6–12px); use borders and open canvas before adding shadows.
- Motion is quiet and optional; all decorative motion stops under `prefers-reduced-motion`.

## Constraints

- Do not change Agent、API、RAG、Guardrail、Replay、Benchmark or real data.
- Keep section IDs `home`, `demo`, `evaluation`, `architecture`, `about` and existing navigation behavior.
- Keep all current dynamic selectors and architecture focus hooks working.

## Acceptance criteria

- Desktop and mobile screenshots show the same Evidence Gate vocabulary and color semantics.
- Architecture can be understood without following long connector paths or reading hover-only details.
- Online analysis input is visible early, and populated results follow the specified reading order.
- Existing browser, release, architecture focus and motion tests pass, with no horizontal overflow at 390px, 768px and 1440px.
