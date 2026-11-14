# IssueGate 工作台最大化布局实施计划

> **For agentic workers:** 本计划由当前会话内联执行，逐项完成并记录验证结果。

**Goal:** 基于 2026-10-19 分析记录最终版，完成 UI Pack 工作台最大化样式并交付新版 Windows ZIP。

**Architecture:** 保留当前 Python/pywebview 窗口外壳与业务 store。原生窗口状态事件向 WebView 同步最大化/还原状态，工作台根据状态选择固定 CSS px 版式；发行包从项目源码重新构建到独立“最新版”目录，保留已指定的基线目录。

**Tech Stack:** Python 3.12、pywebview 6、FastAPI static fallback、原生 HTML/CSS/JavaScript、pytest、Node.js、PyInstaller。

---

### Task 1: 原生布局状态同步

**Files:**
- Modify: `desktop/window_manager.py`
- Test: `tests/test_window_contract.py`

- [ ] 先扩展 FakeWindow 事件，使测试能触发 maximized、restored、minimized、loaded。
- [ ] 增加测试：最大化与还原事件分别向主窗口执行环境写入布局状态；最小化恢复后沿用进入最小化前的状态。
- [ ] 运行 `python -m pytest tests/test_window_contract.py -q`，确认新测试因缺少状态同步而失败。
- [ ] 实现仅作用于主窗口的事件订阅和页面加载补同步；不改窗口参数或启动逻辑。
- [ ] 重跑测试，确认状态转换通过。

### Task 2: 工作台结构与素材

**Files:**
- Modify: `ui/pages/workbench.js`
- Use: `assets/workbench/workbench-evidence-hero.png`, `mode-quick.png`, `mode-deep.png`, `recent-empty.png`
- Test: `tests/test_stable_canvas.py`, `tests/ui-contract.cjs`

- [ ] 增加渲染测试，确认最大化属性、四个素材 URL、独立建议/准入标签、最近记录标题行和记录行。
- [ ] 运行对应测试确认缺少结构与素材引用时失败。
- [ ] 更新示例卡片与最近记录 DOM，保留现有数据来源、动作、无数据语义和可访问名称。
- [ ] 重跑 UI 契约与固定画布测试。

### Task 3: 固定画布样式

**Files:**
- Modify: `ui/styles.css`
- Test: `tests/test_stable_canvas.py`

- [ ] 增加样式约束测试，要求 1624px 页面画布、940/660px 双栏、24px 间距、固定显示框与滚动视口，且不含缩放或视口比例规则。
- [ ] 运行测试确认现有 1500px/弹性比例规则不满足目标。
- [ ] 添加工作台专属 maximized 样式；仅在原生状态切换时启用，普通模式沿用既有样式。
- [ ] 验证布局规则不会覆盖 dialog、popover 或下拉层。

### Task 4: 构建、检查与交付

**Files:**
- Generate: `updated-release/2026-10-19/IssueGate Desktop 最新版/`
- Generate: `updated-release/2026-10-19/IssueGate Desktop 最新版.zip`
- Remove: 该日期目录中其余旧版本 ZIP

- [ ] 运行 Python 单测、Node UI 契约和资产校验。
- [ ] 对六种窗口尺寸运行浏览器尺寸检查，确认字体、图片、列宽和顺序固定。
- [ ] 用 `python build.py --output "updated-release/2026-10-19/IssueGate Desktop 最新版"` 构建发行包并核对 manifest、内置源码和 PNG。
- [ ] 验证 ZIP 完整可读，确认只留下新的最新版 ZIP；保留基线文件夹。
