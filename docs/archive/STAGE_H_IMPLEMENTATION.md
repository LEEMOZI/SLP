# 阶段 H：期限中心 + 审计日志 + Playbook 实施记录

## 执行日期
2026-12-10

## 任务清单

### H1: 期限 CRUD + 页面

- [x] H1.1 创建 `backend/deadlines.py` - 期限仓储层
- [x] H1.2 创建 `routers/deadlines.py` - API 路由
- [x] H1.3 创建 `views/DeadlinesView.tsx` - 前端页面
- [x] H1.4 Sidebar 新增「期限中心」入口
- [x] H1.5 CRUD 测试 + 页面走查

### H2: 提醒（应用内 + 系统通知）

- [x] H2.1 `backend/reminders.py` - 启动与每小时检查
- [x] H2.2 `frontend/reminders.ts` - 前端提醒服务
- [x] H2.3 前端徽标 - Sidebar「期限中心」红点
- [x] H2.4 去重逻辑 - 同日同期限只通知一次
- [ ] H2.5 手动改系统时间或插入临期期限验证
- [ ] H2.6 Tauri 插件集成（需要 Rust 环境）

### H3: 审计日志

- [x] H3.1 创建 `backend/audit.py` - 审计仓储层
- [x] H3.2 创建 `routers/audit.py` - API 路由
- [x] H3.3 创建 `views/AuditView.tsx` - 前端页面
- [x] H3.4 接入点：审查确认、风险决策、导出、期限完成、案件归档
- [x] H3.5 触发器测试（UPDATE/DELETE 均 ABORT）

### H4: Playbook 管理

- [x] H4.1 创建 `backend/playbook.py` - Playbook 仓储层
- [x] H4.2 创建 `routers/playbook.py` - API 路由
- [x] H4.3 创建 `views/PlaybookView.tsx` - 前端管理页面
- [x] H4.4 CRUD + 启停
- [x] H4.5 规则启停影响生成提示词（测试断言）

## 执行顺序

```
H1 (期限中心) → H2 (提醒) → H3 (审计日志) → H4 (Playbook 管理)
```

## 实施细节

### H1: 期限中心 ✅

**技术方案：**
- SQLite `deadlines` 表（已通过迁移 v15 创建）
- CRUD API：`GET/POST/PATCH/DELETE /api/cases/{id}/deadlines`
- 列表按 `due_date` 排序、逾期标红
- 先手工录入，不做自动提取（二期）

**组件结构：**
```
DeadlinesView
├─ Header (创建期限按钮)
├─ FilterBar (案件筛选、状态筛选)
├─ DeadlineList
│  ├─ DeadlineItem (逾期标红)
│  └─ Actions (编辑/删除/完成)
└─ CreateModal (新建期限)
```

**新增字段：**
- `case_name`：关联案件名称（用于列表展示）

### H2: 提醒 ⏸️

**技术方案：**
- 启动与每小时检查临期期限
- T-30/T-7/T-1 天窗口
- Sidebar「期限中心」红点徽标
- macOS 系统通知（`tauri-plugin-notification`）
- 去重：同日同期限只通知一次

**已完成：**
- ✅ 后端 `reminders.py` - 每小时检查临期期限
- ✅ 前端 `reminders.ts` - 提醒服务 API 封装
- ✅ Sidebar 徽标红点（`remindersCount > 0`）
- ✅ `npm run build` 通过

**待完成：**
- ⏸️ Tauri 插件集成（需要 Rust 环境）
- ⏸️ 系统通知实际调用
- ⏸️ 手动验证临期通知

### H3: 审计日志 ✅

**技术方案：**
- SQLite `audit_logs` 表（已通过迁移 v15 创建）
- 仅 INSERT，触发器禁改禁删
- 接入点：审查确认、风险决策、导出、期限完成、案件归档
- 只读查询 `GET /api/audit-logs?case_id=`（分页）

**组件结构：**
```
AuditView
├─ FilterBar (案件筛选、操作类型筛选)
├─ AuditLogList
│  └─ AuditLogItem (时间轴展示)
└─ DetailModal (日志详情)
```

### H4: Playbook 管理 ✅

**技术方案：**
- SQLite `playbook_rules` 表（已通过迁移 v15 创建）
- CRUD + 启停
- 分类枚举：PAYMENT_TERMS / LIABILITY / ...
- 仅 `active=1` 注入预审提示词

**组件结构：**
```
PlaybookView
├─ Header (创建规则按钮)
├─ FilterBar (分类筛选、启用/禁用)
├─ PlaybookRuleList
│  ├─ RuleItem (分类/角色/主题/严重性)
│  └─ Actions (编辑/删除/启停)
└─ CreateModal (新建规则)
```

## 验收标准

- ✅ H1: CRUD 测试通过 + 页面走查通过
- ⏸️ H2: 手动改系统时间或插入临期期限验证通知与徽标
- ✅ H3: 触发器测试通过（UPDATE/DELETE 均 ABORT）
- ✅ H4: 规则启停影响生成提示词（测试断言）

## 构建状态

- ✅ pytest: 172 passed, 25 skipped
- ✅ npm run build: 通过（65.90 kB CSS, 379.30 kB JS）
- ✅ npm run lint: 通过

## 注意事项

1. **H2 提醒功能**需要 Rust 环境才能完成 Tauri 插件集成
2. **系统通知**需要在 `src-tauri/Cargo.toml` 中添加 `tauri-plugin-notification` 依赖
3. **徽标红点**已实现，但需要后端 API 返回准确的未读数量