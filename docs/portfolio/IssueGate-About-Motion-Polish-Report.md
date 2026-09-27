# IssueGate About Motion Polish Report

## 1. 原页面动态问题

About 页信息结构完整，但滚动过程中缺少阅读反馈：Hero、产品判断图、版本演进、评测洞察和最终结论都是静态出现；时间线主线没有表达“问题 -> 决策 -> 新问题”的连续关系。

## 2. Motion Design Principles

- 动效只解释层级和因果，不承担装饰。
- 使用一次性 reveal、短时 transition 和 IntersectionObserver。
- 不使用粒子、光球、渐变流光、数字 Count-up、3D、Lottie 或大型动画库。
- JS 失败时内容保持完整；Reduced Motion 下直接展示完整信息。

Motion tokens：`--motion-fast` 160ms、`--motion-base` 260ms、`--motion-slow` 560ms，并统一使用标准缓动曲线。

## 3. Hero 动效

项目介绍 Hero 的标题、说明和 metadata 以 55ms 到 135ms 的轻微错峰进入，位移约 10px，完成后保持静止。

## 4. Product Evolution Timeline

V1 到 V5.6.3 使用 IntersectionObserver 按阅读位置激活。节点轻微提高对比度，标题变亮，主线进度按已读节点填充；已读状态不会因为回滚而消失。

## 5. Connector 动效

产品判断图和 Problem -> Decision 工作流使用一次性 `stroke-dashoffset` 绘制，时长约 520ms，并按连接顺序错峰。没有循环流光。

## 6. Benchmark Turning Point

About 页没有强制添加不存在的 Before / After 图形。评测转折通过 V5.6.3 的真实发现、Safety–Autonomy 区域和下一阶段章节表达，避免制造新的指标或叙事结构。

## 7. Safety–Autonomy

进入评测洞察区域后，先显示安全性核验，再显示开发准入判断，后者延迟约 110ms。真实数值直接展示，不进行数字滚动。

## 8. Final Takeaway

结尾的“什么时候应该行动”和“什么时候应该停下来”分两段提高对比度，保留原文案和阅读顺序，不使用大幅缩放或弹跳。

## 9. Hover

桌面端仅对有语义的时间线内容和判断路径节点增加轻微边框、背景过渡。没有大阴影、放大卡片或紫色光晕。

## 10. Navigation

进入 `#about` 时，当前导航下划线使用短距离缩放过渡；没有长距离 pill 滑动。

## 11. Mobile

390px 下时间线保持竖向进度，动效时长缩短，关闭 hover 依赖，并通过浏览器检查确认没有横向溢出。

## 12. Reduced Motion

`prefers-reduced-motion: reduce` 下关闭 reveal、连接线绘制、时间线过渡、ambient motion 和 transform；所有内容直接可见。

## 13. Performance

未新增动画库、持续高频计时器或持续 scroll handler。实现使用一次性 IntersectionObserver 和 CSS transition；`motion.js` 不调用 API，也不参与业务决策。

## 14. Accessibility

动效不是理解内容的前提。语义、文案、指标和连接关系在无 JS、动画失败及 Reduced Motion 模式下仍然存在；视觉连接线保留原有文本和 aria 标签。

## 15. 删除的过度动画

没有加入粒子、光球、Animated Gradient、鼠标跟随、3D Tilt、疯狂 Parallax、打字机、数字 Count-up、全页同时飞入、无限循环流光或弹簧动画。

## 16. 业务逻辑

未修改 Agent、API、Benchmark、Live Analysis、评测指标或其他页面业务逻辑。新增逻辑仅位于 `portfolio/motion.js`，负责 About 页展示状态。

## Quality Gate

- MOTION QUALITY = READY
- TIMELINE MOTION = READY
- SCROLL EXPERIENCE = READY
- MICRO INTERACTION = READY
- REDUCED MOTION = PASS
- MOBILE MOTION = PASS
- PERFORMANCE = PASS
- NON-AI-TEMPLATE FEEL = PASS
- BUSINESS LOGIC UNCHANGED = PASS
- ABOUT MOTION POLISH = READY

验证：`tests/about_motion.cjs`、`tests/portfolio_visual_polish.cjs`、`tests/portfolio_browser.cjs`、`tests/portfolio_release.cjs` 均通过；同时完成 1440px 与 390px 慢滚动截图检查。
