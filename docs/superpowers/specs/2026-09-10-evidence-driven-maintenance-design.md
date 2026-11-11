# IssueGate Evidence-Driven Maintenance Design

## Product problem

IssueGate 当前能够读取公开 GitHub Issue、执行关键词分类、检索历史 Issue 或文档，并输出开发准入路由。真实样本审计表明，这套流程只能完成浅层分诊，无法稳定帮助维护者推进开发：

| Issue | 实际内容 | 当前输出 | 失败类型 |
|---|---|---|---|
| `langgraph#8871` | 语义搜索分页忽略 offset 的缺陷 | 文档答疑并引用无关 README | 错误分类、无效引用 |
| `langgraph#8881` | 带集成边界的长期记忆提案 | 请求补充使用背景 | 忽略已有方案和产品取舍 |
| `langgraph#8859` | 已定位文件、行号并提供基准测试的性能问题 | 请求补充版本、环境和复现步骤 | 未识别充分技术证据 |
| `langgraph#8861` | 提供复现命令和疑似全局状态根因的测试故障 | 请求补充版本和预期行为 | 未形成排查与修复路径 |

现有置信度只有 62%、82%、90% 三个固定档位；Agent 通常固定执行“读取 Issue + 一次检索”，没有根据证据缺口继续读取源码或关联讨论。产品需要从“给 Issue 贴标签”升级为“帮助维护者做受理决策，并为进入开发的问题生成可执行维护方案”。

## Product goal

为公开 GitHub 仓库提供证据驱动的两层交付：

1. **维护者决策卡**：回答是否受理、为什么、影响什么、下一步由谁做。
2. **开发维护方案**：对准入问题给出根因假设、代码范围、修改步骤、测试方案、风险和 Coding Agent 任务包。

DeepSeek 负责语义理解、证据重排和方案生成；确定性后端负责公开仓库限制、工具预算、引用完整性、文件路径校验、准入规则和失败降级。

## Non-goals

- 不自动修改仓库代码、创建分支、提交 PR、回复或关闭 Issue。
- 不分析私有仓库。
- 不克隆完整仓库，不建立全量代码语义索引。
- 不把模型生成的根因假设表述为已验证事实。
- 不以固定高置信度或合成评测结果冒充真实用户效果。

## Selected approach

采用两阶段结构化 DeepSeek 工作流，默认模型为 `deepseek-chat`，通过服务端环境变量配置：

```text
DEEPSEEK_API_KEY
DEEPSEEK_MODEL=deepseek-chat
DEEPSEEK_BASE_URL=https://api.deepseek.com
```

选择两阶段而不是单次生成的原因：第一阶段先识别问题类型和证据缺口，决定是否需要历史 Issue、文档、讨论或源码；第二阶段只使用经过校验的证据生成维护方案。这样可以减少无关检索和无依据结论，同时保留清晰的失败归因。

不采用多 Agent：MVP 的任务边界明确，一个 LangGraph 状态机配合两个模型节点即可完成；拆分多个角色会增加延迟、成本和调试复杂度。

## User experience

### Analysis state

页面明确显示当前分析模式：

- `DeepSeek 深度分析`：模型调用成功，允许展示维护方案。
- `规则降级模式`：没有 Key、模型超时或响应无效；只展示基础分诊和证据，不展示推测性的开发方案。

进度阶段改为：

1. 读取 Issue 与仓库信息；
2. 提取技术线索和证据缺口；
3. 检索历史 Issue、文档、讨论或源码；
4. 核验证据与代码位置；
5. 生成维护者决策卡；
6. 对准入问题生成开发维护方案。

### Layer 1: maintainer decision card

决策卡包含：

- `summary`：不超过 80 字的问题摘要。
- `category`：bug、performance、feature、question、documentation、test_flake、unknown。
- `disposition`：ready_for_coding、needs_info、duplicate_review、docs_help、decline。
- `priority`：P0、P1、P2、P3，并给出用户影响和紧迫性依据。
- `impact_scope`：受影响用户、功能和运行条件。
- `evidence_sufficiency`：sufficient、partial、insufficient。
- `evidence_gaps`：仍缺少且确实影响决策的信息。
- `related_issues`：三级关系与证据 ID。
- `rationale`：逐条引用证据的受理理由。
- `maintainer_actions`：按顺序列出的维护动作。
- `confidence`：由各分项分数组成，不再使用固定档位。

