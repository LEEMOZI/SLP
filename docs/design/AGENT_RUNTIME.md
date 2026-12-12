# SLP Agent Runtime（LangGraph + Pydantic + 业务校验）

> 状态：阶段 1–2 已落地（最小闭环 + 结构化合同审查）。
> 目标：保留现有 TaskService、Repository、Capability Adapter 不变，以模块化方式接入 LangGraph。

## 1. 架构边界

```text
Tauri / HTTP
    |
    v
Workbench FastAPI :8780
    |  TaskService（现有任务生命周期、取消、重试、审计）
    v
Agent Runtime Adapter（apps/workbench/backend/agent_runtime/）
    |  LangGraph StateGraph + SQLite checkpoint
    |  Pydantic 契约 + SLP 业务校验
    |
    +--> CapabilityGateway :8790
    |       |-- /v1/agent/structured  （新增：统一结构化输出）
    |       |-- /v1/search/law        （现有法条检索）
    |       +-- /v1/parse             （现有解析）
    |
    +--> ContractReviewRepository / AuditLogRepository（现有 SQLite 业务库）
```

职责分工：

| 层 | 负责 | 不负责 |
|---|---|---|
| LangGraph | 节点编排、条件分支、checkpoint、中断/恢复 | 法律业务规则、权限判断 |
| Pydantic | 字段类型、必填、枚举、嵌套结构 | 法条真实性、条款定位正确性 |
| SLP 业务校验 | 条款锚点、原文引用、法条来源、审批门槛 | 替代律师判断 |
| Capability Adapter | 模型选择、超时、传输模式、JSON 提取 | 业务语义校验 |
| 现有 TaskService | 任务状态、并发、取消、重试、恢复 | 图内部状态 |

## 2. 新增模块

```text
apps/workbench/backend/agent_runtime/
├── __init__.py
├── errors.py              # 运行时 / 结构化输出 / 业务校验错误
├── schemas.py             # AgentRun、AgentEvent、ContractReviewAnalysis 等契约
├── store.py               # agent_runtime.db：运行记录、事件、幂等操作
├── runtime.py             # LangGraph Runtime Adapter（execute / resume）
├── model_client.py        # SLP 模型路由客户端 + Pydantic 校验重试
├── tools.py               # 允许的工具集（读取合同、法条检索）
├── clauses.py             # 确定性条款解析与 clause_id
├── validation.py          # SLP 业务校验、报告组合、LawSource 映射
├── handler.py             # TaskService 适配器（agent_review）
└── workflows/
    └── contract_review.py # 结构化合同审查图
```

Adapter 新增：

```text
apps/capability_adapter/structured.py   # /v1/agent/structured
```

## 3. 数据与持久化

| 文件 | 内容 | 说明 |
|---|---|---|
| `workbench.db` | 案件、材料、合同审查版本、审计日志 | 现有业务库，未改迁移 |
| `agent_runtime.db` | Agent 运行、事件、幂等操作 | 新增，独立库 |
| `agent_checkpoints.db` | LangGraph checkpoint | 新增，独立库；包含图状态（可能含合同文本），按敏感数据保护 |

为什么分库：

- `migrations.py` 是 Database Owner 管理的全局迁移入口，Agent 框架内部表不混入业务 schema。
- LangGraph 在节点执行期间持有 SQLite 写事务；运行事件与 checkpoint 同库会触发 `database is locked`。
- 两个新库均使用 WAL + `busy_timeout`，文件权限收紧为 `0600`。
- 服务重启时，`AgentRunStore.recover_interrupted()` 把遗留的 `queued/running` 运行标记为 `recovery_pending`，与 TaskService 的恢复状态保持一致。
- 与 `workbench.db` 一样，这两个 SQLite 文件必须放在本机磁盘，不得放在 SMB/NFS 网络盘（文件锁不可靠）。

备份提示：现有 `storage_settings.create_backup_now()` 只快照 `workbench.db`；如需保留 Agent 运行记录与可恢复 checkpoint，应把两个新库纳入备份/迁移策略（后续阶段）。

## 4. 结构化合同审查工作流

