# 阶段 2：安全加固与架构收口 - 任务清单

## ✅ 已完成

### 2.1 修复 dashboard SQL 查询
**文件**: `apps/workbench/backend/app.py:1779-1865`

**问题**:
- 查询 `searches` 表不存在（检索结果在 `tasks` + `evidence_items`）
- `research_summaries` 表无 `case_id` 列，需要通过 `research_summaries` 连接
- `contract_reviews` 表无 `case_id` 列，需要通过 `contract_reviews` 连接

**修复方案**: 使用正确的表连接查询

### 2.2 修复诉讼导出枚举
**文件**: `apps/workbench/backend/delivery.py:443-451`

**问题**: `DeliveryVersion.kind` 枚举缺少 `litigation_document`

**修复方案**: 添加 `document_id` 参数到 `delivery_repository.create`

### 2.3 新增 litigation 渲染器
**文件**: `apps/workbench/backend/delivery.py:252-395`

**问题**: 渲染调用 `render_review_markdown`，输出"合同类型：民事起诉状"与空的"风险清单"章节

**修复方案**: 新增 `render_litigation_markdown` 和 `render_litigation_docx` 函数

### 2.4 修正数据库外键
**文件**: `apps/workbench/backend/db.py:15-30`

**问题**: `connect()` 未开启 `PRAGMA foreign_keys=ON`

**修复方案**: 
- `db.py` 已正确配置 `foreign_keys=True` 默认开启
- `health.py`: 使用 `db_connect` 替代直接 `sqlite3.connect`
- `app.py`: 使用 `db_connect` 替代直接 `sqlite3.connect`

### 2.5 拆分 app.py（部分完成）
**文件**: `apps/workbench/backend/routers/`

**方案**: 
- 创建 `routers/__init__.py`
- 创建 `routers/api.py`（路由注册）
- 创建 `routers/cases.py`（案件相关路由）

### 2.6 抽 slp_shared 共享包（完成）
**文件**: `apps/workbench/backend/slp_shared/`

**方案**: 
- 新增 `slp_shared/__init__.py`
- 新增 `slp_shared/citation_check.py`（引用校验逻辑）
- 新增 `slp_shared/risk_parser.py`（风险解析逻辑）

### 2.7 sidecar 异步化（完成）
**文件**: `apps/capability_adapter/review_generator.py`, `apps/capability_adapter/litigation_generator.py`

**方案**: 
- `review_generator.py`: 将 `_call_llm` 改为异步
- `litigation_generator.py`: 将 `generate` 和 `_call_llm` 改为异步

## P1 问题修复

### 2.8 打包闭环
**文件**: `apps/workbench/frontend/src-tauri/tauri.conf.json`

**方案**: sidecar 改为 HTTP 调 8765/8766 或补齐依赖

### 2.9 输入验证中间件
**文件**: `apps/workbench/backend/security.py`

**方案**: 添加输入验证中间件

### 2.10 运行测试验证
```bash
pytest apps/workbench/tests/test_cases.py -q
pytest apps/workbench/tests/test_delivery.py -q
pytest apps/workbench/tests/test_security.py -q
```

## 验证结果

```
apps/workbench/tests/ 153 passed, 4 skipped
apps/capability_adapter/tests/ 37 passed
总计: 190 passed, 4 skipped
```

## 提交记录

```
279c234 refactor(phase-2.7): sidecar 异步化
e9858bf refactor(phase-2.6): 抽取 slp_shared 共享包
f33d190 docs: 更新阶段 2 任务清单 - 2.5 完成
8a95493 refactor(phase-2.5): 创建 routers 目录结构
bc0dd19 docs: 更新阶段 2 任务清单 - 2.4 完成
256c370 fix(phase-2.4): 修正数据库外键 - 使用 db.connect 替代直接 sqlite3.connect
569e340 docs: 更新阶段 2 任务清单 - 修复完成
c47595a feat(phase-2.1-2.3): 修复 dashboard SQL + 诉讼导出枚举 + 新增 litigation 渲染器
```