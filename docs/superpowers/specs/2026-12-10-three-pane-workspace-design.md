# SLP 三区工作区设计（Cherry Studio × Harvey）

- 日期：2026-12-10
- 状态：已确认，实施中
- 范围：布局与信息架构重构；不含 AI 对话后端

## 1. 目标

把当前「左侧导航 + 单列长页面」重构为三区工作区：

```
┌────────────┬──────────────────────────────────────────────┐
│ SidebarV2  │ TopBar（跨中间 + 右栏）                       │
│ 52 + 230px ├────────────────────────────┬─────────────────┤
│            │ 中间工作区                 │ 右栏 320px       │
│            │ 底 #F8FAFC，白纸面卡片      │ 白，左边框，可折叠 │
│            │ 独立滚动                   │ 独立滚动          │
└────────────┴────────────────────────────┴─────────────────┘
```

设计来源：
- Cherry Studio：双层导航、克制的留白与分组、命令面板
- Harvey：以事项为中心的三区结构、专业排版密度、来源可追溯

## 2. 布局契约

- `AppShell` 新增 `rightPane?: ReactNode` 插槽
- DOM 结构：

```
.app-shell (flex row)
├ .sidebar-v2
└ .app-shell-main (flex column)
   ├ .topbar
   └ .app-body (flex row)
      ├ .app-shell-content (flex 1, overflow-y: auto)
      └ .context-pane (flex 0 0 320px, border-left)
```

- 中间区与右栏各自独立滚动
- 右栏折叠：TopBar 按钮 + `Ctrl+.`，状态存 `localStorage.slp-context-pane-collapsed`

## 3. 右栏内容（按当前视图组装）

| 视图 | 右栏内容 |
|---|---|
| materials / search / research / contract / litigation | 案件摘要 → 风险分级统计 → 相关期限 → 引用来源 |
| contract | 风险分级统计 + 条款锚点列表 |
| deadlines | 逾期 / 临期计数 + 口径说明 |
| audit-logs / playbook | 数据统计 |
| overview / settings | 不显示右栏 |

Tab：`上下文`（默认）、`助手`（占位：禁用输入框 + 「下一轮接入」）。

右栏为纯展示组件，不引入全局状态；所有数据由 `App` 侧按视图传入。

## 4. 信息架构调整

- `my-cases` 选中案件后不再是长页面堆叠
- 案件概览页保留：概览卡、最近活动、时间线
- 事实表、模板任务拆为独立入口（`案件工具` 域下新增条目）
- 其余工具维持独立视图

## 5. 设计令牌

```css
--canvas: #F8FAFC;       /* 工作区底 */
--surface: #FFFFFF;      /* 卡片 / 文书纸面 */
--line: #E2E8F0;
--text: #0F172A;
--muted: #64748B;
--brand: #176B5D;
--brand-soft: #EEF5F3;
```

- 文书正文 68ch / 1.75 行高保持不变
- 风险色沿用既有高/中/低语义色

## 6. 不做的部分

- AI 对话后端
- H2 提醒接线、应用图标、Dock/托盘行为（已编码，待 CI 编译验证）
- Tailwind / shadcn / Next.js 迁移

## 7. 验收标准

1. 三区存在且不重叠：`.sidebar-v2` / `.app-shell-content` / `.context-pane` 边界断言
2. 折叠与 `Ctrl+.` 生效，刷新后状态保持
3. 右栏 Tab 可切换，「助手」显示占位而非空白
4. 14 个菜单项全部可打开，无错误横幅、无 API 4xx/5xx
5. 画布色断言：`.app-shell-content` = `#F8FAFC`，卡片 = `#FFFFFF`
6. `pytest` / `npm run lint` / `npm run build` / `playwright` 全绿

## 8. 风险与约束

- `App.tsx` 已 1100+ 行：本轮抽出 `ContextPane.tsx`，不做整体拆分
- 案件详情瘦身涉及导航契约变更，需同步更新 E2E
- 分两步交付：先三区骨架与右栏，再案件详情瘦身
