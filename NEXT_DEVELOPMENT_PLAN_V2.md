# SLP 下一阶段开发规划 V2（v0.4.0：法务工作台蓝图对齐）

> **文档用途**：供其他编程模型（Agent）参照执行。基于用户提供的《Qwen Code SLP 项目工程开发指导文档》（下称"蓝图"），结合 SLP v0.3.0 现状做差距映射后形成。
> **生成日期**：2026-12-10。**基线**：主工作区 `/Users/simon/Documents/1-SLP`，`main == origin/main`（`009f0e0`），v0.3.0 已发布、E4 人工验收待执行。
> **前置文档**：`NEXT_DEVELOPMENT_PLAN.md`（v0.3.0，已完成）、`SLP_AUDIT_2026-12/SLP_REAUDIT_2026-12-10.md`、`PHASE_E_PROGRESS.md`。
> **V2 增补（2026-12-10）**：用户提供 `legal-ui-design-system SKILL.md V2`（Cherry Studio 双层导航 + Qwen Code 折叠推理/悬浮胶囊/Cmd+K），已并入 §2.4 与阶段 G6–G10；该规范为工作台内容区**唯一设计系统**。
> **当前进度**：阶段 G1（设计 token）已落地未提交；`ContractReviewWorkspace.tsx` 尚未创建；G2–G5 待执行，V2 任务 G6–G10 按 §5 顺序插入。
> **注意**：`.qwen/worktrees/quick-ray-d63998` 停在 v0.2.2，禁止作为执行基线。

---

## 0. 蓝图适用性裁定（先读）

蓝图按 **Next.js + shadcn/ui + Tailwind + TipTap + PostgreSQL/pgvector** 技术栈编写，SLP 实际是 **Tauri 2 + React 19 + Vite + 自定义 CSS + FastAPI + SQLite + Chroma + LM Studio** 的本地优先桌面应用。裁定如下：

| 蓝图内容 | 裁定 | 落地方式 |
|---|---|---|
| 设计铁律（视觉克制/纸张阅读/溯源/视口锁定） | ✅ **全盘采纳** | 落实到合同审查工作台与内容区 CSS |
| 色彩 Token 与风险语义色/Redline 对比色 | ✅ **全盘采纳**（内容区） | 新增 CSS 变量；Sidebar 保持用户已定的深墨绿，不冲突 |
| 三栏工作台骨架（大纲/画布/审查面板） | ✅ **采纳** | 新建 `ContractReviewWorkspace` 组件 |
| 条款树解析 + 顺序表格 + 签章页隔离 | ✅ **采纳** | 重写 `parser.py` 的 DOCX 遍历逻辑 |
| AI 预审 System Prompt + JSON Schema | ✅ **采纳并适配** | 新增 JSON 输出模式，`clause_id` 锚定；保留 Markdown 兼容 |
| 期限与日程风控、审计日志 | ✅ **采纳** | SQLite 新表 + 新模块（蓝图 PostgreSQL 语法按 SQLite 改写） |
| Playbook 规则库 | ✅ **采纳** | 新表 `playbook_rules` + 注入预审提示词 |
| Playwright E2E 四项验收 | ✅ **采纳** | 前端 devDependency + `e2e/` 目录 |
| Next.js / shadcn / Tailwind / TipTap | ❌ **不采纳框架**；✅ **采纳其交互范式** | 保持 Vite + 自定义 CSS；V2 的双层导航/折叠推理/悬浮胶囊/Cmd+K 用 React + CSS 等价实现（§2.4.7） |
| PostgreSQL + pgvector | ❌ **不采纳** | 本地优先场景保持 SQLite + Chroma；字段语义按蓝图映射 |
| 多租户/伦理墙（org_id、权限隔离） | ⏸ **暂缓（R5）** | 与既有"多人协作暂缓"决策一致 |

**执行铁律**：不因蓝图改变既有技术栈；蓝图只作为**设计规范、数据语义与验收标准**的来源。安全约束不变（不打印 token、不改 launchd 生产配置、不引第三方运行时依赖——Playwright 仅 devDependency）。

---

## 1. 蓝图 ↔ 现状差距总表

