# Phase Agent Runtime 完成报告

日期：2026-12-12
范围：LangGraph OSS + Pydantic + SLP 业务校验层 + 现有模型路由/工具体系的最小闭环

## 已完成

1. **Runtime Adapter**
   - `apps/workbench/backend/agent_runtime/runtime.py`
   - `execute` / `resume`；LangGraph `StateGraph` + `AsyncSqliteSaver`
   - 线程 ID 由任务 Attempt 派生；服务重启后运行记录进入 `recovery_pending`
2. **Pydantic 契约**
   - `agent_runtime/schemas.py`：`ClauseRef`、`LegalAuthority`、`RiskFinding`、`ContractReviewAnalysis`、`ValidationReport`、`AgentRun`、`AgentEvent`
   - `AGENT_SCHEMA_VERSION = 2026-12-12.1`
3. **结构化输出**
   - Adapter 新增 `POST /v1/agent/structured`
   - 支持 `prompt` / `json_object` / `json_schema` / `auto`；`auto` 对 400/404/422 或非 JSON 响应降级
   - 工作台侧 `AgentModelClient` 做 Pydantic 校验与有限修复重试
4. **业务校验**
   - 确定性条款解析（`clause-1...n`）
   - 校验 `clause_id` 存在、`original_text` 可定位、高危必须有替换文本且强制人工复核
   - 法条 `[[L1]]` handle 必须来自本次检索；中文条号（含“第一百零一条”）正确归一化
   - 校验失败不写入合同审查版本
5. **首个工作流**
   - 结构化合同审查：加载条款 → 检索法条 → 模型结构化分析 → 校验/修复 → 组合报告 → 幂等写入 draft
   - 只生成 draft，不自动 confirm；现有确认接口就是律师审批门槛
6. **API**
   - `POST /api/reviews/{review_id}/agent-generate`
   - `GET /api/reviews/{review_id}/agent-run`
   - `GET /api/agent-runs/{run_id}`
   - `GET /api/agent-runs/{run_id}/events`
   - `POST /api/agent-runs/{run_id}/resume`（approve / reject）
7. **人工审批闭环**
   - 默认 `SLP_AGENT_REQUIRE_APPROVAL=1`：persist 后 LangGraph `interrupt()`，任务 `partial`、运行 `waiting_approval`
   - 前端 `AgentReviewCard`：启动、进度、事件时间线、确认/驳回、刷新、草稿生成后自动刷新审查正文
   - approve 走现有 `ContractReviewRepository.confirm()` 校验；reject 保留 draft
   - 审查页 `POST /api/reviews/{review_id}/confirm` 也会把等待中的 Agent 运行标记为 `approved` 并清理 checkpoint
   - 审批结果同步回写任务阶段与结果（任务状态仍为 `partial`，阶段显示「Agent 审查已通过 / 已驳回」）
   - 同一审查存在 waiting run 时，重复启动返回 409
8. **持久化**
   - `agent_runtime.db`（运行、事件、幂等操作、`review_id`）
   - `agent_checkpoints.db`（LangGraph checkpoint）
   - 两库与 `workbench.db` 分离，避免 SQLite 写锁；文件权限 `0600`
9. **测试**
   - 新增 29 个测试：条款解析、业务校验、Runtime checkpoint/中断恢复、模型客户端、Gateway、合同审查端到端、业务校验阻断、审批/驳回/审查页确认、关闭审批门、旧库 review_id 迁移
10. **真实模型烟测**
   - 环境：LM Studio `qwen4-35b-a3b` + 本地 law-search + 临时数据目录/独立端口
   - `SLP_AGENT_STRUCTURED_MODE=prompt` 成功；8 条法条来源、5 条风险（2 高危）、审批后版本 `confirmed`
   - 修复 `parse_authorities` 只读 `items`、未兼容 adapter `results` 字段导致法条恒为 0 的问题
11. **PyInstaller 打包烟测**
   - 使用与 CI 相同的 collect-all / copy-metadata 参数构建 `--onedir` 产物
   - 打包产物启动成功，`/api/meta` 返回 200，LangGraph / checkpoint / aiosqlite 导入无报错
   - CI 的 `--onefile` 发布构建仍建议在下次发版时实跑一次
12. **文档/合规**
   - `docs/design/AGENT_RUNTIME.md`
   - `apps/workbench/README.md` Agent Runtime 段
   - `THIRD_PARTY_COMPONENTS.md` 登记 LangGraph / checkpoint / aiosqlite

## 验证结果

```text
apps/workbench/tests（不含 e2e）：311 passed
apps/capability_adapter/tests（排除 3 个既有 judgment 失败）：40 passed
新增 Agent 相关测试：29 passed
workbench 后端覆盖率：81.53%
ruff check / ruff format --check：通过
前端 npm run lint：通过
前端 npm run build：通过
OpenAPI + TypeScript 类型：已重新生成
真实模型烟测：prompt 模式通过，审批后 confirmed
PyInstaller --onedir 产物：启动成功，/api/meta 200
```

已知既有问题（与本次改动无关，HEAD 已存在）：

```text
apps/capability_adapter/judgments.py: _metadata() 使用 sqlite3.Row.get("fl")，
Python sqlite3.Row 无 .get 方法，导致 3 个 judgment-search 测试失败。
```

## 配置

```bash
SLP_AGENT_STRUCTURED_MODE=prompt          # prompt | json_object | json_schema | auto
SLP_AGENT_SCHEMA_REPAIR_ATTEMPTS=1        # 0-2
SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS=1    # 0-2
SLP_AGENT_MAX_CLAUSE_CHARS=40000          # 8000-80000
SLP_AGENT_REQUIRE_APPROVAL=1              # 0 关闭审批门
```

依赖：

```text
langgraph>=0.6,<0.7
langgraph-checkpoint-sqlite>=2.0,<3
aiosqlite>=0.21,<0.22
```

## 未做/下一步

- 独立 Agent 运行中心、审批通知与批量审批（合同审查面板已接入 Agent 卡片）
- 法律文书起草、法律研究、DOCX 修订等工作流
- MCP 工具注册表与云端禁云策略
- CI `--onefile` 发布构建的实机启动验证（本次已验证 `--onedir`）
- `agent_runtime.db` / `agent_checkpoints.db` 纳入备份与 checkpoint 清理策略
- 浏览器端 Playwright 覆盖 Agent 审批卡片（本次仅做 TypeScript build + ESLint）
