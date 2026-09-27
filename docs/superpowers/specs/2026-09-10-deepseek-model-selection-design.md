# IssueGate DeepSeek 模型选择设计

## 目标

让使用者在网页中选择当前 DeepSeek API 账号可用的模型，同时确保 API Key 只存在于服务端进程。默认模型由旧的 `deepseek-chat` 更新为当前官方主模型 `deepseek-flash`。

## 方案选择

采用“服务端动态发现 + 安全回退”。后端使用本机环境变量中的 DeepSeek API Key 请求 `GET /models`，向网页返回经过校验的模型 ID 和中文说明。若 DeepSeek 模型列表接口不可用，后端返回 `deepseek-flash` 与 `deepseek-v4-pro` 两个当前官方主模型作为回退选项，并标记列表来源。

未采用纯前端硬编码，因为模型会更新、退役或被路由到其他底层模型。未采用浏览器直接访问 DeepSeek，因为这会向网页暴露 API Key。

## 接口与数据流

新增 `GET /api/models`：

- 有 API Key 且远端成功：返回账号实际可用的模型列表，`source=remote`。
- 无 API Key：返回安全回退列表，`source=fallback`，并说明当前分析会使用规则模式。
- 远端超时、鉴权失败或响应无效：返回安全回退列表，`source=fallback`，附带不含密钥和上游响应正文的提示。

响应中的每个模型包含 `id`、`name`、`description` 与 `recommended`。默认优先选择环境变量 `OPENAI_MODEL`；该值不存在于可用列表时选择 `deepseek-flash`；仍不存在时选择返回列表第一项。

扩展 `POST /api/analyze` 请求，增加可选字段 `model`。网页加载时请求 `/api/models` 并填充下拉框，分析时携带选中模型。服务端只允许本次可用列表中的模型 ID；非法 ID 返回 422。服务端使用该模型创建请求级 `LLMEnhancer`，不同用户请求之间不共享选择状态。

内置演示继续保持离线确定性结果，不携带模型、不消耗模型额度。

## 配置兼容

继续兼容现有环境变量名，减少对当前工程的改动：

```text
OPENAI_API_KEY=<DeepSeek API Key>
OPENAI_BASE_URL=https://api.deepseek.com
OPENAI_MODEL=deepseek-flash
```

`start-deepseek.ps1` 默认设置 `deepseek-flash`。网页展示“DeepSeek Flash”和“DeepSeek V4 Pro”，实际请求始终使用 API 返回的精确 ID。旧别名若由账号的 `/models` 返回，可以展示；不主动硬编码 `deepseek-chat`、`deepseek-reasoner` 或已经退役的别名。

## 模块边界

- `issuegate/models.py`：负责调用 DeepSeek `/models`、解析响应、生成安全回退列表和选择默认值。
- `issuegate/domain.py`：定义模型选项、模型列表响应和分析请求的 `model` 字段。
- `issuegate/api.py`：暴露 `/api/models`，将所选模型传给服务层。
- `issuegate/service.py`：校验模型并创建请求级增强器。
- `issuegate/web/index.html`、`app.js`、`styles.css`：展示模型选择、来源和规则降级状态。

## 异常与安全

- API Key 不进入 HTML、JSON、日志、SQLite 或模型选择请求体。
- 上游错误不回传响应正文，避免泄露账号信息。
- `/models` 设置短超时；失败不阻断规则模式和页面加载。
- 用户提交的模型 ID 必须与服务端当前允许列表精确匹配，不能作为 URL、Header 或任意上游参数使用。
- 模型列表为空时网页禁用模型下拉，但仍允许规则模式分析。

## 测试与验收

- 模型客户端能够解析标准 `/models` 响应并忽略空值、重复项和非字符串 ID。
- 无 Key、超时、鉴权失败和无效 JSON 均返回回退列表，不泄露错误正文。
- 默认模型选择遵循“环境变量值、`deepseek-flash`、首项”的顺序。
- `/api/models` 返回稳定结构；`/api/analyze` 接受有效模型并拒绝伪造模型。
- 服务层把请求选中的模型传入 `LLMEnhancer`，未选择时使用服务端默认值。
- 首页包含模型选择控件，前端请求体包含当前选择；内置演示不调用模型。
- 全量 pytest 通过，并在浏览器中验证加载、选择、分析、回退和错误提示。