| # | 蓝图模块/要求 | SLP 现状（证据） | 差距 | 处置 |
|---|---|---|---|---|
| 1 | 合同审查三栏工作台（左大纲 220px / 中央画布 / 右面板 420px） | `ContractReviewPanel.tsx`（757 行）为"表单 + 风险列表"单栏布局 | ❌ 无大纲、无原文画布、无锚点联动 | 阶段 G |
| 2 | 条款树解析（`clause_id`、层级、顺序表格、签章页隔离） | `parser.py` 用 `document.tables` **独立遍历**（表格脱离原文顺序）；无签章页识别；无条款树 | ❌ 三项目标全缺 | 阶段 F1 |
| 3 | 锚点双向定位（风险卡 ↔ 原文条款高亮） | `material_segments.locator` 有页码/表格行列，但审查风险未绑定 segment/clause；UI 无跳转 | ❌ | 阶段 F2 + G2 |
| 4 | AI 预审严格 JSON 输出 + `missing_clauses` + `overall_risk_score` + playbook 注入 | `review_generator.py` 输出 Markdown（风险条款/风险说明/修改建议/修改后条款/法律依据），正则解析；无 JSON schema、无缺失条款、无 playbook | ⚠️ 部分 | 阶段 G5 |
| 5 | 风险记录 `review_issues` 表（clause 锚定、resolution 状态） | 风险存 `contract_review_versions.risks` JSON + `review_risk_decisions`（按 risk_index） | ⚠️ 可用但无 clause 外键 | 阶段 F2（新增表，JSON 保留兼容） |
| 6 | 行内 Redline Diff（删除线/新增下划线）+ 采纳/忽略/撤销实时渲染 | 已有决策 API（accept/edit/reject）+ 条款级差异展示 + redline DOCX 导出；无原文画布内联 diff | ⚠️ 部分 | 阶段 G3 |
| 7 | 原生 Word 修订导出（`w:ins`/`w:del` + 批注） | ✅ 已有 `redline.py`（docx-editor 0.9.0），WPS/Word 双端验证通过 | ✅ 已具备 | 仅需接入新 UI |
| 8 | 期限与日程风控（deadlines 表、T-30/T-7/T-1 提醒） | ❌ 无 | ❌ 全缺 | 阶段 H1/H2 |
| 9 | 不可篡改审计日志（audit_logs，仅 INSERT） | ❌ 无 | ❌ 全缺 | 阶段 H3 |
| 10 | Playbook 规则库（企业标准条款 + 预审注入） | ❌ 无（`document_templates` 是文书模板，非审查规则） | ❌ 全缺 | 阶段 H4 + G5 |
| 11 | 审批工作流（PENDING/AI_SCANNED/HUMAN_VERIFIED/APPROVED） | 现有 draft/confirmed + 风险决策；无复核/审批状态机 | ⚠️ 部分 | 阶段 G4（最小状态扩展） |
| 12 | Playwright 四项验收（防溢出/锚点/Redline 闭环/导出） | ❌ 无 Playwright；仅 pytest e2e | ❌ 全缺 | 阶段 I |
| 13 | 设计 Token（slate 中性色 + 风险四色 + redline 色） | 现有绿色系（`--accent:#176b5d`）；无风险四色 token | ⚠️ 部分 | 阶段 G1（新增变量） |
| 14 | 视口锁定（h-screen 无全局滚动、左右独立滚动） | 主内容区整体滚动 | ❌ | 阶段 G1（仅工作台视图） |
| 15 | 文档阅读体验（max-w 68ch、行高 1.75、纸张卡片） | 无 | ❌ | 阶段 G1 |
| 16 | 双层侧栏（52px Icon 栏 + 230px 可折叠二级栏，Ctrl+\） | 单层 232px Sidebar（含分组导航） | ❌ | 阶段 G6 |
| 17 | 可折叠推理溯源块（AgentTraceAccordion，默认折叠） | 风险卡仅平铺 legal_basis 文本；无检索/Playbook 推理链 | ❌ | 阶段 G5 + G7 |
| 18 | 底部悬浮胶囊追问框（上下文胶囊 + 自然语言指令） | 无 | ❌ | 阶段 G8 |
| 19 | Cmd+K 全局命令面板 | 无 | ❌ | 阶段 G9 |
| 20 | 推理数据持久化（命中法条/Playbook/推理摘要随风险存储） | 版本 risks JSON 无 trace 字段 | ❌ | 阶段 G5 |

---

## 2. 设计系统落地规范（阶段 G 的验收依据）

### 2.1 色彩 Token（新增到 `styles.css`，内容区使用）

```css
:root {
  /* 蓝图中性色（内容区） */
  --bg-app-shell: #F4F5F7;
  --bg-document-canvas: #FFFFFF;
  --bg-panel-secondary: #F9FAFB;
  --bg-hover-subtle: #F1F5F9;
  --text-primary: #0F172A;
  --text-secondary: #475569;
  --text-muted: #94A3B8;
  --border-subtle: #E2E8F0;
  --brand-primary: #1E3A8A;      /* 内容区主交互色（蓝） */
  --brand-primary-hover: #172554;
  --brand-accent-soft: #EFF6FF;  /* 引用锚点高亮 */

  /* 法律语义风险色 */
  --risk-high-text: #991B1B;  --risk-high-bg: #FEF2F2;
  --risk-high-border: #FECACA; --risk-high-dot: #DC2626;
  --risk-medium-text: #92400E; --risk-medium-bg: #FFFBEB;
  --risk-medium-border: #FDE68A; --risk-medium-dot: #F59E0B;
  --risk-low-text: #1E40AF;   --risk-low-bg: #EFF6FF;
  --risk-low-border: #BFDBFE;  --risk-low-dot: #2563EB;
  --risk-compliant-text: #166534; --risk-compliant-bg: #F0FDF4;
  --risk-compliant-border: #BBF7D0; --risk-compliant-dot: #16A34A;

  /* Redline */
  --redline-del-bg: #FEE2E2; --redline-del-text: #7F1D1D;
  --redline-ins-bg: #DCFCE7; --redline-ins-text: #052E16;
}
```

