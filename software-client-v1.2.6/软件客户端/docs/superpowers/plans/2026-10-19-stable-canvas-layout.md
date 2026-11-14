# IssueGate 全站稳定画布布局实施计划

> **适用范围：** 主客户端所有页面与工作台设计包接入。

**目标：** 保持正式 EXE 默认窗口的现有视觉尺寸，并让窗口变化只改变外层可见范围；工作台接入全屏设计包中的四张独立素材，最终生成可验证的 EXE 与 ZIP。

**架构：** 原生窗口管理保持现状，WebView 外壳使用固定的 CSS px 页面画布，`.main-content` 负责页面滚动和横向可见范围。页面根节点与各自组件维持固定列数和尺寸，弹窗、下拉菜单和浮层继续由其既有层级处理。工作台使用设计包规定的 `1624px` 画布、`940px 660px` 双栏和独立 PNG 素材。

**技术栈：** 原生 Python/pywebview 窗口、静态 HTML/CSS/JavaScript、PNG 资产、Pytest、Node test、PyInstaller 构建脚本。

## 文件边界

- 创建：`AGENTS.md`，记录客户端长期稳定画布规则。
- 创建：`tests/test_stable_canvas.py`，锁定全站固定画布和工作台素材契约。
- 创建：`docs/superpowers/plans/2026-10-19-stable-canvas-layout.md`，记录实现和验证范围。
- 修改：`ui/styles.css`，在现有样式之后加入作用域明确的固定画布规则。
- 修改：`ui/pages/workbench.js`，接入设计包素材并整理最近分析与模型建议/最终准入文案。
- 修改：`ui/index.html`，恢复无查询参数的样式表引用，便于发行资产契约校验。
- 修改：`assets/asset-manifest.json` 与 `tests/test_assets.py`，登记新 PNG 并保留全站已有资源。
- 复制：`assets/workbench/` 下四张设计包 PNG。
- 不修改：`desktop/window_manager.py` 的原生窗口尺寸、最小尺寸、最大化和拖拽逻辑。

## 验证步骤

1. 运行稳定画布契约，确认固定宽度、固定工作台列宽、固定列数和禁止缩放规则。
2. 运行 Node 页面契约与全量 Pytest。
3. 启动正式 EXE，记录默认窗口/客户区尺寸与 DPI，并依次验证六种窗口状态。
4. 使用 `build.py` 生成新版发行目录，执行发行目录检查和 ZIP CRC/文件清单检查。