### Layer 2: development maintenance plan

只有 `disposition=ready_for_coding` 且关键文件路径通过后端校验时展示：

- `problem_mechanism`：问题发生机制，区分事实与推断。
- `root_cause_hypotheses`：最多 3 条，每条包含描述、支持证据、反证、验证方法和分项置信度。
- `affected_code`：仓库中真实存在的文件路径、符号和相关原因。
- `recommended_approach`：推荐修改策略及选择理由。
- `alternative_approaches`：最多 2 个有实质差异的备选方案及取舍。
- `implementation_steps`：可执行且有顺序的修改步骤。
- `test_plan`：复现测试、单元测试、回归测试和性能测试。
- `acceptance_criteria`：可验证的完成标准。
- `risks`：兼容性、性能、并发、数据迁移或行为变化风险。
- `open_questions`：无法从证据回答且会阻塞实现的问题。
- `coding_agent_packet`：整合以上字段形成的结构化下游输入。

## Evidence model

所有模型可用材料先转换为统一 Evidence：

- 当前 Issue 正文；
- 历史 Issue 搜索结果；
- 历史 Issue 详情和截止时间之前的评论；
- Markdown/MDX 文档；
- Issue 明确提到或工具检索到的源码文件；
- 仓库元数据。

每条 Evidence 必须包含唯一 ID、类型、仓库、标题、摘要、HTTP URL、获取时间和内容摘要。源码 Evidence 额外包含仓库相对路径、行号范围和 commit SHA。模型只能引用传入的 Evidence ID。

## Retrieval strategy

### Technical clue extraction

第一阶段 DeepSeek 输出结构化线索：

- 错误类型、错误信息和堆栈符号；
- 文件路径、类、函数、配置项和命令；
- 版本、平台和运行环境；
- 复现步骤、预期与实际行为；
- 性能基准、复杂度和测试结果；
- 提交者已经给出的根因与修复建议。

后端保留正则抽取作为校验与降级来源，并合并模型结果。

### Dynamic tool policy

- Bug、性能问题和测试故障：历史 Issue 检索后，优先读取 Issue 明确引用的源码文件与符号。
- 功能建议：检索相似提案、架构文档和扩展点，不强制要求 Bug 模板字段。
- 使用咨询和文档问题：先检索文档；只有文档证据直接回答问题时进入 `docs_help`。
- 首轮证据不足时允许补充一种工具；证据已充分时提前停止。
- 最大 6 次逻辑工具调用、最多 5 条历史 Issue、最多 5 个源码文件、源码总字符不超过 30,000，整条工作流不超过 45 秒。

### Code context tool

代码上下文工具执行以下步骤：

1. 校验路径属于目标公开仓库，拒绝 `..`、绝对路径和跨仓库 URL。
2. 优先读取 Issue 中明确出现的路径。
3. 对类名、函数名和错误符号使用 Git tree 路径筛选与有限文本搜索。
4. 返回最相关的最多 5 个文件片段，不返回整个仓库。
5. 记录 commit SHA，确保方案引用的代码版本可追溯。

## Model calls

### Call 1: issue understanding and retrieval plan

输入当前 Issue、仓库元数据和规则抽取结果。输出严格 Pydantic JSON：问题类别、技术线索、已有证据、证据缺口、建议检索工具和检索词。模型不能给出最终受理结论。

### Call 2: decision and maintenance plan

输入当前 Issue、经过校验的检索证据和工具执行记录。输出维护者决策卡；满足准入条件时同时输出开发维护方案。后端执行以下约束：

- 所有引用 ID 必须存在且唯一；
- 所有代码路径必须对应代码 Evidence；
- 根因假设必须明确标记为 hypothesis；
- `ready_for_coding` 必须有复现或验证路径、至少一个代码证据和可验证验收标准；
- `docs_help` 必须有直接回答问题的文档证据；
- `confirmed_duplicate` 只接受结构化平台或人工确认标志；
- 校验失败时降级到维护者决策卡，并说明未生成开发方案的原因。

## Confidence design

置信度是可解释的决策充分度，不宣称为统计概率。总分由以下部分组成：