> **配色更新（D7，2026-12-10 已确认）**：原深墨绿 Sidebar 方案由 V2 双层侧栏取代——一级 Icon 栏改为浅色 `--bg-rail-primary:#F1F3F5`（深色图标），二级栏 `#F8FAFC`；深墨绿仅保留在品牌 Logo 与服务状态强调。上述 token 仅作用于工作台内容区。

### 2.2 版式与布局铁律

- 合同正文：`max-width: 68ch`，`line-height: 1.75`，字号 15px，两端对齐关闭（左对齐）。
- 中央画布：白底纸张卡片 `max-width: 760px; padding: 48px;`，水平居中。
- **视口锁定仅在工作台视图**：`height: calc(100vh - 48px); display:flex; overflow:hidden;`；左/中/右三栏各自 `overflow-y:auto`。
- 高亮态：`border-left:4px solid var(--risk-medium-dot); background: rgba(251,191,36,.18);`
- 禁止：渐变、发光、卡通插画；色彩唯一高饱和用途 = 风险语义。

### 2.3 三栏骨架（组件）

```
ContractReviewWorkspace (h-[calc(100vh-48px)] flex overflow-hidden)
├─ OutlineRail (w 220px, overflow-y-auto)   条款编号+标题+风险圆点
├─ DocumentCanvas (flex-1, overflow-y-auto) 纸张卡片 + 条款渲染 + 锚点 id
└─ ReviewPanel (w 420px, overflow-y-auto)
   ├─ Tabs: AI 风险审查 / 法条与 Playbook 溯源
   └─ RiskCard[]：头部标签+锚点 → 风险陈述 → 建议替换框 → 采纳/忽略/撤销
```

### 2.4 V2 设计系统增补（2026-12-10：Cherry Studio × Qwen Code）

> 来源：用户提供 `legal-ui-design-system SKILL.md V2`。自本节起，V2 为工作台内容区**唯一设计系统**；与 §2.1–2.3 冲突处以下文为准。

#### 2.4.1 四段式布局（≥1280px）

```
+------+-----------------+------------------------------------+------------------------+
| 52px | 230px 二级栏     | 顶部工具栏 h-48px                   | 右侧审查面板 420-460px |
| Icon | (Ctrl+\ 可折叠)  | [侧栏开关] 合同名.docx [⌘K]         | Tab: [风险(4)] [溯源]  |
| 导航 | [搜索条款/案件]  |------------------------------------+------------------------|
| 栏   | - 第1条 范围     | 中央文书画布 (flex-1)              | [●高风险] [第4条↗]     |
| 案   | - 第2条 付款     | 白纸卡片 max-w 760px px-12 py-10   | ▶ 检索与推理过程(2)    |
| 审   | - 第3条 版权     | 选中: border-l-4 amber-500         | 风险陈述/建议框        |
| 法   | - 第4条 违约●    |                                    | [一键采纳] [忽略][撤销]|
| 规   | - 第5条 管辖     |                                    | [悬浮胶囊追问框]       |
| 设   |                 |                                    | [乙方立场][Playbook] ↵ |
+------+-----------------+------------------------------------+------------------------+
```

