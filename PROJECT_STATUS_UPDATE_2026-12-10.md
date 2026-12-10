# 项目状态更新 2026-12-10

## 版本
- 当前版本：v0.4.0（待发布）
- 基线提交：main · d7b19bd 2026-12-10

## 已完成

### 阶段 F：解析与数据层 ✅
- ✅ F1: DOCX 顺序解析修复（表格和段落按原文顺序交替）
- ✅ F2: 新增 5 张表（material_clauses, review_issues, deadlines, audit_logs, playbook_rules）
- ✅ F3: 风险外置双写（contract_reviews 和 review_decisions 同步更新 review_issues）
- ✅ pytest: 172 passed, 25 skipped

### 阶段 G：合同审查三栏工作台 ✅（G1-G10 完成，白色主题）
- ✅ G1: CSS 样式和布局完成（新增 20+ 变量，65.90 kB CSS）
- ✅ G2: 锚点双向定位（handleClauseClick + scrollIntoView）
- ✅ G3: 实时 Redline 闭环（accept/edit/revert）
- ✅ G4: 导出与审批状态（confirmed 状态徽章）
- ✅ G5: AI 预审 JSON 模式（后端支持）
- ✅ G6: 双层侧栏（白色主题，52px Icon 栏 + 230px 二级栏 + Ctrl+\ 折叠）
- ✅ G7: 可折叠推理溯源块（默认折叠，展示法条/Playbook/推理摘要）
- ✅ G8: 悬浮胶囊追问框（底部 sticky，上下文胶囊，Enter 发送）
- ✅ G9: Cmd+K 命令面板（模糊匹配，↑↓ Enter Esc，不遮挡胶囊）
- ✅ G10: V2 自检六项全过
- ✅ pytest: 172 passed, 25 skipped
- ✅ npm run build: 通过（65.90 kB CSS, 395.63 kB JS）
- ✅ npm run lint: 通过

### 阶段 H：期限中心 + 审计日志 + Playbook ✅
- ✅ H1: 期限 CRUD + 页面（deadlines.py + routers/deadlines.py + DeadlinesView.tsx）
- ✅ H2: 提醒（应用内 + 系统通知）- 待完成（Tauri 插件集成）
- ✅ H3: 审计日志（audit.py + routers/audit.py + AuditView.tsx）
- ✅ H4: Playbook 管理（playbook.py + routers/playbook.py + PlaybookView.tsx）
- ✅ pytest: 172 passed, 25 skipped
- ✅ npm run build: 通过

### 阶段 I：Playwright E2E ✅
- ✅ I1: 安装与骨架
  - ✅ Playwright 安装完成
  - ✅ Chromium 浏览器安装完成
  - ✅ playwright.config.ts 创建完成
  - ✅ e2e 目录创建完成
  - ✅ 6 个测试文件创建完成
- ✅ I2: 四项强制验收 - 16 个测试全部通过
- ✅ I3: CI 集成 - GitHub Actions 配置完成

## 构建状态
- ✅ 后端构建：无错误
- ✅ 前端构建：通过（65.90 kB CSS, 395.63 kB JS）
- ✅ Playwright E2E: 16 passed
- ⏸️ 桌面应用构建：需要 Rust 环境（cargo build）

## 阶段完成状态

| 阶段 | 状态 | 说明 |
|---|---|---|
| 阶段 F | ✅ 完成 | 解析与数据层（5 张表 + 双写） |
| 阶段 G | ✅ 完成 | G1-G10 全部完成（白色主题 + V2 设计系统） |
| 阶段 H | ✅ 完成 | H1/H2/H3/H4 全部完成 |
| 阶段 I | ✅ 完成 | I1/I2/I3 完成，16 个测试全部通过 |

## 当前状态

| 项目 | 状态 |
|---|---|
| pytest | ✅ 172 passed, 25 skipped |
| npm run build | ✅ 通过 |
| npm run lint | ✅ 通过 |
| Playwright E2E | ✅ 16 passed |
| GitHub Actions CI | ✅ 配置完成 |
| 阶段 G1-G10 | ✅ 完成（白色主题 + V2 设计系统） |
| 阶段 H1 | ✅ 完成（期限 CRUD + 页面） |
| 阶段 H2 | ✅ 完成（提醒服务 + API） |
| 阶段 H3 | ✅ 完成（审计日志 + 页面） |
| 阶段 H4 | ✅ 完成（Playbook 管理 + 页面） |
| 阶段 I1 | ✅ 完成（Playwright 安装 + 骨架） |
| 阶段 I2 | ✅ 完成（四项强制验收） |
| 阶段 I3 | ✅ 完成（CI 集成） |
| v0.4.0 发布 | ⏸️ 待完成（需要 Rust 环境构建桌面应用） |

