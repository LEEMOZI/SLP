# 法律文书起草 Agent 工作流

> 状态：2026-12-12 完成一版可运行闭环（后端 + 合同审查同款审批卡片）。
> 定位：现有 `LitigationDraftingPanel` 自由文本生成的并行增强，不替换原链路。

## 1. 为什么单独做结构化工作流

原 `litigation_generator.py` 直接让模型输出整篇文书，程序只能做引用 handle 校验，无法稳定判断：

- 当事人、诉请、证据清单、落款是否齐全；
- 文书中引用的法条是否来自本次检索；
- 章节结构是否完整；
- 模型是否把“分析章节”和“当事人信息/诉请/证据”混在一起。

新工作流让模型只负责章节内容，**SLP 负责结构、引用、落款和落库**，从而支持确定性的业务校验与人工审批。

## 2. 流程

```text
START
  -> load_context            加载文书输入（doc_type/title/parties/claims/facts/focus）
  -> retrieve_authorities    调用现有 law-search，生成 L1...Ln
  -> analyze                 模型结构化输出 LegalDraftAnalysis
  -> validate                SLP 业务校验
       ├─ 通过 -> compose
       ├─ 失败且未超过修复次数 -> repair -> validate
       └─ 失败且超过修复次数 -> blocked（抛错，不写版本）
  -> compose                 确定性组装文书正文
  -> persist                 幂等写入 litigation_document_versions（draft）
  -> approval_gate           interrupt，等待律师确认/驳回
  -> finalize                汇总结果
END
```

审批通过：`POST /api/agent-runs/{run_id}/resume` `approve` 先调用现有 `LitigationDocumentRepository.confirm()`，通过后恢复 checkpoint；
审批驳回：恢复 checkpoint，草稿保留为 draft，可继续手工编辑。

## 3. 数据契约

`LegalDraftAnalysis`（`agent_runtime/schemas.py`）：

| 字段 | 作用 | 校验 |
|---|---|---|
| `title` | 文书标题 | 必填 |
| `parties` | 当事人信息 | 必填，SLP 原样放入“当事人信息” |
| `claims` | 诉请/答辩请求 | 起诉状必填；其他类型可空 |
| `facts_summary` | 事实与理由摘要 | 必填，基于输入事实 |
| `sections` | 正文分析章节 | 至少 1 个；不得重复当事人/诉请/事实/证据/落款 |
| `evidence` | 证据清单 | 起诉状/答辩状为空时 warning |
| `authorities` | 正文使用的 Lx handle | 未知 handle 报错 |
| `unresolved_questions` | 待确认事项 | 进入运行结果与校验提示 |

## 4. 业务校验

- 文书类型必须在 `DOC_TYPE_LABELS`；
- 起诉状必须包含 `claims`；
- `sections` 中的 `[[Lx]]` 必须存在于本次检索来源；
- 正文没有 inline 引用时 warning（末尾“法律依据”仍会列出来源）；
- 没有法条来源时 warning，文书仍可存为 draft，但确认会被 `no_citation` 拦截；
- 起诉状/答辩状没有证据清单时 warning，组装正文写“（未提供证据材料，需律师补充）”；
- 模型提出的 `unresolved_questions` 以 warning 形式展示，不自动当成事实。

## 5. 确定性组装

`compose_legal_draft()` 固定输出：

```text
标题
当事人信息
诉讼请求 / 答辩请求 / 代理请求 / 请求事项
事实与理由
模型返回的 sections（争议焦点分析、法律分析、代理意见等）
证据清单
法律依据（《法名》第X条 [[L1]]）
落款（起诉状/答辩状/代理词/法律意见书分别处理）
```

模型不能决定这些部分是否存在，也不能编造证据清单或落款。

## 6. API

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/litigation-docs/{doc_id}/agent-generate` | 创建 `agent_litigation` 任务 |
| GET | `/api/litigation-docs/{doc_id}/agent-run` | 该文书最近一次 Agent 运行 + 事件 |
| POST | `/api/agent-runs/{run_id}/resume` | 复用统一审批端点（dispatch `litigation_draft`） |
| POST | `/api/litigation-docs/{doc_id}/confirm` | 确认成功后会标记等待中的 Agent 运行为 `approved` 并清理 checkpoint |

任务类型：`agent_litigation`；工作流：`litigation_draft`；运行记录 `agent_runs.document_id`。

## 7. 前端

- `AgentRunCard.tsx` 已泛化为 `resourceType: 'review' | 'litigation'`；
- `LitigationDraftingPanel` 在“尚无版本”和“已有版本”两个状态都展示 Agent 卡片；
- 草稿生成后自动刷新文书正文（`draftBody` 同时跟随 `current_version.id`）；
- 审批按钮复用统一 `/api/agent-runs/{run_id}/resume`；
- 文书页「确认版本」成功后，卡片通过 `resourceConfirmed` 自动同步为“已通过”。

## 8. 与自由文本生成器的关系

- 原 `POST /api/litigation-docs/{doc_id}/generate` 保留，适合快速草稿或非结构化长文；
- 新 Agent 工作流适合需要结构校验、引用可追溯、人工审批和运行审计的场景；
- 两者都写入同一个 `litigation_document_versions` 版本链，律师可以继续手工编辑、确认、导出 DOCX/Markdown。

## 9. 验证

- 单元测试：`apps/workbench/tests/test_agent_litigation_validation.py`
- 端到端：`apps/workbench/tests/test_agent_litigation_workflow.py`
  - 生成 → waiting_approval → approve → confirmed
  - reject → draft 保留
  - 文书页 confirm → Agent 运行 approved
  - 重复启动 409
- 真实 LM Studio 烟测（2026-12-12）：
  - `qwen4-35b-a3b` + 本地 law-search + 临时目录/端口
  - 8 条法条来源、3 个章节、2101 字正文、校验通过
  - 审批后版本 `confirmed`
  - 单次约 2–3 分钟

## 10. 后续

- 证据清单与案件材料自动关联（当前只由模型根据输入整理，缺失时提示律师补充）；
- 文书模板（法院/仲裁委格式）与 DOCX 样式渲染；
- 事实一致性校验（金额、日期、当事人名称与案件材料比对）；
- 多文书协同（起诉状 → 证据目录 → 代理词）；
- 独立 Agent 运行中心与审批通知。