- 一级 Icon 栏（52px）：案件台账、合同审查、法条检索、Playbook、设置 + 产品 Logo；悬停 Tooltip；底部服务状态指示。
- 二级栏（230px）：视图上下文——合同视图 = 条款大纲（编号+标题+风险圆点）；案件视图 = 案件列表；检索视图 = 检索历史；`Ctrl+\` 平滑折叠。
- 中央画布与右侧面板独立滚动，工作台最外层 `overflow:hidden`。

#### 2.4.2 表面与层级 Token（新增，覆盖 §2.1 中同名项）

```css
:root {
  --bg-rail-primary: #F1F3F5;      /* 一级 Icon 栏底色（见 2.4.7 落地裁定） */
  --bg-app-shell: #F8FAFC;         /* 外壳与二级栏底色 */
  --bg-document-canvas: #FFFFFF;   /* 文书纸张 */
  --bg-panel-elevated: #FFFFFF;    /* 审查卡片与悬浮输入框 */
  --bg-hover-subtle: #F1F5F9;
  --border-subtle: #E2E8F0;
  --border-focus: #1E3A8A;
  --brand-primary: #1E3A8A;
  --brand-primary-hover: #172554;
  --brand-accent-soft: #EFF6FF;
}
```

#### 2.4.3 排版规则

- 字体栈：UI = `Inter, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`；文书正文 = `"Noto Serif SC", "Source Han Serif SC", "PingFang SC", Georgia, serif`（可切无衬线保持对齐）；条款编号/金额/快捷键启用 `font-variant-numeric: tabular-nums`。
- 字号阶梯（关键行）：

| 元素 | 字号 | 行高 | 字重 | 约束 |
|---|---|---|---|---|
| 顶部工具栏文档标题 | 14px | 20px | 600 | 单行截断 |
| 文书主标题 | 20px | 30px | 700 | 居中，下留白 24px |
| 条款标题（第 3 条） | 15px | 24px | 600 | 段前间距 24px |
| 文书正文 | 15px | 26px（1.75） | 400 | **max-w 68ch** |
| 审查卡核心标题 | 13.5px | 20px | 600 | 1–2 句概括 |
| 推理/建议文本 | 12.5px | 20px（1.6） | 400 | 支持差异词高亮 |
| 徽章/快捷键 | 11px | 16px | 500 | tabular-nums |

#### 2.4.4 组件规范

1. **`<RiskBadge />`**：高 22px、`px-2 py-0.5`、同色系浅边框、左侧 6px 实心圆点；文案 = 风险定性 + 简短归因（如「● 高风险 · 赔偿责任无上限」）。
2. **`<AgentTraceAccordion />`（Qwen Code 风格折叠推理）**：位于每张风险卡标题下方，**默认折叠**；折叠态为灰底紧凑条（`rounded-md bg-#F8FAFC border-#E2E8F0 px-2.5 py-1.5 text-xs text-#475569`），显示「▶ 已检索《民法典》第 585 条 & 校验企业红线第 4.2 条」；展开态左侧 2px 竖引导线（`border-l-2 border-#CBD5E1 pl-2.5 ml-1`），分条展示检索命中法条原文与推演逻辑。
3. **`<ReviewIssueCard />` 五段式**（`rounded-xl border border-#E2E8F0 bg-white p-3.5`）：①头部 RiskBadge + 条款锚点按钮（[第 4 条 ↗]）；②核心问题陈述（13.5px/600）；③折叠推理溯源；④修改建议对照框（`rounded-lg bg-#F8FAFC p-2.5`）；⑤操作底栏：一键采纳（`bg-#1E3A8A text-white`）/忽略/撤销。
4. **`<LegalCommandPalette />`（Cmd+K）**：四组指令——条款快速跳转（条款号/关键词）、批量审查操作（一键采纳所有低风险、展开/折叠所有推理过程）、切换审查标准（Playbook，依赖 H4）、文档导出与流转（导出 Word 修订版、提交合伙人审批）。键盘可达（↑↓ Enter Esc）。
5. **`<FloatingCapsulePromptBar />`（底部悬浮胶囊追问）**：`sticky bottom-3 mx-3 rounded-2xl border bg-white/95 p-2.5 shadow-sm backdrop-blur`；上方上下文胶囊「[当前定位：第 4 条] [立场：乙方] [Playbook]」；输入自然语言微调指令（如「把第 4 条违约金上限改为 5% 并重新生成法务表述」）→ 生成新的建议卡（draft，不写入版本）。

#### 2.4.5 交互规范

- `Cmd+K` 打开命令面板；`Ctrl+\` 折叠二级栏；`Esc` 关闭面板/收起胶囊。
- 锚点跳转：`scrollIntoView({behavior:'smooth', block:'center'})` + 焦点样式 `border-l-4 border-amber-500 bg-amber-50/60`。
- 推理块展开/折叠有 150–200ms 过渡；不阻塞滚动。
- 悬浮胶囊发送后立即显示加载态，返回建议卡或明确错误；不得静默失败。

#### 2.4.6 自检清单（阶段 G 验收必过，逐项截图留档）

- [ ] 双层导航完整：52px Icon 栏 + 230px 二级栏，`Ctrl+\` 可折叠。
- [ ] 视口防溢出：1440×900 与 1280×800 下无全局横向/纵向滚动条。
- [ ] 推理块默认折叠，点击平滑展开。
- [ ] 悬浮追问框存在且带上下文胶囊；`Cmd+K` 可唤起命令面板。
- [ ] 正文 `max-w 68ch`、行高 ≥1.75。
- [ ] 风险四色/Redline 色严格按 token，无其他高饱和用色。

#### 2.4.7 技术落地裁定（与 D1 的关系）

V2 原文假定 shadcn/ui + Tailwind。按已确认决策 D1 **保持现有技术栈**：`collapsible`、`command`、`tooltip` 均用 React 受控状态 + 自定义 CSS 等价实现，不安装 shadcn/Tailwind，不引第三方组件库。若后续决定真正引入 shadcn，须重开 D1（见 §7 D6，待确认）。一级 Icon 栏按 D7 改为 V2 浅色（`--bg-rail-primary:#F1F3F5` 底、深色图标），二级栏与外壳采用 §2.4.2 中性色；深墨绿仅保留在品牌 Logo 与服务状态强调。