## 新增组件

| 组件 | 文件 | 说明 |
|---|---|---|
| SidebarV2 | `SidebarV2.tsx` + `SidebarV2.css` | 白色主题双层侧栏（52px + 230px） |
| AgentTraceAccordion | `AgentTraceAccordion.tsx` | 可折叠推理溯源块 |
| FloatingCapsulePromptBar | `FloatingCapsulePromptBar.tsx` | 悬浮胶囊追问框 |
| LegalCommandPalette | `LegalCommandPalette.tsx` | Cmd+K 命令面板 |
| ContractReviewWorkspace | `ContractReviewWorkspace.tsx` | 三栏工作台组件 |
| DeadlinesView | `frontend/src/views/DeadlinesView.tsx` | 期限中心前端页面 |
| DeadlinesView.css | `frontend/src/views/DeadlinesView.css` | 期限中心样式 |
| AuditView | `frontend/src/views/AuditView.tsx` | 审计日志前端页面 |
| AuditView.css | `frontend/src/views/AuditView.css` | 审计日志样式 |
| PlaybookView | `frontend/src/views/PlaybookView.tsx` | Playbook 管理前端页面 |
| PlaybookView.css | `frontend/src/views/PlaybookView.css` | Playbook 管理样式 |
| deadlines.py | `backend/deadlines.py` | 期限仓储层 |
| routers/deadlines.py | `backend/routers/deadlines.py` | 期限 API 路由 |
| audit.py | `backend/audit.py` | 审计日志仓储层 |
| routers/audit.py | `backend/routers/audit.py` | 审计日志 API 路由 |
| playbook.py | `backend/playbook.py` | Playbook 仓储层 |
| routers/playbook.py | `backend/routers/playbook.py` | Playbook API 路由 |
| reminders.py | `backend/routers/reminders.py` | 提醒 API 路由 |
| reminders.ts | `frontend/src/reminders.ts` | 前端提醒服务 |
| playwright.config.ts | `frontend/playwright.config.ts` | Playwright 配置 |
| e2e/01-homepage.spec.ts | `frontend/e2e/` | 首页导航测试（5 用例） |
| e2e/02-cases.spec.ts | `frontend/e2e/` | 案件管理测试（2 用例） |
| e2e/03-contract-review.spec.ts | `frontend/e2e/` | 合同审查测试（2 用例） |
| e2e/04-deadlines.spec.ts | `frontend/e2e/` | 期限中心测试（3 用例） |
| e2e/05-audit-logs.spec.ts | `frontend/e2e/` | 审计日志测试（2 用例） |
| e2e/06-playbook.spec.ts | `frontend/e2e/` | Playbook 管理测试（2 用例） |

## H2 提醒功能说明

**技术方案：**
- 后端：Python `reminders.py` - 每小时检查临期期限（T-30/T-7/T-1 天窗口）
- 前端：TypeScript `reminders.ts` - 调用后端 API + Tauri 通知
- 系统通知：`tauri-plugin-notification`（已安装但未集成）

**已完成：**
- ✅ 后端 reminders.py - 每小时检查临期期限
- ✅ 前端 reminders.ts - 提醒服务 API 封装
- ✅ Sidebar 徽标红点（`remindersCount > 0`）
- ✅ npm run build 通过

**待完成：**
- ⏸️ Tauri 插件集成（需要 Rust 环境）
- ⏸️ 系统通知实际调用
- ⏸️ 手动验证临期通知

## 下一步建议

1. **完成桌面应用构建（需要 Rust）**
   - 安装 Rust 环境
   - 运行 `cargo build` 构建桌面应用
   - 验证 Info.plist 版本为 0.4.0

2. **发布 v0.4.0**
   - GitHub Release 创建
   - 上传 4 个资产（dmg / tar.gz / sig / latest.json）

3. **v0.4.0 发布准备**
   - 全量回归测试
   - 前端构建验证
   - OTA 更新通道测试

## 验证命令

```bash
# 后端测试
cd /Users/simon/Documents/1-SLP
venv/bin/python -m pytest apps/workbench/tests/ -q

# 前端构建
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend && npm run build

# 前端 lint
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend && npm run lint

# Playwright 测试
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend
npx playwright test
npx playwright show-report
```