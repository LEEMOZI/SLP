# R4 修订引擎适配层（关键路径 1）

> 2026-12-04 第一刀。引擎：docx-editor 0.9.0（MIT，PoC-C 选定）。
> 代码：`apps/workbench/backend/redline.py`；API：`POST /api/reviews/{review_id}/redline`；
> 前端入口：合同审查面板「生成修订版 DOCX」。

## 1. 目标与边界

把结构化修改建议确定性地转成 **DOCX 原生修订（w:ins / w:del）+ 批注**：

- 模型只负责"建议什么"；本层负责"如何安全修改文档"。
- 所有修改以 Word 修订痕迹呈现，**绝不直改原文**；原件文件永不改写。
- 每条建议必须能**唯一**定位；定位失败（unmatched / ambiguous）→ 跳过并写明原因，
  不猜、不强改。
- 受保护文档（readOnly enforcement）整体拒绝。
- 无任何可应用修订时**不产出文件**，避免交付空壳。

## 2. 建议契约

```json
{
  "find":    "待定位的原文（须在文档中唯一出现）",
  "replace": "修改后文本；空字符串表示删除",
  "reason":  "修改理由",
  "risk":    "高危 | 中等 | 提示（自由文本）",
  "source":  "依据来源（法条/审查意见等）"
}
```

`reason` / `risk` / `source` 会拼成**单行批注**锚在修订上
（docx-editor 限制：批注不能含换行，用「；」分隔）。

## 3. 与合同审查的映射

`POST /api/reviews/{id}/redline` 缺省从审查版本 `risks` 映射：

| 审查字段 | 修订字段 |
|---|---|
| `excerpt`（条款引用） | `find` |
| `revision`（修改后条款，可直接替换的完整文本） | `replace` |
| `risk_issue` | `reason` |
| `level` | `risk` |
| `legal_basis` | `source` |

规则：只有**同时具备 `excerpt` 与 `revision`** 的风险才参与；`suggestion` 只是修改方向说明，
不再被当作替换文本。适配器提示词已把 `revision` 约束为可直接替换的条文正文（无需改写写「无」，
解析时归一为空）。旧版本审查记录没有 `revision` 时不会生成修订；可用请求体 `suggestions`
显式传入替换稿（优先级高于映射）。

## 4. API 行为

`POST /api/reviews/{review_id}/redline`（可选 body `{"suggestions": [...]}`）

- 201 → `{ delivery, report }`：
  - `delivery.kind = "redline"`，`status = "draft"`，format 固定 `docx`，进入交付列表可下载；
  - `report`：`input_sha256` / `output_sha256` / `applied` / `skipped` / `outcomes[]`
    （每条建议 applied 或 skipped + 原因）。
- 422 `contract_review_validation_failed`：非 DOCX 材料 / 无审查版本 / 无可生成建议 / 受保护文档。
- 422 `no_redline_applied`：所有建议都无法唯一定位（附 report）。
- 修复来源：仅 DOCX 格式合同；其他格式请先转换（不得静默降级为直改文本）。

## 5. 验证

- 引擎级 `tests/test_redline.py`（7 项）：替换生成 ins/del + 批注、删除保留 delText、
  unmatched/ambiguous 跳过且无产物、受保护拒绝、混合批次、输入输出路径保护、原件 sha 不变。
- API 级 `tests/test_redline_api.py`（4 项）：风险映射生成交付并下载校验、
  显式建议覆盖、非 DOCX 拒绝、全不可定位 422。
- workbench 全量 **118/118 通过**；前端 `tsc + vite build` 通过。

## 6. 部署注意

- `apps/workbench/requirements.txt` 已加 `docx-editor==0.9.0`；
- CI PyInstaller 对 workbench 增加 `--collect-data docx_editor`
  （包内含 `ooxml/templates/*.xml`，不收集会在打包版缺失导致批注生成失败）；
- 交付类型 `DeliveryVersion.kind` 增加 `redline`（并顺带补齐此前遗漏的
  `litigation_document`，否则诉讼文书导出响应会校验失败）。

## 7. 待办（R4 后续）

- Word / LibreOffice 双端打开修订版验证（接受/拒绝、格式保留）；
- 逐条接受/编辑/驳回 UI 与版本轨迹（R4 辅助界面）；
- 复杂表格/批注互操作列入已知限制并在真实脱敏合同上回归。

## 8. 变更记录

- 2026-12-04：首版适配层与 API/前端入口；
- 2026-12-04（同日）：风险 schema 增加 `revision`（修改后条款），提示词与两端解析同步；
  修订改为只使用 `revision`，不再把 `suggestion` 当替换文本；旧审查记录无 `revision` 时不生成修订。