---

## 3. 数据层（阶段 F，迁移 v13–v15，SQLite 版）

> 遵循现有迁移模式（`migrations.py`：`if N not in applied` + `MIGRATION_VERSIONS[N]` + 列级幂等）。所有新表只做加法，不动旧表删除。

### 3.1 `material_clauses`（v13，条款树）

```sql
CREATE TABLE IF NOT EXISTS material_clauses (
  id TEXT PRIMARY KEY,
  parse_version_id TEXT NOT NULL REFERENCES material_parse_versions(id),
  sequence INTEGER NOT NULL,
  clause_id TEXT NOT NULL,            -- 稳定锚点，如 'clause-4'
  number TEXT,                        -- '第四条'
  title TEXT,
  level INTEGER NOT NULL DEFAULT 1,
  content TEXT NOT NULL,
  has_table INTEGER NOT NULL DEFAULT 0,
  locator TEXT NOT NULL DEFAULT '{}', -- {page, table_id, row}
  UNIQUE(parse_version_id, clause_id)
);
CREATE INDEX IF NOT EXISTS idx_material_clauses_version
  ON material_clauses(parse_version_id, sequence);
```

### 3.2 `review_issues`（v14，风险记录外置，JSON 兼容保留）

```sql
CREATE TABLE IF NOT EXISTS review_issues (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL REFERENCES contract_reviews(id),
  version_id TEXT NOT NULL REFERENCES contract_review_versions(id),
  risk_index INTEGER NOT NULL,        -- 与版本内 risks JSON 对齐
  clause_id TEXT,
  risk_level TEXT NOT NULL,           -- HIGH/MEDIUM/LOW/COMPLIANT
  issue_category TEXT,
  issue_title TEXT,
  rationale TEXT,
  legal_basis TEXT,
  original_text TEXT NOT NULL,
  suggested_text TEXT,
  resolution_status TEXT NOT NULL DEFAULT 'OPEN', -- OPEN/ACCEPTED/REJECTED/MODIFIED
  UNIQUE(version_id, risk_index)
);
```

### 3.3 `deadlines`（v15）

```sql
CREATE TABLE IF NOT EXISTS deadlines (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id),
  source_material_id TEXT REFERENCES materials(id),
  title TEXT NOT NULL,
  deadline_type TEXT NOT NULL DEFAULT 'CONTRACTUAL', -- STATUTORY/CONTRACTUAL
  due_date TEXT NOT NULL,             -- ISO 8601
  reminder_rules TEXT NOT NULL DEFAULT '["30d","7d","1d"]',
  is_completed INTEGER NOT NULL DEFAULT 0,
  assignee TEXT,
  created_at TEXT NOT NULL
);
```

### 3.4 `audit_logs`（v15，仅 INSERT）

```sql
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id TEXT,
  actor TEXT NOT NULL,
  action_type TEXT NOT NULL,          -- ISSUE_ACCEPTED/DOC_EXPORTED/STATUS_APPROVED...
  target_entity TEXT NOT NULL,
  target_id TEXT NOT NULL,
  diff_snapshot TEXT,                 -- JSON
  created_at TEXT NOT NULL
);
-- 追加写约束：仓储层只暴露 insert；DB 层加触发器拒绝 UPDATE/DELETE
CREATE TRIGGER IF NOT EXISTS audit_logs_no_update
  BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit_logs is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_logs_no_delete
  BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit_logs is append-only'); END;
```

### 3.5 `playbook_rules`（v15）

```sql
CREATE TABLE IF NOT EXISTS playbook_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,             -- PAYMENT_TERMS / LIABILITY...（同蓝图枚举）
  our_role TEXT,                      -- BUYER/SELLER/... 空=通用
  clause_topic TEXT NOT NULL,
  rule_text TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'MEDIUM',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
```

### 3.6 表映射说明（蓝图 → SLP）

| 蓝图 | SLP 对应 | 处理 |
|---|---|---|
| `matters` | `cases`（已含 case_no/type/jurisdiction/stage/client/lead/opposing/confidentiality） | 复用，不建新表 |
| `documents` / `document_versions` | `materials` / `material_parse_versions` + 新增 `material_clauses` | 复用 + 扩展 |
| `review_issues` | 新增表（§3.2）+ 版本 `risks` JSON 保留双写 | 新增 |
| `deliveries`/导出 | `delivery_versions`（含 redline/litigation kinds） | 复用 |
| `deadlines` / `audit_logs` / playbook | 新增表 | 新增 |

---

## 4. 阶段任务分解

### 阶段 F：解析与数据层（≈2–3 天）

