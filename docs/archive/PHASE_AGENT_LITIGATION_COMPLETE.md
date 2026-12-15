# Phase Agent Litigation 完成报告

日期：2026-12-12
范围：法律文书起草 Agent 工作流一版可运行闭环

## 已完成

1. **新工作流 `litigation_draft`**
   - `agent_runtime/workflows/litigation_draft.py`
   - 加载文书输入 → 检索法条 → 结构化起草 → 业务校验/修复 → 确定性组装 → 幂等写入 draft → 审批门
2. **数据契约**
   - `LegalDraftAnalysis`、`DraftSection`、`DraftEvidence`
   - 模型只负责分析章节；当事人、诉请、事实、证据清单、法律依据、落款由 SLP 组装
3. **业务校验**
   - `agent_runtime/litigation_draft.py`
   - 起诉状必须有诉请；引用 `[[Lx]]` 必须存在；无法条来源/无证据清单给 warning；待确认事项进入运行结果
4. **审批闭环**
   - `AgentLitigationHandler` 接入 TaskService（任务类型 `agent_litigation`）
   - 运行记录新增 `document_id`；旧 `agent_runtime.db` 自动 ALTER
   - `POST /api/agent-runs/{run_id}/resume` 按 `workflow` 分发：
     - `litigation_draft` approve 调用 `LitigationDocumentRepository.confirm()`
   - 文书页 `POST /api/litigation-docs/{doc_id}/confirm` 会把等待中的运行标记 `approved` 并清理 checkpoint
   - 重复启动 waiting run 返回 409
5. **API**
   - `POST /api/litigation-docs/{doc_id}/agent-generate`
   - `GET /api/litigation-docs/{doc_id}/agent-run`
   - 复用 `GET /api/agent-runs/{run_id}`、`GET /api/agent-runs/{run_id}/events`、`POST /api/agent-runs/{run_id}/resume`
6. **前端**
   - `AgentReviewCard` 泛化为 `AgentRunCard`（`resourceType: review | litigation`）
   - `LitigationDraftingPanel` 接入 Agent 卡片：启动、进度、事件、确认/驳回、重新起草
   - 草稿生成后自动刷新文书正文（`draftBody` 跟随 `current_version.id`）
   - 修复原自由文本生成后面板正文不刷新的问题
7. **保留原链路**
   - `POST /api/litigation-docs/{doc_id}/generate` 自由文本生成器保留
   - 两种方式共用同一个版本链、确认与 DOCX/Markdown 导出

## 关键文件

```text
apps/workbench/backend/agent_runtime/
├── litigation_draft.py          # 法律文书校验 + 确定性组装
├── litigation_handler.py        # agent_litigation 任务执行器
├── workflows/litigation_draft.py
├── schemas.py                   # LegalDraftAnalysis / DraftSection / DraftEvidence
├── store.py                     # document_id、find_by_document、mark_approved_by_document
└── handler.py                   # 共用 TaskNodeContext / RunNodeContext

apps/workbench/frontend/src/
├── AgentRunCard.tsx / .css      # 泛化的 Agent 运行/审批卡片
├── LitigationDraftingPanel.tsx  # 接入卡片 + 正文刷新修复
├── ContractReviewPanel.tsx      # 改用 AgentRunCard
├── api.ts                       # litigation agent 端点
└── types.ts                     # AgentRun.document_id

docs/design/AGENT_LITIGATION_DRAFT.md
```

## 验证结果

```text
apps/workbench/tests（不含浏览器 e2e）：320 passed
本次新增法律文书测试：9 passed
ruff check / format（本次改动文件）：通过
前端 npm run lint：通过
前端 npm run build：通过
OpenAPI + TypeScript 类型：已重新生成
真实 LM Studio 烟测：qwen4-35b-a3b，
  8 条法条来源、3 个章节、2101 字正文、业务校验通过、审批后 confirmed
  单次约 2–3 分钟
```

单元/端到端覆盖：

- 起诉状缺诉请阻断；
- 未知法条 handle 阻断；
- 无证据/无法条来源 warning；
- 文书结构组装与落款（起诉状 vs 法律意见书）；
- 生成 → waiting_approval → approve → confirmed；
- reject → draft 保留；
- 文书页 confirm → Agent 运行 approved；
- 重复启动 409；
- 旧库 `document_id` 迁移。

## 已知边界

- 证据清单目前由模型基于输入整理，缺失时提示律师补充；尚未自动关联案件材料。
- 事实一致性（金额、日期、当事人名称）仍以律师复核为主，未做确定性比对。
- 文书模板/法院格式与 DOCX 样式沿用现有导出链路，未新增模板引擎。
- 浏览器端 Agent 卡片尚未加 Playwright 用例（本次 lint/build + 后端端到端）。
- 既有 3 个 judgment-search 测试失败与本次改动无关。

## 下一步

1. 证据清单与案件材料自动关联；
2. 事实一致性校验（金额/日期/当事人）；
3. 起诉状 → 证据目录 → 代理词多文书协同；
4. 独立 Agent 运行中心、审批通知；
5. 文书模板与 DOCX 样式渲染。