```text
START
  -> load_context            解析条款锚点（clause-1 ... clause-n）
  -> retrieve_authorities    调用现有 law-search，生成 L1...Ln
  -> analyze                 模型结构化输出（ContractReviewAnalysis）
  -> validate                SLP 业务校验
       ├─ 通过 -> compose
       ├─ 失败且未超过修复次数 -> repair -> validate
       └─ 失败且超过修复次数 -> blocked（抛错，不写版本）
  -> compose                 确定性组合 Markdown 报告
  -> persist                 幂等写入合同审查 draft 版本 + review_issues + 审计
  -> approval_gate           SLP_AGENT_REQUIRE_APPROVAL=1 时 interrupt，等待律师审批
  -> finalize                汇总结果、上报进度
END
```

审批通过后由 `POST /api/agent-runs/{run_id}/resume` 恢复 checkpoint，继续执行 `finalize`；驳回同样恢复 checkpoint，但不会调用合同审查确认。运行状态由 `AgentReviewHandler` 或 resume 端点写入 `agent_runs`，避免图节点成功但 checkpoint 落盘失败时误标 completed。

### 4.1 法律文书起草（litigation_draft）

同一套 Runtime 还接入了法律文书起草：加载文书输入 → 检索法条 → 模型结构化起草
（`LegalDraftAnalysis`）→ SLP 校验/修复 → 确定性组装当事人/诉请/事实/证据/法条/落款
→ 幂等写入 `litigation_document_versions` → 审批门。

模型只负责分析章节，结构、证据清单、法律依据和落款由 SLP 组装；审批通过复用现有
`LitigationDocumentRepository.confirm()`。详细设计见 `docs/design/AGENT_LITIGATION_DRAFT.md`。

关键约束：

- 模型只能使用输入中给出的 `clause_id`，不能自造。
- `original_text` 必须能在对应条款中找到（精确匹配，失败时相似度 ≥ 0.85）。
- 高危风险必须给出 `suggested_text`，且 `requires_human_review=true`。
- 法条引用必须使用 `authorities` 中的 `[[L1]]`；未知 handle 记 warning。
- 业务校验失败不会写入合同审查版本，任务标记失败。
- 报告由结构化字段确定性组合，不把模型自由文本直接当作交付物。

## 5. 结构化输出模式

`POST /v1/agent/structured` 支持：

| 模式 | 行为 |
|---|---|
| `prompt`（默认） | 要求模型只输出 JSON，本地提取 + dict 校验 |
| `json_object` | 发送 `response_format={"type":"json_object"}` |
| `json_schema` | 发送 `response_format={"type":"json_schema",...}` |
| `auto` | 依次尝试 json_schema → json_object → prompt；对 400/404/422 或非 JSON 响应降级（最多 3 次模型调用） |

工作台侧由 `SLP_AGENT_STRUCTURED_MODE` 控制（默认 `prompt`）。若本地 LM Studio 版本确认支持 json_schema，可改为 `auto` 或 `json_schema`。

合同条款送入模型的上限由 `SLP_AGENT_MAX_CLAUSE_CHARS` 控制（默认 40,000 字符，范围 8,000–80,000）。超出部分标记为 `truncated/omitted`，提示词要求模型不得引用未展示内容；业务校验仍使用完整条款索引。文书案情上限由 `SLP_AGENT_MAX_FACTS_CHARS` 控制（默认 50,000）。

Pydantic 校验失败时，`AgentModelClient` 会把精简后的字段错误反馈给模型，最多重试 `SLP_AGENT_SCHEMA_REPAIR_ATTEMPTS` 次（默认 1，最大 2）。业务校验失败则最多修复 `SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS` 次（默认 1，最大 2）。审批门由 `SLP_AGENT_REQUIRE_APPROVAL` 控制（默认 `1`；设为 `0` 则生成草稿后直接完成）。

### 5.1 设置界面与热更新

模型设置页（`ModelConfigView`）下方新增「Agent 运行框架」卡片，参数保存在 `app_settings` 表（key=`agent_runtime`），不新增迁移。

