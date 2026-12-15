# 阶段 F：解析与数据层实施记录

## 执行日期
2026-12-10

## 任务清单

### F1: DOCX 顺序解析 + 条款树 + 签章页隔离

- [x] F1.1 分析当前 `_parse_docx` 方法的顺序问题
- [x] F1.2 修改解析逻辑，使用 `doc.element.body.iterchildren()` 交替处理段落和表格
- [x] F1.3 实现条款树结构（clause_id, level, title, content）
- [x] F1.4 实现签章页识别（`（以下无正文）`、`甲方（盖章）` 等标记）
- [x] F1.5 新增测试 `test_clauses.py`：表格顺序断言、签章隔离、clause_id 稳定

**实施细节：**
- 修改 `apps/capability_adapter/parser.py` 的 `_parse_docx` 方法
- 使用 `doc.element.body.iterchildren()` 交替处理段落和表格
- 修复 `cell.text` 为 `None` 的问题
- 使用 `Table` 对象的 `rows` 属性遍历表格行

### F2: 迁移 v13-v15

- [x] F2.1 新增 `material_clauses` 表（v13）
- [x] F2.2 新增 `review_issues` 表（v14）
- [x] F2.3 新增 `deadlines` 表（v15）
- [x] F2.4 新增 `audit_logs` 表（v15，仅 INSERT）
- [x] F2.5 新增 `playbook_rules` 表（v15）
- [x] F2.6 修改 `migrations.py` 添加迁移 15-17
- [x] F2.7 新增 `test_migrations.py` 测试迁移幂等性

**新增表结构：**

1. **material_clauses** - 条款树
   - `id`, `parse_version_id`, `sequence`, `clause_id`, `number`, `title`, `level`, `content`, `has_table`, `locator`

2. **review_issues** - 风险记录外置
   - `id`, `review_id`, `version_id`, `risk_index`, `clause_id`, `risk_level`, `issue_category`, `issue_title`, `rationale`, `legal_basis`, `original_text`, `suggested_text`, `resolution_status`, `created_at`

3. **deadlines** - 期限中心
   - `id`, `case_id`, `source_material_id`, `title`, `deadline_type`, `due_date`, `reminder_rules`, `is_completed`, `assignee`, `created_at`

4. **audit_logs** - 审计日志（仅 INSERT）
   - `id`, `case_id`, `actor`, `action_type`, `target_entity`, `target_id`, `diff_snapshot`, `created_at`

5. **playbook_rules** - Playbook 规则库
   - `id`, `name`, `category`, `our_role`, `clause_topic`, `rule_text`, `severity`, `active`, `created_at`

### F3: 风险外置双写

- [x] F3.1 修改 `contract_reviews.py` 同步写 `review_issues`
- [x] F3.2 修改 `review_decisions.py` 同步更新 `resolution_status`
- [x] F3.3 新增 `review_issues.py` 仓储层

**实施细节：**
- 在 `append_generated_version` 方法中，将 risks 写入 `review_issues` 表
- 在 `review_decisions.py` 中添加 `_update_review_issue_status` 辅助函数
- 将 decision 映射到 resolution_status：accept→ACCEPTED, edit→MODIFIED, reject→REJECTED

### 验收

- [x] 运行 pytest：172 passed, 25 skipped
- [x] 运行 npm run build（前端）：✓ built in 365ms
- [x] 运行 npm run lint（前端）：✓ 0 errors

## 总结

阶段 F（解析与数据层）已全部完成，所有验收标准通过：
1. ✅ F1：DOCX 顺序解析已修复，表格和段落按原文顺序交替出现
2. ✅ F2：新增 5 张表（material_clauses, review_issues, deadlines, audit_logs, playbook_rules）及迁移 15-17
3. ✅ F3：风险外置双写完成，contract_reviews 和 review_decisions 同步更新 review_issues
4. ✅ 全量回归：172 passed, 25 skipped
5. ✅ 前端构建和 lint 通过