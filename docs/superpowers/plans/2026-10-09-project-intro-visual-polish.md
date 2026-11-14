# IssueGate 项目介绍页视觉精修 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking via update_plan.

**Goal:** 将现有 `#about` 项目介绍页调整为附件截图所示的清晰、可读、证据优先的视觉，同时保留真实冻结案例、路由和现有交互。

**Architecture:** 继续使用 `portfolio/index.html` 的语义化项目介绍结构、`about-template.css` 的页面级隔离样式和 `about-template.js` 的冻结案例数据绑定。优先通过 CSS 调整排版、容器、状态层级和响应式布局，仅在证据文案或可读性确有需要时微调 HTML；不使用整张截图替代页面内容。

**Tech Stack:** HTML5, CSS3, vanilla JavaScript, Playwright, Node.js 项目检查脚本。

---

### Task 1: 建立当前页基线并锁定事实数据

**Files:**
- Read: `portfolio/index.html`
- Read: `portfolio/about-template.css`
- Read: `portfolio/about-template.js`
- Read: `portfolio/demo_cases.json`
- Test: `tests/project_intro_template.cjs`, `tests/project_intro_browser.cjs`

- [ ] **Step 1: 运行现有结构和浏览器检查，记录失败项与当前几何尺寸**

Run:

```powershell
node tests/project_intro_template.cjs
node tests/project_intro_browser.cjs
```

记录与页面介绍相关的失败，不修改其他路由或未提交文件。

- [ ] **Step 2: 核对冻结案例中的事实字段**

确认页面继续显示 `pandas-dev/pandas #50296`、标题 `BUG: groupby sort issue when using rolling`、证据计数 `Issue 1 / 评论 3 / 源码 3 / 文档 2`、模型建议 `需要补充信息` 与准入 `暂不放行`。

- [ ] **Step 3: 记录页面级 CSS 变量和响应式断点**

以 `#about.active` 为作用域，保留现有全局字体和按钮路由规则，确认新规则不会覆盖首页、架构页或计费页。

### Task 2: 调整全局容器与排版层级

**Files:**
- Modify: `portfolio/about-template.css`

- [ ] **Step 1: 将项目介绍内容统一到 1200–1240px 内容容器**

更新 `.about-template` 的宽度为 `min(1240px, calc(100% - 64px))`，在窄屏保留 `20px–24px` 侧边距；统一章节左右边线，减少由不同模块独立宽度造成的错位。

- [ ] **Step 2: 建立页面级字号、颜色与间距变量**

在 `#about.active` 中维护暖白背景、深蓝黑正文、灰紫辅助色、品牌紫、橙色警告、浅边框和深色边界区变量。正文、按钮、导航、标签显式继承项目无衬线字体，代码片段继续使用等宽字体。

- [ ] **Step 3: 调整桌面基础字号与垂直节奏**

将首屏说明设为约 `18px/1.65`，分区主标题设为 `34–38px`，卡片标题设为 `18–22px`，普通正文设为 `16px/1.6`，相邻主分区使用 `72–88px` 间距，删除重复表达同一层级的长分隔线。

- [ ] **Step 4: 添加移动端基础规则**

在 `max-width: 760px` 下将容器侧边距降至 `20px`，主标题降至 `42–48px`，按钮允许堆叠，所有网格改为单列并禁止横向溢出。

### Task 3: 精修首屏工作台与三项价值

**Files:**
- Modify: `portfolio/about-template.css`
- Modify: `portfolio/index.html` only if evidence labels need readable copy

- [ ] **Step 1: 调整首屏双栏比例与对齐**

使用约 `0.9fr / 1.1fr` 的 hero 网格、`48px` 列间距，让主标题、说明和按钮与右侧工作台垂直中心对齐；标题保持“先有证据，/ 再做决定。”两行语义。

- [ ] **Step 2: 提高工作台内容可读性**

将英文案例标题提高到 `20–22px`，证据类别设为 `14–15px`，状态标题设为 `17–18px`；让两列内卡片共享顶部基线，保留 `Issue 1 / 评论 3 / 源码 3 / 文档 2` 的真实计数。

- [ ] **Step 3: 降低装饰噪声并保留一层浅紫背板**

