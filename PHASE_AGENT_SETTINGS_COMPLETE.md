# Phase Agent Settings 完成报告

日期：2026-12-12
范围：Agent 运行框架参数设置模块 + 模型设置页集成

## 当前接入状态

Agent Runtime 已经接入 SLP APP 的两个业务模块：

| 模块 | 入口 | 工作流 |
|---|---|---|
| 合同审查 | `ContractReviewPanel` 内的 Agent 卡片 | `contract_review` |
| 法律文书起草 | `LitigationDraftingPanel` 内的 Agent 卡片 | `litigation_draft` |

任务中心可看到 `agent_review` / `agent_litigation` 任务；运行详情通过 `GET /api/agent-runs/{run_id}` 查看。尚无独立「Agent 运行中心」一级菜单；本次新增的是模型设置页下的参数模块。

> 说明：代码已接入工作台前端与后端。正在运行的开发服务或已安装的 APP 需要重启/重新打包后才会加载新代码。

## 已完成

1. **后端设置存储**
   - `agent_runtime/settings.py`
   - 复用 `workbench.db` 的 `app_settings` 表（key=`agent_runtime`），不改 `migrations.py`
   - 优先级：内置默认 < 环境变量（初始默认）< 界面保存值
   - 模块级缓存，保存后无需重启
2. **可调参数**
   - `structured_mode`：prompt / json_object / json_schema / auto
   - `schema_repair_attempts`：0–2
   - `validation_repair_attempts`：0–2
   - `require_approval`：草稿后是否暂停
   - `max_clause_chars`：8,000–80,000
   - `max_facts_chars`：8,000–80,000
   - `law_search_limit`：1–20
   - `contract_review_max_tokens`：1,000–16,000
   - `litigation_draft_max_tokens`：1,000–16,000
3. **API**
   - `GET /api/settings/agent-runtime`
   - `PUT /api/settings/agent-runtime`
   - `POST /api/settings/agent-runtime/reset`
   - 返回当前值、默认值、已注册工作流、运行库/检查点文件名
4. **运行时热更新**
   - `AgentModelClient` 每次生成读取最新 `structured_mode` / schema 修复次数
   - 两个工作流读取最新审批门、业务修复次数、上下文预算、输出 token 上限
   - `AgentTools` 读取最新法条检索条数
5. **前端**
   - 新增 `AgentRuntimeSettingsCard.tsx/.css`
   - 挂在 `ModelConfigView` 的模型配置卡片下方
   - 支持保存、恢复默认、工作流/存储信息展示
   - 保存后提示「新任务将使用新设置」
6. **测试**
   - 设置 API 默认值、持久化、跨 app 实例读取、校验 422、恢复默认
   - 保存 `require_approval=false` 后 Agent 任务直接完成
   - 保存 `structured_mode=json_schema` 后模型调用 payload 使用新 mode

## 验证结果

```text
apps/workbench/tests（不含浏览器 e2e）：324 passed
新增设置相关测试：4（settings API 3 + 热更新 1）
ruff check / format（本次改动文件）：通过
前端 npm run lint：通过
前端 npm run build：通过
OpenAPI + TypeScript 类型：已重新生成
```

## 设置生效边界

- 保存后立即更新后端缓存；后续模型调用、审批门、检索条数使用新值。
- 已生成的合同审查/文书版本不受影响。
- 正在执行的图任务：后续节点会读取新值；已完成的节点不回溯。
- 参数保存在 `app_settings`，随 `workbench.db` 备份；`agent_runtime.db`/`agent_checkpoints.db` 仍按既有策略管理。

## 后续

- 独立 Agent 运行中心（运行列表、事件、审批队列）
- 参数配置的审计日志（谁在何时修改了什么）
- 按案件/用户覆盖参数（当前是全局设置）
- 模型能力探测结果与 `structured_mode` 推荐联动