| 任务 | 目标 | 涉及文件 | 要点 | 验收 |
|---|---|---|---|---|
| F1 | DOCX 顺序解析 + 条款树 + 签章页隔离 | `apps/capability_adapter/parser.py`、`apps/workbench/backend/materials.py` | 用 `doc.element.body.iterchildren()` 交替处理 `CT_P`/`CT_Tbl`，表格按原文顺序嵌入；`（以下无正文）/甲方（盖章）` 触发 `signature_block` 隔离；生成 `flat_clauses`（`clause_id` 稳定：`clause-{sequence}`）+ `clause_tree`；解析结果写入 `material_clauses` | 新测试 `test_clauses.py`：表格顺序断言、签章隔离、clause_id 稳定、旧材料重解析兼容 |
| F2 | 迁移 v13–v15 | `apps/workbench/backend/migrations.py` | 按 §3 建表；`material_parse_versions` 增加 `parsed_clauses TEXT`（JSON，可为空，兼容旧数据）；迁移幂等、真实库副本验证 | 二次运行幂等；旧库（含数据的 dev 库副本）迁移无损；170 测试不回退 |
| F3 | 风险外置双写 | `apps/workbench/backend/contract_reviews.py`、`review_decisions.py` | 生成/确认审查版本时同步写 `review_issues`（从 risks JSON 映射，`risk_index` 对齐）；读取优先新表，回退 JSON；决策更新同步 `resolution_status` | 新增 `test_review_issues.py`：双写一致、决策联动、旧版本兼容 |

### 阶段 G：合同审查三栏工作台（≈4–6 天，核心）