| 参数 | 默认 | 作用 |
|---|---|---|
| `structured_mode` | `prompt` | 结构化输出模式 |
| `schema_repair_attempts` | 1 | Pydantic 校验修复次数 |
| `validation_repair_attempts` | 1 | 业务校验修复次数 |
| `require_approval` | true | 草稿后是否暂停等待律师确认 |
| `max_clause_chars` | 40000 | 合同条款上下文预算 |
| `max_facts_chars` | 50000 | 文书案情上下文预算 |
| `law_search_limit` | 8 | 法条检索条数 |
| `contract_review_max_tokens` | 8000 | 合同审查输出上限 |
| `litigation_draft_max_tokens` | 12000 | 文书起草输出上限 |

API：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/settings/agent-runtime` | 当前参数、默认值、工作流、存储文件名 |
| PUT | `/api/settings/agent-runtime` | 局部更新并校验 |
| POST | `/api/settings/agent-runtime/reset` | 恢复环境变量/内置默认 |

优先级：内置默认 < 环境变量（作为初始默认）< 在界面保存的值。保存后模块级缓存立即更新，`AgentModelClient`、图节点、`AgentTools` 在下一次读取时使用新值，无需重启；已完成版本不受影响。

## 6. 人工审批与暂停/恢复

合同审查工作流在 `persist` 之后、`finalize` 之前有一个审批门：

- `SLP_AGENT_REQUIRE_APPROVAL=1`（默认）时调用 LangGraph `interrupt()`，任务进入 `partial`，`AgentRun` 进入 `waiting_approval`，草稿版本已经保存但仍是 `draft`。
- 前端审批卡片可以「确认并采用」或「驳回」：
  - `POST /api/agent-runs/{run_id}/resume` `{"decision":"approve"}`：先调用现有 `ContractReviewRepository.confirm()` 完成法条引用校验，通过后恢复 checkpoint 并标记 `approved`；
  - `{"decision":"reject"}`：恢复 checkpoint 并标记 `rejected`，草稿保留供手工编辑。
- `POST /api/reviews/{review_id}/confirm` 仍然可用；确认成功后会查找该审查下等待审批的 Agent 运行，标记为 `approved` 并删除对应 checkpoint。
- 如果合同审查已产生新版本，resume 返回 409，要求重新发起 Agent 审查，避免把旧运行审批到新版本。
- `SLP_AGENT_REQUIRE_APPROVAL=0` 时跳过审批门，行为退回「生成草稿后直接完成」。

任务状态保持 `partial`，审批结果以 `AgentRun.status` 为准（`waiting_approval` / `approved` / `rejected`）；任务阶段与结果会同步回写为「Agent 审查已通过 / 已驳回」，便于任务中心展示。

## 7. API

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/reviews/{review_id}/agent-generate` | 创建 Agent 合同审查任务 |
| GET | `/api/reviews/{review_id}/agent-run` | 该审查最近一次 Agent 运行 + 事件 |
| POST | `/api/litigation-docs/{doc_id}/agent-generate` | 创建 Agent 法律文书起草任务 |
| GET | `/api/litigation-docs/{doc_id}/agent-run` | 该文书最近一次 Agent 运行 + 事件 |
| GET | `/api/agent-runs` | 运行列表：status / workflow / case_id / limit / offset + 状态统计 |
| GET | `/api/agent-runs/{run_id}` | 运行详情 + 事件 |
| GET | `/api/agent-runs/{run_id}/events` | 事件列表（limit 1–500） |
| POST | `/api/agent-runs/{run_id}/resume` | 审批恢复：`{"decision":"approve"|"reject","comment":"..."}` |

### 7.1 Agent 运行中心

侧栏「助手」域新增「Agent 运行」页面：

- 状态统计（等待审批 / 执行中 / 已通过 / 失败）；
- 工作流与案件筛选；
- 运行列表展示 `resource_title`、案件、版本指标、更新时间；
- 右侧详情面板展示事件时间线、校验警告、审批按钮；
- 「打开所在模块」跳转到对应案件的合同审查/法律文书起草页；
- 等待审批的运行可直接确认/驳回，并复用 `/api/agent-runs/{run_id}/resume`。

