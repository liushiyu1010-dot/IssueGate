# 打开小助手页面重设计实施计划

> **Goal:** 按 UI 包重做“打开小助手”入口页，保持固定 CSS px 画布，并让窗口操作与桌面宿主的真实状态一致。

**Architecture:** 保留现有应用壳层、导航和底部状态栏；页面组件负责结构与状态呈现，`app.js` 继续负责宿主操作和异步交互，局部样式使用固定宽度画布。五张透明 PNG 作为客户端静态资源写入 `assets/asset-manifest.json` 的 `client_png` 清单。

**Tech Stack:** 原生 JavaScript、HTML 模板字符串、CSS、Python 客户端资源清单、Node/Python 测试。

## 文件边界

- 新增：`assets/assistant/assistant-window.png`、`assistant-chat.png`、`snapshot.png`、`window-pin.png`、`local-shield.png`，均从随附 UI 包复制。
- 修改：`ui/pages/assistant.js` 实现标题、只读预览、真实窗口状态、功能卡片与帮助入口。
- 修改：`ui/styles.css` 添加助手入口页固定画布布局与局部样式，删除该页随视口改单列的旧规则。
- 修改：`ui/app.js` 为打开助手和真实偏好开关提供加载、错误、禁用、重试与帮助跳转状态。
- 修改：`assets/asset-manifest.json` 登记五张 PNG 的路径、用途、尺寸、透明度与哈希。
- 更新：`tests/ui-contract.cjs`、`tests/settings-contract.cjs`、`tests/test_assets.py` 中与页面、窗口能力和资源清单有关的契约。

## 执行清单

- [x] 将五张 PNG 复制至客户端静态资源目录，确认尺寸、RGBA 透明通道，并登记 manifest 哈希。`tests/test_assets.py`：8 passed。
- [x] 重写助手入口页组件：空态不编造任务数据；有共享任务时仅展示同一条真实记录；状态与偏好由桌面窗口 API 驱动；帮助按钮定位帮助中心的“使用悬浮助手”条目。`node tests/ui-contract.cjs`：41 passed。
- [x] 更新 `app.js`：打开时进入“正在打开”状态、防止重复提交；成功后刷新真实窗口可见状态；失败显示实际错误与重试；无桌面宿主时禁用原生操作；偏好开关通过现有 PATCH API 保存并回显。`node tests/settings-contract.cjs`：16 passed。
- [ ] 重写助手入口页专属 CSS：主画布宽 1540px，头部、58:42 主卡、三张说明卡与三步使用条保持固定字号、尺寸和排列；在任何缩小窗口下仅滚动或裁切，不响应式重排。
- [ ] 更新相关测试并运行页面契约、资源清单、窗口宿主测试；检查代码 diff 仅涉及客户端目录。
- [ ] 检查 1920px 默认/最大化基准、缩短高度、缩窄宽度及恢复基准时的固定布局；产物若可生成，保存在客户端目录。

## 验证命令

- `node tests/ui-contract.cjs`
- `node tests/settings-contract.cjs`
- `pytest -p no:cacheprovider tests/test_assets.py tests/test_window_contract.py`
- `pytest -p no:cacheprovider tests/test_stable_canvas.py`

本任务不提交 Git commit：Git 元数据位于客户端目录之外，写入会违反用户限定的写入边界。
