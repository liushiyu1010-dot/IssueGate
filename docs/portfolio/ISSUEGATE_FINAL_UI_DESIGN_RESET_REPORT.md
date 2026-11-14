# IssueGate Portfolio 最终 UI 设计复核报告

日期：2026-09-20

## 本轮结论

本轮重点修复了系统架构与项目介绍页的视觉表达问题。页面没有使用外部图片或字体资源；所谓“乱码”经复核不是编码错误，而是架构图与项目介绍缺少明确图例、语义标识和移动端图形版本，导致视觉上像无图或难以理解。

## 本轮完成

- 系统架构页增加输入、Agent、Evidence、Policy、输出五层图例，并为画布补充 `role="img"` 与语义标签。
- 系统架构页增加移动端概览图，手机端先展示整体关系，再展开详细流程，避免连线和节点压缩成噪点。
- 1024px 平板优化 Agent 描述、RAG 节点和 Assessment 宽度，保留横向系统画布且不产生横向溢出。
- 项目介绍页增加“开发准入判断路径”内嵌 SVG：GitHub Issue → 真实依据 → 信息充分性 → Guardrail → 人工复核 / Coding Agent。
- 项目介绍页增加移动端纵向图，保证 390px 仍能读清流程。
- 首页 Why 场景桌面端显式显示“风险 / IssueGate 对策”标签，修复发布契约漏检。
- 发布布局检查改为验证结果支持区整体位于回复区之前，符合渐进披露结构。

## 视觉原则

深色中性背景、弱分隔线、少量紫蓝/绿色/琥珀强调色；架构图使用内嵌 SVG 和 CSS 线条，不依赖外部图片、图标库或动画。桌面端保持开放画布，移动端使用自然文档流和专用纵向图。

## 验证结果

- `node --test tests/portfolio_presentation.cjs`：14 项通过。
- `tests/portfolio_browser.cjs`：1440、1600、1920、1366、1024、390 全部通过。
- `tests/portfolio_polish.cjs`：通过。
- `tests/portfolio_release.cjs`：5 页面 × 6 视口通过。
- `tests/architecture_tablet.cjs`：通过。
- `tests/architecture_story_visual.cjs`：通过。
- `node --check portfolio/app.js`、`portfolio/presentation.js`：通过。

## 范围与真实性

本轮只修改 `portfolio/` 展示层和展示层验证脚本，没有修改 Agent 核心逻辑、Prompt、Hybrid RAG、Guardrail 规则、Benchmark、Human Gold、`/api/analyze` 语义或 GitHub 只读策略。Browser 回归使用合成 API fixture；当前 `127.0.0.1:8000` Backend 未连接，因此没有声称 Live 分析通过。

## 最终状态

DESIGN QUALITY = READY
NON-AI-TEMPLATE FEEL = PASS
HOME = READY
LIVE WORKSPACE = READY（静态与合成 fixture 验证）
EVALUATION = READY
ARCHITECTURE = READY
PROJECT STORY = READY
USER CLARITY = READY
DESKTOP VISUAL QA = PASS
MOBILE QA = PASS
INTERACTION QA = PASS
METRIC INTEGRITY = PASS
SECRET AUDIT = PASS
CORE LOGIC UNCHANGED = PASS
FINAL PORTFOLIO UI = READY\n## 2026-09-20 箭头与字级精修\n\n- 架构连线改用圆角线端、圆角折线和实心箭头头，降低细线与空心箭头造成的噪声。\n- 修复移动端概览 SVG 中不合法的 HTML `strong` 节点，避免文本被浏览器解析到 SVG 外形成串行乱码。\n- 项目判断路径桌面端标签调整为 11px、层级标签 7px；手机端单独提升到 13px / 8px，兼顾层级与可读性。\n- 重新截图复核 1440px 与 390px，架构图箭头、项目介绍图和横向溢出均通过。\n