| 任务 | 目标 | 涉及文件 | 要点 | 验收 |
|---|---|---|---|---|
| G1 | 三栏布局与设计 Token | 新建 `apps/workbench/frontend/src/ContractReviewWorkspace.tsx`、`RiskCard.tsx`、`OutlineRail.tsx`；改 `styles.css` | 按 §2.1–2.4 骨架、token、排版阶梯；工作台内视口锁定、三栏独立滚动；风险四色/redline 色严格按 V2 | 1440×900 与 1280×800 下无全局滚动条、无横向溢出；视觉走查通过 |
| G2 | 锚点双向定位 | `ContractReviewWorkspace.tsx`、`MaterialsPanel`/材料解析数据接口 | 左大纲点击 → 中央画布 `scrollIntoView` + 高亮边框；右侧风险卡锚点按钮 → 中央条款定位；反向：画布条款点击滚动右侧对应风险卡 | Playwright 用例 2 通过（`toBeInViewport` + 高亮类） |
| G3 | 实时 Redline 闭环 | `ContractReviewWorkspace.tsx`、`RiskCard.tsx` | 采纳：正文实时渲染 `<del>`/`<ins>`，计数器 待处理−1/已采纳+1；编辑：内联文本域；忽略：划线置灰不入 diff；撤销：回滚。数据仍走现有决策 API（accept/edit/reject），本地即时渲染 + 服务端确认 | Playwright 用例 3 通过；决策记录在 `review_risk_decisions` 可查 |
| G4 | 导出与审批状态最小化 | `ContractReviewPanel` 迁移、`delivery.py`、`contract_reviews.py` | 「导出 Word 修订版」按钮保留（复用 `POST /api/reviews/{id}/redline`）；下载文件名按 `Content-Disposition: filename*=UTF-8''` 解析；审查状态增加 `ai_scanned → human_verified → approved` 三态（最小状态机，不做多级配置） | 导出 201 + 文件可下载；状态流转测试通过 |
| G5 | AI 预审 JSON 模式 + clause 锚定 + playbook | `apps/capability_adapter/review_generator.py`、`backend/contract_reviews.py` | 新增 `output_mode=json`：按蓝图 Schema 输出（`clause_id/clause_number/risk_level/risk_tag/issue_category/issue_title/rationale/legal_basis/original_text/suggested_text` + `overall_risk_score/executive_summary/missing_clauses`）；`original_text` 必须为条款 `content` 的逐字子串（后端校验，不满足则降级为条款级并标记）；Playbook 规则（`GET /api/playbook/rules?active=1`）注入提示词；**每条风险同时产出 `trace`**（`retrieved_laws[]`、`playbook_rules[]`、`reasoning_summary`），持久化到版本 risks JSON（供 G7 渲染）；保留 Markdown 兼容（旧数据/降级） | 新增 `test_review_json_schema.py`：schema 校验、clause_id 存在性、逐字子串校验、playbook 注入、trace 字段完整；真实一次生成冒烟 |
| G6 | 双层侧栏（V2） | `AppShell.tsx`、`Sidebar.tsx`、`Sidebar.css`、`App.tsx` | 52px 一级 Icon 栏（案件/审查/检索/Playbook/设置 + 深墨绿品牌 Logo + 底部服务指示，浅色 `#F1F3F5` 底 + 深色图标）+ 230px 二级栏（合同→条款大纲；案件→案件列表；检索→历史）+ `Ctrl+\` 折叠（状态持久化 localStorage）；悬停 Tooltip；小屏自动折叠 | 1280×800 下展开侧栏无溢出；`Ctrl+\` 折叠/恢复；各视图二级栏内容正确 |
| G7 | 可折叠推理溯源块（V2） | 新建 `AgentTraceAccordion.tsx`；`RiskCard.tsx` | 默认折叠灰条摘要；展开显示检索命中法条原文 + Playbook 规则 + 推理摘要（数据来自 G5 `trace`）；无 trace 时显示「本次审查未命中法条/规则」；展开/折叠 150–200ms 过渡 | Playwright：默认折叠断言 + 点击展开内容可见 |
| G8 | 悬浮胶囊追问框（V2） | `ContractReviewWorkspace.tsx`、新建 `FloatingCapsulePromptBar.tsx`；后端 `routers/reviews.py`、`capability_adapter/review_generator.py` | 底部 sticky 胶囊 + 上下文胶囊（当前条款/立场/Playbook）；发送 → `POST /api/reviews/{id}/clause-suggest`（adapter 单条款重写模式，输出 draft 建议卡，不写版本）；失败明确报错；结果卡可采纳（走 G3 决策 API） | 输入指令 → 新建议卡出现；Enter 发送、Shift+Enter 换行；错误可见 |
| G9 | Cmd+K 命令面板（V2） | 新建 `LegalCommandPalette.tsx`、`AppShell.tsx` | 四组指令：条款跳转（模糊匹配）、批量操作（采纳全部低风险/展开折叠全部推理）、切换 Playbook（依赖 H4，可先置灰）、导出 Word 修订版/提交审批（二次确认）；↑↓ Enter Esc 键盘可达；面板打开时不遮挡胶囊 | Playwright：`Cmd+K` 打开、输入条款号回车跳转成功 |
| G10 | V2 自检与视觉回归 | `docs/e2e/screenshots/`；Playwright 配置 | 按 §2.4.6 清单逐项核对；1440×900 与 1280×800 截图存档；修复溢出/对齐/对比度问题 | §2.4.6 六项全过；截图评审通过 |

> G5 的 System Prompt 直接采用蓝图 §五 模板，变量替换为 `{{our_role}}`/`{{contract_type}}`/`{{playbook_rules}}`；"反幻觉"条款保留 SLP 现有约束（只引用本地检索命中的法条，否则标注"未覆盖"）。
> **V2 任务执行顺序**：G6（双层侧栏）先行——布局影响所有视图；G7 依赖 G5 的 `trace` 数据；G8 依赖 G3（决策 API）与 G5（单条款生成复用）；G9 中「切换 Playbook」依赖 H4，其余动作可先实现。

### 阶段 H：期限中心 + 审计日志 + Playbook 管理（≈3–4 天）

| 任务 | 目标 | 涉及文件 | 要点 | 验收 |
|---|---|---|---|---|
| H1 | 期限 CRUD + 页面 | 新建 `backend/deadlines.py`、`routers/deadlines.py`、`views/DeadlinesView.tsx`（Sidebar 新增「期限中心」入口，案件工具组） | `GET/POST/PATCH/DELETE /api/cases/{id}/deadlines`；列表按 due_date 排序、逾期标红；支持 `T-30/T-7/T-1` 规则 JSON；先手工录入，不做自动提取（二期） | CRUD 测试 + 页面走查 |
| H2 | 提醒（应用内 + 系统通知） | `deadlines.py`、`src-tauri`（`tauri-plugin-notification`）、前端徽标 | 启动与每小时检查：距 due_date 落入 30/7/1 天窗口且未完成 → sidebar「期限中心」红点 + 系统通知（去重：同日同期限只通知一次）；不做后台常驻定时器以外的服务 | 手动改系统时间或插入临期期限验证通知与徽标 |
| H3 | 审计日志 | 新建 `backend/audit.py`、`routers/audit.py`、`views/AuditView.tsx`（设置页内"操作日志"或独立视图） | `insert(action_type, target_entity, target_id, diff_snapshot)`；接入点：审查确认、风险决策、导出、期限完成、案件归档；只读查询 `GET /api/audit-logs?case_id=`（分页）；触发器禁改禁删 | 触发器测试（UPDATE/DELETE 均 ABORT）；关键动作产生日志 |
| H4 | Playbook 管理 | 新建 `backend/playbook.py`、`routers/playbook.py`、`views/SettingsView` 内管理卡或独立视图 | CRUD + 启停；分类枚举与蓝图一致；仅 `active=1` 注入预审 | 规则启停影响生成提示词（测试断言） |

### 阶段 I：Playwright E2E（≈1–2 天）

| 任务 | 目标 | 要点 | 验收 |
|---|---|---|---|
| I1 | 安装与骨架 | `frontend` devDependency：`@playwright/test`；`frontend/e2e/` + `playwright.config.ts`（`webServer: npm run dev`，baseURL `http://127.0.0.1:5173`，视口 1440×900） | `npx playwright test --list` 通过 |
| I2 | 强制验收（四项 + V2 交互） | ①防溢出：`scrollWidth<=innerWidth && scrollHeight<=innerHeight`（工作台视图，1440×900 与 1280×800 两档）；②锚点：点风险卡条款号 → 画布条款 `toBeInViewport` + 高亮；③Redline 闭环：采纳后计数器变化 + `<del>/<ins>` 渲染，撤销回滚；④导出：点导出 → 响应 200/201 + `download` 事件触发；⑤V2：推理块默认折叠/点击展开、`Cmd+K` 打开并跳转条款、胶囊输入生成建议卡、`Ctrl+\` 折叠侧栏；截图存 `docs/e2e/screenshots/` | 5 组用例全绿；数据准备用后端 API 种子（建案→上传→审查→风险） |
| I3 | CI 集成（可选） | `.github/workflows/build.yml` 增加 Playwright job（仅前端 + 后端起服务）；无头运行、失败留 trace | CI 绿；不计入发布阻塞前先观察一周 |

### 阶段 J：发布 v0.4.0（≈1 天 + 人工验收）

1. 全量回归：pytest（基线 170 passed）+ `npm run build` + `npm run lint` + Playwright。
2. 版本号统一 0.4.0（`package.json`/`tauri.conf.json`/`Cargo.toml`/backend+adapter/app.py/PROJECT_STATUS）。
3. 发布：`gh workflow run build.yml -f tag=v0.4.0`；核对 4 资产 + `latest.json`（注意 workflow_dispatch 下必须用 `INPUT_TAG`，勿用 `github.ref_name`）。
4. 验收：①0.3.0→0.4.0 OTA；②DMG 首启；③三栏工作台四项 Playwright 验收；④期限通知；⑤审计日志追加只读；⑥补做 v0.3.0 遗留 E4 走查（若尚未完成）。

---

## 5. 执行顺序与依赖

```
F（解析+迁移） ──► G1/G6（布局与双层侧栏） ──► G2/G3（锚点/Diff） ──► G4（导出/审批）
   ──► G5（JSON+trace） ──► G7/G8/G9（V2 交互） ──► H（期限/审计/Playbook） ──► I ──► J
