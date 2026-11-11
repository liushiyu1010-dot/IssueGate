# IssueGate — 90–120 秒中文 Demo 视频脚本

最终校对版：保留原产品故事与评测结论，按现有页面位置调整指引，补齐 Suggested Reply。面向 AI 产品经理求职。

## 0–15s · Home

「这是 IssueGate，一个 GitHub Issue 分诊和开发准入 Agent。在 Coding Agent 写代码之前，它先判断：这个问题，真的准备好进入开发了吗？」

## 15–55s · Live / Replay

「这里可以输入公开的 GitHub Issue 链接。本地 Live 会实际检索证据；这次为了让演示时间可控，我打开冻结评测的 Replay。

先看顶部结论：需要补充信息，暂不进入开发。下面可以查看运行步骤和每条证据的来源。Replay 展示的是当时的真实记录，不是现在重新调用模型。」

画面：从 URL 输入区切到 Replay，选择“信息不足”；先停留结果摘要，再扫过运行记录。不要为了凑时长等待真实 Live 返回。

## 55–80s · Evidence + Guardrail

「这里把两件事分开：证据够不够下结论，以及够不够写代码。模型给出建议后，还要经过确定性的 Guardrail，检查代码依据、实现方案、测试和验收条件。模型的推荐，不等于最终开发准入。」

画面：切一次 Evidence tab、展开一条来源，再展示 Evidence Sufficiency 与 Guardrail。不要把示例字段说成实时执行日志。

## 80–105s · Suggested Reply

「结果后面还会给出建议回复。维护者可以切换中英文，修改措辞，再复制出去。它根据本次结果生成，不会另调模型，也不会自动发到 GitHub。最后的确认权，仍然留在人手里。」

画面：回到摘要下的建议回复，切换 English，编辑一句，点击复制。

## 105–120s · Evaluation + Insight

「22 个真实、人工审核的 Issue，路线准确率是 63.6%。过度开发为零，但该进入开发的五个案例也全没判对。它变得过于保守。下一步的重点，是 Readiness Calibration。」

画面：突出 14/22、ready_for_coding 0/5 与 Safety–Autonomy Insight。

## 录制备注

- 这是筛选过的人工审核基准，不代表生产流量分布；不使用“生产可用”“高准确率”等说法。
- 保留原设计原则：Agent reasons. Retrieval grounds. Rules guard. Human confirms.
- 公网演示使用 Replay。Live 暂仅本地研究环境开放；不要把前端托管描述为公网后端已上线。
- 控制在 90–120 秒；先试读，再用页面停留与剪辑微调，未宣称已实际录制计时。
- 避免拍到终端凭证、个人目录和环境文件。Demo Video URL 待录制上传后填入发布清单。