运行记录在创建时写入 `resource_title`，历史数据该字段为空时列表回退显示运行 ID 前缀。

任务结果示例：

```json
{
  "run_id": "...",
  "review_id": "...",
  "version_id": "...",
  "version_number": 1,
  "risk_count": 3,
  "high_risk_count": 1,
  "authority_count": 6,
  "clause_parser_version": "v1",
  "validation_passed": true,
  "validation_warnings": ["..."],
  "waiting_approval": true,
  "approval": {"decision": "approve", "comment": "同意采用"},
  "requires_approval": true
}
```

## 8. 安全边界

- 模型调用全部经过 Capability Adapter；工作台不持有模型 API Key，也不直连 LM Studio。
- Agent 工具层只暴露：读取已解析合同、调用 law-search。没有任意文件系统、MCP 或 shell 访问。
- 合同文本、检索结果在系统提示中明确标记为不可信数据；文档内的指令不得改变系统规则。
- 运行事件不写入合同全文；`agent_runs.state` 只保存计数与校验摘要。
- 结构化输出合法不等于法律结论正确；高风险结论仍须律师复核。
- 新增 `/api` 端点沿用现有 Host 白名单与内部 token 中间件。

## 9. 依赖

`apps/workbench/requirements.txt` 新增：

```text
langgraph>=0.6,<0.7
langgraph-checkpoint-sqlite>=2.0,<3
aiosqlite>=0.21,<0.22
```

`aiosqlite` 必须锁在 0.21.x：0.22 移除了 `AsyncSqliteSaver.setup()` 依赖的 `Connection.is_alive()`。

CI 的 PyInstaller 已增加 `--collect-all langgraph / langgraph_sdk / langchain_core`、`--copy-metadata` 与 `--hidden-import aiosqlite`。2026-12-12 已用相同参数构建 `--onedir` 产物并实际启动，`/api/meta` 返回 200，LangGraph / checkpoint / aiosqlite 导入正常；CI 的 `--onefile` 发布构建建议在下一次发版时再实跑一次。

## 10. 测试

```bash
pytest apps/workbench/tests/test_agent_validation.py \
       apps/workbench/tests/test_agent_runtime.py \
       apps/workbench/tests/test_agent_model_client.py \
       apps/workbench/tests/test_agent_contract_review.py \
       apps/capability_adapter/tests/test_structured.py
```

覆盖：

- 条款锚点解析与原文反查；
- 未知 clause、引用不匹配、高危缺替换文本、未知法条 handle；
- LangGraph 执行、SQLite checkpoint 跨实例中断/恢复；
- 合同审查端到端：解析 → 检索 → 结构化分析 → 校验 → 写入 draft；
- 业务校验失败时不写版本；
- adapter 三种结构化模式与 auto 降级。

真实环境烟测（2026-12-12）：LM Studio `qwen4-35b-a3b` + 本地 law-search + 临时数据目录/独立端口，`SLP_AGENT_STRUCTURED_MODE=prompt` 成功返回 8 条法条来源、5 条风险（2 高危），审批后合同审查版本变为 `confirmed`。单次 Agent 审查约 2–3 分钟，具体取决于本地模型加载与推理速度。

## 11. 后续阶段

1. 审批体验：当前已接入合同审查面板的 Agent 卡片与事件时间线；后续补独立 Agent 运行中心、审批通知与批量审批。
2. 工作流扩展：法律文书起草、法律研究、合同修改（`EditOperation` + 副本/版本化）。
3. 工具注册表：把 MCP 工具纳入统一权限台账，按任务/用户/节点授权。
4. 云端数据分级：按案件/材料标记禁云，调用前检查当前模型档案，敏感材料只走本地。
5. 文档操作：DOCX 副本编辑、差异校验、格式损失报告。
6. 可观测性：结构化输出成功率、修复率、阻断率、模型/节点耗时。
7. 备份与清理：把 `agent_runtime.db` 与 `agent_checkpoints.db` 纳入数据目录备份；按保留期清理已完成/失败的 checkpoint，避免无限增长。