收轻 `.workbench-window` 阴影，保留一层低对比度背板和可读浮签；移除不必要的内部重描边，不改变“示例回放”按钮的现有语义和路由。

- [ ] **Step 4: 调整三项价值条**

维持三等分布局，统一图标容器尺寸、标题 `16px`、说明 `14px`，让分隔线短于模块高度；窄屏改为纵向堆叠。

### Task 4: 精修开发判断、判断机制与证据解释

**Files:**
- Modify: `portfolio/about-template.css`
- Modify: `portfolio/index.html` only where existing preview copy obscures real evidence

- [ ] **Step 1: 统一开发判断的左对齐关系**

让 `01 / 开发判断`、主标题和右侧说明从同一内容基准线开始，右侧三个问题使用等宽条目、`20px` 图标、`16px` 标题和 `14px` 说明，不为每个问题增加独立卡片。

- [ ] **Step 2: 将判断机制改成 72% / 28% 内容关系**

保留一个外层演示面板、中间分隔和实际证据卡；标签栏只保留底边和选中下划线；清单行提高到可读字号并让底部说明紧跟五项准入条件。

- [ ] **Step 3: 保持真实证据预览与受控代码高度**

保留 E05 与 E08 的真实来源、链接、行号和已有短片段；代码区域显示 3–5 行，避免首次可见区域出现长链接横向滚动。详情链接继续使用现有真实 GitHub 地址。

- [ ] **Step 4: 将右侧三段解释与主体顶部对齐**

让“证据先行 / 模型建议 / 人工确认”从演示顶部开始排列，序号、标题和正文使用一致的列间距与 `24–32px` 段间距，窄屏移到演示下方。

### Task 5: 重整流程、深色边界和完整案例收尾

**Files:**
- Modify: `portfolio/about-template.css`
- Modify: `portfolio/index.html` only if semantic spacing wrappers are required

- [ ] **Step 1: 统一五步流程节点**

保留“读取 Issue → 查找依据 → 形成判断 → 检查准入 → 准备回复”，使用五个等宽节点、`44–48px` 图标容器和穿过圆心高度的连接线；仅第 3、4 步保留橙色状态点。

- [ ] **Step 2: 提高深色边界区的内容权重**

让左右内容共用页面容器，左侧标题约 `36–40px`、正文 `16px`，右侧三行 `15–16px`；底部四项边界使用 `20–22px` 图标与 `15px` 文字，保持纯深紫灰背景。

- [ ] **Step 3: 扩大完整案例卡片并明确行动层级**

为案例摘要提供 `24–28px` 内边距和自然高度；右侧状态按“模型建议 / 开发准入 / 下一步”对齐；保留主按钮“查看完整示例”和次行动“开始在线分析”，两者继续指向现有 replay/live 入口。

- [ ] **Step 4: 处理移动端收尾布局**

在窄屏将案例双列、深色区左右列、CTA 按钮组改为单列，确保标题、状态和按钮在 390px 宽度内完整可见。

### Task 6: 运行验证并检查差异

**Files:**
- Test: `tests/project_intro_template.cjs`
- Test: `tests/project_intro_browser.cjs`
- Test: relevant existing portfolio checks

- [ ] **Step 1: 启动现有静态页面并检查 1440px 与 390px**

使用项目现有的本地预览入口，在浏览器中打开 `#about`，分别检查桌面和手机宽度的首屏、工作台、机制区、流程、深色区和页脚。

- [ ] **Step 2: 运行项目介绍页检查**

Run:

```powershell
node tests/project_intro_template.cjs
node tests/project_intro_browser.cjs
```

Expected: both commands exit 0; no page errors; `document.scrollWidth === innerWidth` at all checked widths; frozen counts and CTA routes remain correct.

- [ ] **Step 3: 运行相关全站检查**

Run the existing portfolio browser, polish and release checks that are compatible with the current working tree. Record unrelated failures separately and do not rewrite unrelated files.

- [ ] **Step 4: 检查 diff 与缓存版本**

Run:

```powershell
git diff --check
git diff -- portfolio/index.html portfolio/about-template.css portfolio/about-template.js docs/superpowers/plans/2026-10-09-project-intro-visual-polish.md
```

确认只有项目介绍页视觉相关变更和本计划文件，且 HTML/CSS/JS 查询字符串已更新到新的视觉版本。
