# Phase Agent Run Center 完成报告

日期：2026-12-12
范围：独立 Agent 运行中心 + 现有侧栏/UI 集成

## 已完成

1. **后端运行列表**
   - `GET /api/agent-runs?status=&workflow=&case_id=&limit=&offset=`
   - 返回 `items`、`total`、按状态统计 `counts`
   - `AgentRunStore.list_runs / count_runs / count_by_status`
   - `AgentRun` 新增 `resource_title`（创建运行时快照合同审查/法律文书标题）
   - 旧 `agent_runtime.db` 自动 ALTER 增加 `resource_title`
2. **前端运行中心**
   - 新增 `AgentRunsView.tsx/.css`
   - 侧栏「助手」域新增「Agent 运行」
   - 状态统计卡：全部 / 等待审批 / 执行中 / 已通过 / 失败
   - 工作流筛选：合同审查 / 法律文书起草
   - 案件筛选
   - 列表展示资源标题、案件、版本指标、更新时间
   - 详情面板：事件时间线、校验警告、审批/驳回、打开所在模块
   - 运行中自动每 2 秒刷新；等待审批/完成不轮询
   - 分页加载（每页 50 条，支持「加载更多」）
   - 「打开所在模块」直接定位到对应合同审查/法律文书
3. **与现有 APP 界面/接口连接**
   - `App.tsx` View 增加 `agent-runs`，接入 `SidebarV2` 二级菜单
   - `ContextPaneView` 同步类型，运行中心不显示案件上下文栏
   - 「打开所在模块」按 `workflow` 跳转 `contract` / `litigation`，并自动选中对应审查/文书
   - 审批复用现有 `resumeAgentRun` 与合同审查/法律文书确认校验
4. **设置审计与提醒接入**
   - 模型配置、Agent 参数更新/恢复默认写入 `audit_logs`
   - 审计页新增动作中文名（Agent 写入、模型配置、Agent 参数）
   - 期限中心新增「同步提醒」，调用 `/api/reminders/check-and-notify` 同步 inbox，通知角标即时刷新
   - Tauri 桌面端接入 `tauri-plugin-notification`：同步产生新提醒时发送系统通知；浏览器预览静默降级
   - 已补 capability `notification:default`，`cargo check` 通过
   - Agent 进入 `waiting_approval` 时写入通知中心（`kind=agent`、`ref_type=agent_run`），审批后自动标记已读/完成
   - 运行中心支持勾选等待审批运行、全选、批量通过/驳回，并同步刷新通知角标
5. **助手页 Agent Workspace 后端化**
   - 新增 `agent_workspace.py`，复用 `app_settings` 存 `agent_workspace_configs` / `agent_workspace_tasks`，不改迁移
   - 端点：`GET /api/agent-workspace`、`PUT/DELETE configs|tasks`
   - 配置字段：mode/model/permission/systemPrompt/mcpServers/skills/knowledge
   - 任务字段：agentId/title/status/messages/params/caseName/createdAt/updatedAt
   - 前端保留 localStorage 作为离线缓存；首次进入自动从后端 hydration，并把仅本地的旧配置/任务迁移到后端
   - 配置保存与任务消息更新后台同步，后端不可用时继续本地模式
6. **测试**
   - 运行仓储过滤/统计/`resource_title`
   - 合同 Agent 端到端断言列表接口返回标题与等待审批计数
   - 运行中心/设置卡片浏览器用例
   - 提醒同步后端用例
   - Agent Workspace 配置/任务 CRUD 与浏览器 hydration 用例
   - 期限中心「同步提醒」浏览器用例
   - Agent 审批通知写入/完成用例
   - 运行中心批量通过浏览器用例
   - Playwright 新增隔离测试 sidecar（8792），`26-material-parse.spec.ts` 真实上传 TXT、等待 parse 任务、校验解析版本与段落
   - 前端 lint/build；全量 Playwright 149 passed

## 验证结果

```text
apps/workbench/tests（不含浏览器 e2e）：332 passed
本次新增/调整测试：运行列表仓储 + 合同端到端列表断言 + 提醒同步 + Agent Workspace CRUD 5 + Agent 审批通知
Playwright 全量 E2E：149 passed（含真实 sidecar 材料解析、Agent Workspace hydration、同步提醒、批量审批）
ruff check / format（本次改动文件）：通过
前端 npm run lint：通过
前端 npm run build：通过
OpenAPI + TypeScript 类型：已重新生成
```

## 已知边界

- 历史运行（本次改动前创建）没有 `resource_title`，列表显示运行 ID 前缀；
- E2E sidecar 只覆盖解析链路，合同/文书生成仍用 fake gateway（避免依赖本地模型）；
- 运行中心导出未做；
- Agent Workspace 任务仍以 localStorage 为离线缓存，后端是最新同步源；跨设备并发编辑暂无冲突合并 UI。
- Tauri 系统通知需安装后首次触发时由 macOS 授权；浏览器预览不会弹系统通知。
- 批量审批逐条调用 resume，任一条校验失败不影响其他条，但暂不提供差异化的批注。

## 下一步

1. 运行中心导出（CSV/JSON）；
2. 按案件/用户覆盖 Agent 参数；
3. 批量审批支持逐条批注与失败原因聚合；
4. 运行中心审批卡片 Playwright 深度用例（含真实数据）。
