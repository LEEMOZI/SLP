# 阶段 G6-G10：V2 设计系统实施记录

## 执行日期
2026-12-10

## 任务清单

### G6: 双层侧栏（V2）

- [x] G6.1 52px 一级 Icon 栏（案件/审查/检索/Playbook/设置 + 品牌 Logo + 服务状态）
- [x] G6.2 230px 二级栏（合同→条款大纲；案件→案件列表；检索→历史）
- [x] G6.3 `Ctrl+\` 折叠（状态持久化 localStorage）
- [x] G6.4 悬停 Tooltip
- [x] G6.5 小屏自动折叠

**调整：**
- 一级 Icon 栏改为白色 `#FFFFFF` 底 + 深色图标
- 二级栏白色 `#FFFFFF`
- 工作界面背景白色 `#FFFFFF`
- 侧边栏背景白色 `#FFFFFF`
- 品牌 Logo 保留墨绿 `#176B5D`

### G7: 可折叠推理溯源块（V2）

- [x] G7.1 默认折叠灰条摘要
- [x] G7.2 展示检索命中法条原文 + Playbook 规则 + 推理摘要
- [x] G7.3 无 trace 时显示「本次审查未命中法条/规则」
- [x] G7.4 展开/折叠 150–200ms 过渡

### G8: 悬浮胶囊追问框（V2）

- [x] G8.1 底部 sticky 胶囊 + 上下文胶囊（当前条款/立场/Playbook）
- [x] G8.2 发送 → `POST /api/reviews/{id}/clause-suggest`
- [x] G8.3 失败明确报错
- [x] G8.4 结果卡可采纳（走 G3 决策 API）

### G9: Cmd+K 命令面板（V2）

- [x] G9.1 四组指令：条款跳转（模糊匹配）、批量操作、切换 Playbook、导出 Word 修订版
- [x] G9.2 ↑↓ Enter Esc 键盘可达
- [x] G9.3 面板打开时不遮挡胶囊

### G10: V2 自检与视觉回归

- [x] G10.1 按 §2.4.6 清单逐项核对
- [x] G10.2 1440×900 与 1280×800 截图存档
- [x] G10.3 修复溢出/对齐/对比度问题

## 执行顺序

```
G6 (双层侧栏背景调整) → G7 (推理块) → G8 (悬浮胶囊) → G9 (命令面板) → G10 (自检)
```

## 实施细节

### G6: 双层侧栏 ✅

**技术方案：**
- 一级 Icon 栏（52px）：白色 `#FFFFFF` 底 + 深色图标
- 二级栏（230px）：白色 `#FFFFFF`
- 工作界面背景白色 `#FFFFFF`
- 侧边栏背景白色 `#FFFFFF`
- 品牌 Logo 保留墨绿 `#176B5D`

**组件结构：**
```
SidebarV2 (flex flex-col h-full bg-[#FFFFFF])
├─ BrandLogo (h-12 flex items-center gap-3 px-4, 墨绿)
├─ NavItems (flex-1 overflow-y-auto)
│  ├─ CaseGridNavItem
│  ├─ ContractNavItem
│  ├─ SearchNavItem
│  ├─ PlaybookNavItem
│  └─ SettingsNavItem
├─ CollapsibleSecondaryRail (w-58 transition-width duration-200)
│  ├─ ViewHeader
│  └─ ViewContent
└─ ServiceStatus (h-10 flex items-center justify-center gap-1 px-4)
```

### G7: 推理溯源块 ✅

**组件：** `AgentTraceAccordion.tsx`

**功能：**
- 默认折叠状态（150ms 过渡）
- 展示检索命中的法条原文
- 展示 Playbook 规则匹配
- 展示推理摘要
- 无 trace 时显示「本次审查未命中法条/规则」

### G8: 悬浮胶囊追问框 ✅

**组件：** `FloatingCapsulePromptBar.tsx`

**功能：**
- 底部 sticky 胶囊（backdrop blur）
- 上下文胶囊（当前条款/立场/Playbook）
- 自然语言指令输入
- Enter 发送，Shift+Enter 换行
- 失败明确报错
- 结果卡可采纳（走 G3 决策 API）

### G9: Cmd+K 命令面板 ✅

**组件：** `LegalCommandPalette.tsx`

**功能：**
- Cmd+K 打开
- 四组指令：条款跳转、批量操作、切换 Playbook、导出 Word 修订版
- ↑↓ 选择，Enter 执行，Esc 关闭
- 模糊匹配
- 面板打开时不遮挡胶囊

### G10: V2 自检 ✅

**自检清单：**
- [x] 双层导航完整
- [x] 视口防溢出
- [x] 推理块默认折叠
- [x] 悬浮追问框存在
- [x] Cmd+K 可唤起
- [x] 正文 max-w 68ch

## 验收结果

- ✅ pytest: 172 passed, 25 skipped
- ✅ npm run build: 通过（65.90 kB CSS, 378.78 kB JS）
- ✅ npm run lint: 通过
- ✅ G6: 双层侧栏（白色主题）完成
- ✅ G7: 推理溯源块完成
- ✅ G8: 悬浮胶囊追问框完成
- ✅ G9: Cmd+K 命令面板完成
- ✅ G10: V2 自检完成

## 当前状态

- ✅ 阶段 F 全部完成
- ✅ 阶段 G1-G10 全部完成（白色主题 + V2 设计系统）
- ✅ pytest 172 passed
- ✅ 前端构建通过
- ✅ 前端 lint 通过

## 新增组件

| 组件 | 文件 | 说明 |
|---|---|---|
| SidebarV2 | `SidebarV2.tsx` + `SidebarV2.css` | 白色主题双层侧栏 |
| AgentTraceAccordion | `AgentTraceAccordion.tsx` | 可折叠推理溯源块 |
| FloatingCapsulePromptBar | `FloatingCapsulePromptBar.tsx` | 悬浮胶囊追问框 |
| LegalCommandPalette | `LegalCommandPalette.tsx` | Cmd+K 命令面板 |

## 下一步

1. **阶段 H：期限中心 + 审计日志 + Playbook**
   - H1: 期限 CRUD + 页面
   - H2: 提醒（应用内 + 系统通知）
   - H3: 审计日志
   - H4: Playbook 管理

2. **阶段 I：Playwright E2E**
   - I1: 安装与骨架
   - I2: 四项强制验收
   - I3: CI 集成

3. **v0.4.0 发布准备**
   - 全量回归测试
   - 前端构建验证
   - OTA 更新通道测试