```

- F1/F2 必须先于 G（锚点需要 clause 数据）；G5 与 H4 可交叉（表先行）。
- G6 应最先执行（双层侧栏影响所有视图布局）；G7 依赖 G5 的 `trace`；G8 依赖 G3/G5；G9 的 Playbook 切换依赖 H4。
- I 依赖 G 全部完成（三栏工作台 + V2 交互是验收对象）。
- 每个阶段结束跑一次全量回归；G3 前先补 G2 的锚点契约测试。

## 6. 验证命令

```bash
cd /Users/simon/Documents/1-SLP
venv/bin/python -m pytest apps/workbench/tests -q          # 基线 170 passed
venv/bin/python -m pytest apps/capability_adapter/tests -q
cd apps/workbench/frontend && npm run build && npm run lint
npx playwright test                                        # 阶段 I 后
# dev 后端（--reload 自动迁移）
uvicorn apps.workbench.backend.app:app --host 127.0.0.1 --port 8780 --reload
```

## 7. 已确认决策（2026-12-10，用户拍板）

| # | 决策 | 确认结果 |
|---|---|---|
| D1 | 技术栈 | **保持现有技术栈**：Tauri 2 + React 19 + Vite + 自定义 CSS + FastAPI + SQLite + Chroma；不引入 Tailwind/shadcn，不迁移 Next.js/PostgreSQL |
| D2 | 风险数据存储 | **`review_issues` 新表 + 旧 `risks` JSON 双写过渡**，历史版本兼容、可回滚 |
| D3 | 审批流范围 | **最小三态**：`ai_scanned → human_verified → approved`（不做多级可配置状态机） |
| D4 | 期限提醒 | **应用内徽标 + macOS 系统通知**（T-30/T-7/T-1，去重） |
| D5 | Playwright 进 CI | 默认**先本地运行**，观察一周后再接入 CI 门禁（如提前接入需再确认） |
| D6 | V2 引用 shadcn/Tailwind 组件（collapsible/command/tooltip） | **已确认：纯 React + 自定义 CSS 等价实现**，不安装 shadcn/Tailwind（保持 D1） |
| D7 | 一级 Icon 栏配色 | **已确认：改为 V2 浅色**（`#F1F3F5` 底 + 深色图标）；二级栏/外壳/卡片用 V2 中性色；深墨绿仅保留品牌 Logo/服务状态强调 |

> D1–D7 全部确认，规划定稿。

## 8. 明确不做（本期）

1. 不迁移 Next.js/PostgreSQL/TipTap；不整体引入 Tailwind/shadcn（D6 确认前）；V2 为内容区唯一设计系统，不再并行维护其他设计风格。
2. 不做多租户/伦理墙/组织权限（R5 触发前不动）。
3. 不做期限自动提取（从合同文本 NLP 抽取日期）——本期手工录入。
4. 不做完整可配置审批状态机与合伙人会签。
5. 不改 MCP 服务对外协议；不把 Playwright 引入运行时依赖。