- 分类一致性 20%：规则与 DeepSeek 分类是否一致，技术线索是否支持分类。
- 信息完整度 20%：当前问题类型真正需要的关键材料是否存在。
- 证据相关性 30%：被引用材料是否直接支持结论。
- 代码定位充分度 20%：文件和符号是否真实存在并与问题相关。
- 决策约束满足度 10%：当前 disposition 的必要条件是否满足。

页面展开显示分项分数。模型不能直接填写总置信度，后端根据校验结果计算。

## Failure handling

- 无 DeepSeek Key：显示规则降级模式和“深度维护方案未生成”。
- 模型超时、HTTP 错误或 JSON 无效：保留已检索证据，返回基础分诊并记录失败原因。
- GitHub 限流：显示恢复时间；若本地索引存在同一 commit 或更早快照，可显示缓存证据并标注时间。
- 找不到源码：不得猜测文件路径，输出需要维护者确认的搜索线索。
- 引用不支持结论：删除该结论或降级为待验证假设。
- 证据相互冲突：同时展示冲突证据，不生成确定性根因。

## Evaluation design

### Real-case audit set

建立至少 20 条独立真实 Issue 小样本，覆盖 Bug、性能、测试故障、功能建议、咨询和文档问题。每条数据保存创建时点的 Issue、历史材料与代码快照，后续评论和解决状态仅用于金标，不提供给被评测策略。

### Baselines

在相同数据和截止时间上对比：

1. 当前规则基线；
2. DeepSeek 单次直接生成；
3. 固定检索后生成；
4. 两阶段动态检索方案。

### Metrics

- 维护决策可采纳率：2 分直接采用、1 分少量修改、0 分不可用。
- 开发方案可执行率：是否包含真实代码位置、可执行步骤、测试和验收标准。
- 无效追问率：要求补充的信息是否已在 Issue 中存在或不影响决策。
- 无关引用率：引用是否不能支持对应结论。
- 路径准确率：建议文件是否真实存在且与问题相关。
- 假设支持率：根因假设是否有至少一条支持证据和验证方法。
- 平均/P95 延迟、DeepSeek token 消耗和逻辑工具调用数。

### MVP acceptance criteria

在 20 条真实审计集上：

- 两阶段方案的维护决策可采纳率至少比当前规则基线提升 25 个百分点；
- 无效追问率不高于 15%；
- 无关引用率不高于 10%；
- 展示的代码路径准确率为 100%；
- 对进入开发的样本，开发方案可执行率不低于 70%；
- 所有根因假设均包含证据、验证方法和不确定性标记；
- P95 总处理时间不超过 45 秒。

这些数值是验收目标，只有实际运行评测后才能作为项目结果。

## Architecture changes

- `issuegate/domain.py`：新增决策卡、根因假设、代码证据、维护方案和置信度分项模型。
- `issuegate/deepseek.py`：DeepSeek 客户端、两类严格响应模型和失败回退。
- `issuegate/clues.py`：规则技术线索抽取及模型线索合并。
- `issuegate/github.py`：历史 Issue 详情、截止时间评论、源码文件与 commit SHA 读取。
- `issuegate/service.py`：证据写入、代码路径校验和新工具适配。
- `issuegate/agent.py`：两阶段模型节点、动态补充检索和停止条件。
- `issuegate/evaluation.py`：四组策略执行、真实审计指标和失败分类。
- `issuegate/api.py`：返回分析模式和两层结果。
- `issuegate/web/*`：展示模式标记、决策卡、置信度分项和开发维护方案。

## Security and privacy

- DeepSeek Key 只从服务端环境变量读取，不进入网页、API 请求体、SQLite 或日志。
- GitHub Token 继续只存在于当前请求内存，不发送到 raw 内容域或 DeepSeek。
- 发送给 DeepSeek 的内容仅来自公开仓库，并限制字符预算。
- 模型响应不包含可执行权限，不触发写仓库操作。

## Definition of done

- 无 Key、模型异常和规则降级路径均可稳定演示。
- 有 Key 时两阶段调用生成结构化决策卡和开发维护方案。
- 真实源码路径、引用 ID 和仓库边界由后端验证。
- Web 页面能区分事实、假设、风险和待确认问题。
- 至少 20 条真实 Issue 审计集可重复运行四组策略。
- 自动测试覆盖 DeepSeek 响应边界、动态工具选择、代码路径安全、准入约束和新 UI/API 字段。
- README 清楚说明配置、模型职责、评测口径和合成/真实数据边界。
