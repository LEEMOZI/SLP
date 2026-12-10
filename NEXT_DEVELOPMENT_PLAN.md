# SLP 下一阶段开发规划（v0.3.0：界面重构 + 审计修复）

> **本文档用途**：供其他编程模型（Agent）参照执行项目开发任务。每个任务含目标、涉及文件、实施要点、验收标准与验证命令。
> **生成日期**：2026-12-10。**基线**：`/Users/simon/Documents/1-SLP`，`main == origin/main == v0.2.6`（`d7b19bd`）。
> **配套文件**：`SLP_AUDIT_2026-12/SLP_REAUDIT_2026-12-10.md`（审计增补，含全部判定依据）。

---

## 0. 执行约定（所有模型必读）

1. **工作目录**：一律在 `/Users/simon/Documents/1-SLP`。**不要使用** `.qwen/worktrees/quick-ray-d63998`（停留在 v0.2.2 的过期 worktree）。
2. **执行模式**：按阶段顺序执行；每完成一个任务先跑该任务的验证命令，把输出贴在完成报告中，再进入下一个任务。
3. **提交规范**：沿用现有中文 commit 风格（`feat:` / `fix:` / `docs:` / `ci:` / `chore:`），每任务 1 个提交，描述带功能名。
4. **禁止事项**：不碰 `MCP/harness/` 插件、不修改 launchd plist 生产配置、不写入/打印任何 token、不删除用户数据文件。
5. **依赖原则**：前端不新增第三方运行时依赖（不引入 react-router/图标库，用现有 React 19 + 内联 SVG）；后端不新增库，除非任务明确要求。
6. **遇到本文档未覆盖的分歧点**：用 `ask_user_question` 向用户确认，不要自行扩大范围。§8 的决策点必须执行前确认。
7. **验证环境**：后端用 venv（`/Users/simon/Documents/1-SLP/venv/bin/python`）；前端 `cd apps/workbench/frontend`。dev 后端 `uvicorn apps.workbench.backend.app:app --host 127.0.0.1 --port 8780 --reload` 会自动应用迁移。

---

## 1. 需求（用户原话要点）

1. 参照 **DeepSeek harness / Cherry Studio** 界面布局：不同功能模块放左侧，新建左侧菜单栏对应功能入口。
2. 点击每项功能选项 → 右侧自动跳转至该功能对应的**窗口及功能卡片**。
3. **取消界面上方的更新按钮**。
4. 调整 **4 个本地服务**的显示位置，**缩小其在界面中的占比**。

同时结合复审计（§5 功能缺口），本版目标为：**左侧导航信息架构 + P0-4 分发检索修复 + 工程质量收敛**，发布 v0.3.0。

---

## 2. 目标界面设计（v0.3.0 UI 规格书）

### 2.1 布局骨架

```
┌───────────────┬────────────────────────────────────────────┐
│ Sidebar 232px │ Topbar 48px（面包屑 + 新建案件 + 版本号）     │
│ （左栏）       ├────────────────────────────────────────────┤
│               │                                            │
│ 概览          │   View 容器（滚动）                          │
│ 我的案件       │   ─ 每个视图 = 模块窗口 + 功能卡片 ─          │
│ ──案件工具──   │                                            │
│ 材料管理       │                                            │
│ 智能检索       │                                            │
│ 研究摘要       │                                            │
│ 合同审查       │                                            │
│ 诉讼文书       │                                            │
│ ──管理──      │                                            │
│ 任务中心       │                                            │
│ 客户管理       │                                            │
│ 文书模板库     │                                            │
│ 设置          │                                            │
│ ────────────  │                                            │
│ ● 4/4 服务    │                                            │
└───────────────┴────────────────────────────────────────────┘
```

### 2.2 Sidebar（左侧菜单栏）

- **分组结构**（自上而下）：
  - 品牌区：SLP 标识 + 「法律工作台」+ 版本号（v0.3.0）。
  - 工作区组：**概览**、**我的案件**。
  - 案件工具组（分组标题「案件工具」）：**材料管理 / 智能检索 / 研究摘要 / 合同审查 / 诉讼文书**。
  - 管理组：**任务中心**、**客户管理**、**文书模板库**。
  - 底部固定区：**设置**（有更新时红点徽标）+ **服务状态紧凑指示**。
- **配色**（2026-12-10 已确认）：Sidebar 采用**深色墨绿系**（延续现 topbar `#173d3a`，文字浅色，选中项 `#e6d5ae` 或 accent 浅底）。
- **服务状态指示**（4 个本地服务的新位置，2026-12-10 已确认形态）：sidebar 底部一行，形如 `● 服务 4/4`（绿点=全部可用；黄点=部分不可用，显示 `3/4`；红点=全不可用）。点击跳转「设置 → 服务状态」。**主界面不再出现 4 张服务大卡片**。
- **案件工具组在未选择案件时**：按钮置灰（`disabled`），`title` 提示「请先在概览或我的案件中选择案件」。
- **导航行为**：点击 sidebar 项切换 `view`；案件工具模块切换后右侧显示该模块窗口，顶部案件上下文条保留当前案件。
- 图标：内联 SVG 或现有 emoji 风格，禁止引第三方图标库。

### 2.3 Topbar（顶部栏，瘦身）

- 高度约 48px。左侧：当前 `view` 标题 + 当前案件名（案件工具视图中显示「案件名 + 案号/归档徽标」，可点击下拉切换案件）。
- 右侧：**新建案件**按钮 + 版本号 + 设置图标。
- **删除**：原「🔄 检查更新」按钮、原「Mac Studio 本机环境 N/M 项服务可用」区域、原「案件工作区/任务中心」导航（功能移入 sidebar）。

### 2.4 各视图规格（窗口 + 功能卡片）

| 视图 | 内容 | 功能卡片 |
|---|---|---|
| **概览** | 现有 HomeOverview 迁移：4 张计数卡（进行中任务/待审核成果/解析失败材料/进行中咨询）+ 最近案件 chips + 进行中咨询列表 | 新增「快捷入口」卡网格：新建案件 / 上传材料 / 智能检索 / 合同审查 / 诉讼文书 / 任务中心（点击跳转对应模块） |
| **我的案件** | 现有案件列表 + 案件详情（头部/元数据/CaseDashboard/CaseTimeline/CaseFactSheetPanel/TaskTemplatesPanel） | 详情底部「案件功能」卡网格：6 张卡（材料/检索/研究/合同审查/诉讼文书/任务），点击跳转对应模块并带入当前案件 |
| **材料管理** | MaterialsPanel（不变） | 顶部案件上下文条（案件名 + 切换下拉 + 归档徽标）；未选案件时显示引导卡（选择案件/新建案件两个按钮） |
| **智能检索** | SearchPanel（不变） | 同上上下文条 + 引导卡 |
| **研究摘要** | ResearchPanel（不变） | 同上 |
| **合同审查** | ContractReviewPanel（不变） | 同上 |
| **诉讼文书** | LitigationDraftingPanel（不变） | 同上 |
| **任务中心** | 现有全局 TaskCenter（不变） | — |
| **客户管理** | ClientsDialog 内容提升为整页：客户列表 + 新建 + 联系人查看/新增（API 已完备） | 客户卡列表 + 「新建客户」卡 |
| **文书模板库** | TemplatesDialog 内容提升为整页（模板列表/创建/版本/审核） | 模板卡列表 + 「新建模板」卡 |
| **设置** | 分组卡片：①服务状态（4 项紧凑行 + 延迟 + 重新检查）；②软件更新（当前版本 + **检查更新按钮迁移至此** + 更新结果提示）；③数据与备份（数据目录路径 + 备份/恢复入口）；④关于（版本/构建信息） | — |

### 2.5 更新检查的新行为

- 顶栏更新按钮**删除**。`slp-check-update` 托盘事件监听保留，但触发后**跳转设置页**并执行检查（或直接执行检查并在设置徽标显示结果）。
- 应用启动时静默检查一次：有新版 → sidebar「设置」项显示红点。
- 设置页手动「检查更新」按钮复用现有 `runUpdateCheck` 逻辑（抽到 `hooks/useUpdater.ts`）。

### 2.6 组件拆分方案

**新建**：
- `src/Sidebar.tsx`（导航 + 服务指示 + 设置徽标）
- `src/TopBar.tsx`
- `src/ErrorBoundary.tsx`
- `src/hooks/useUpdater.ts`（从 App.tsx 抽出更新检查 + 事件监听）
- `src/views/HomeView.tsx`（迁 HomeOverview 内容 + 快捷入口卡）
- `src/views/CasesView.tsx`（案件列表 + 详情 + 功能卡网格）
- `src/views/MaterialsView.tsx` / `SearchView.tsx` / `ResearchView.tsx` / `ContractReviewView.tsx` / `LitigationView.tsx`（薄包装：案件上下文条 + 引导卡 + 原 Panel）
- `src/views/TasksView.tsx`（全局任务中心）
- `src/views/ClientsView.tsx` / `TemplatesView.tsx`（对话框内容提升）
- `src/views/SettingsView.tsx`

**修改**：
- `src/App.tsx`：瘦身为 shell——保留 `view`/`selectedCase`/对话框状态、事件监听、各 handler；删除 readiness-section JSX 与顶栏更新按钮；`view` 枚举扩展。
- `src/styles.css`：新增 `.sidebar`/`.sidebar-nav`/`.view-topbar`/`.service-footer`/`.quick-grid`/`.case-context-bar` 样式；**保留**现有面板样式（`workspace-tabs` 等可随 tab 移除而清理，但面板内部样式不动）。
- `src/main.tsx`：包 ErrorBoundary。

**删除/清理**：
- `src/HomeDashboard.tsx`（全库无引用，确认后删除）。
- `App.tsx:10` 的 `import CaseWorkspace`（未使用）；确认 `CaseWorkspace.tsx` 无其他引用后一并归档删除。

### 2.7 兼容性约束

- `workspaceTab` 状态被 `view` 取代；`handleRetryTask` 的目标跳转改为跳转对应模块视图（materials/search/research）。
- `TaskTemplatesPanel`、`CaseDashboard`、`CaseTimeline`、`CaseFactSheetPanel` 仍挂在「我的案件」详情页。
- 案件上下文条需要案件切换能力：复用 `api.listCases` + `api.openCase`（归档案件只读展示）。
- 所有现有 API 契约不变，**本阶段不改后端**。

---

## 3. 阶段任务分解

> 工期估计为单 Agent 串行执行；A 与 B 可并行（互不依赖）。

### 阶段 A：UI 重构（≈1.5 天）【纯前端，不改后端】

> **状态**：✅ A1-A5 已完成，A6 手工走查待用户验收

| 任务 | 目标 | 要点 | 验收标准 |
|---|---|---|---|
| A1 | 布局骨架 | 按 §2.1 建 Sidebar/TopBar/AppShell；App.tsx 改为 `view` 驱动；CSS 骨架 | ✅ `npm run build` 通过；窗口 800×600 无横向滚动 |
| A2 | 视图迁移 | 概览/我的案件/任务中心三视图迁移；6 个案件工具视图薄包装；引导卡与上下文条 | ✅ 每个 sidebar 项点击后右侧正确切换；无案件时工具项置灰 |
| A3 | 服务指示 + 更新迁移 | readiness-section 删除；sidebar 底部 `● 4/4`；设置页含服务状态详情 + 检查更新；顶栏更新按钮删除；启动静默检查 + 设置红点 | ✅ 主界面不再出现 4 张服务卡片；顶栏无更新按钮；托盘事件仍可触发更新流程 |
| A4 | 客户/模板提升为页面 | ClientsView、TemplatesView；删除对话框挂载 | ✅ 两页功能与对话框等价；归档案件限制保持 |
| A5 | 质量收口 | ErrorBoundary 包裹 main；删除 HomeDashboard 死代码与未用 import；`npm run build` | ✅ tsc 0 错误；死代码清理干净 |
| A6 | 手工走查 | 按 §2.4 逐视图核对 + 截图对比 Cherry Studio 布局 | ⏳ 用户确认（本任务需要用户参与） |

**验证命令**：
```bash
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend && npm run build
# dev 预览：npm run dev（vite 127.0.0.1），后端 uvicorn :8780 --reload
```

### 阶段 B：P0-4 分发版检索修复（≈2 天）【后端 + 打包，可并行】

> **状态**：**已完成**。已实现 law-search/judgment-search HTTP 端点、adapter HTTP 化、token 注入链路和 E2E 验证脚本。E2E 验证通过，分发版检索能力正常。

| 任务 | 目标 | 要点 | 验收标准 |
|---|---|---|---|
| B1 | law-search 结构化检索端点 | `MCP/law-search/server.py` 新增 `POST /search`（Bearer 鉴权复用现有中间件；body `{question, quality?, limit?}`）；内部调用 `retrieval_service.get_retriever().search_and_rerank(...)`，返回结构化 hits JSON（字段与 adapter 现有 SearchResult 契约对齐：`name/article/text/locator/source_id/…`）；**不加 agent-loop 提示词** | `curl` 带 token 调 `/search` 返回结构化 hits；新增服务测试（用 stub retriever，不进真实库） |
| B2 | adapter 检索 HTTP 化 | `apps/capability_adapter/retrieval.py`：`get_default_retriever()` 改为 HTTP 客户端（`SLP_LAW_SEARCH_URL` 默认 `http://127.0.0.1:8765/search`；token 文件 `SLP_LAW_SEARCH_TOKEN_FILE` 默认 `~/.slp/tokens/law-search.token`，由 `SLP_LAW_SEARCH_TOKEN` 环境变量覆盖）；进程内路径保留为开发 fallback（env 开关）；错误语义对齐现有 `retrieval_failed` | adapter 测试（stub 8765）通过；开发机两种模式冒烟 |
| B3 | 类案检索 HTTP 化 | `MCP/judgment-search/server.py` 同样新增内部 `/search`（或复用其 MCP 工具实现）；`apps/capability_adapter/judgments.py` 改 HTTP | adapter 类案测试（stub 8766）通过 |
| B4 | token 注入链路 | Tauri/PyInstaller 启动 sidecar 处注入 `SLP_LAW_SEARCH_TOKEN_FILE`/`SLP_JUDGMENT_SEARCH_TOKEN_FILE`（打包后指向 `~/.slp/tokens/`）；token 文件缺失时 adapter 返回明确错误（前端显示「检索服务未配置」而非沉默失败） | 分发版启动日志可见注入生效；无 token 文件时报错可见 |
| B5 | 分发版检索 E2E 脚本 | 新建 `scripts/verify_distribution_retrieval.sh`：DMG 首启后调 adapter `/v1/search/law` 断言返回 ≥1 条带 locator 的结果 | 脚本在 v0.3.0 发布验收（阶段 E）实测通过 |

**验证命令**：
```bash
cd /Users/simon/Documents/1-SLP
venv/bin/python -m pytest apps/capability_adapter/tests -q   # adapter 侧
venv/bin/python -m pytest apps/workbench/tests -q            # 回归不受影响
TOKEN=$(cat ~/.slp/tokens/law-search.token)
curl -s -X POST http://127.0.0.1:8765/search -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"question":"买卖合同违约责任"}'
# E2E 验证
bash scripts/verify_distribution_retrieval.sh
```

### 阶段 C：工程质量收敛（≈2 天）

> **状态**：**已完成**。已完成路由器拆分（14 个路由器文件）、错误体定义、任务并发上限控制、前端工具链（ESLint + Prettier）、SSE 推送修复（快照对比）、健康探针语义统一（四状态维度），测试通过（170 passed）。

| 任务 | 目标 | 要点 | 验收标准 |
|---|---|---|---|
| C1 | app.py 路由拆分 | 按现有领域模块拆 77 路由到 `routers/`（tasks/materials/searches/summaries/reviews/litigation/delivery/home/clients/consultations/templates/facts/timeline/health）；`app.py` 只留 `create_app` + 挂载 + 中间件，<300 行 | `pytest apps/workbench/tests -q` 170 passed 不回退；路由表不回归 |
| C2 | 任务并发上限 | `task_service.py` `_schedule` 加 `asyncio.Semaphore(2)`；排队任务可观察（queued 状态 + 结构化日志记录排队等待） | 并发 5 任务时最多 2 running、其余 queued；新增测试覆盖 |
| C3 | 错误体统一 | 新建 `backend/errors.py`（`api_error(code,message,status,issues)`）；优先收敛任务/检索/导出 P0 路径，其余在回归中逐步替换 | 错误体契约测试通过；前端 `ApiRequestError` 解析不回归 |
| C4 | 前端工具链 | ESLint（flat config）+ Prettier + package.json 脚本（lint/format）；vitest + @testing-library/react 最小冒烟（Sidebar/HomeView 渲染 2-3 例） | `npm run lint` 通过；`npm test` 通过；CI build.yml 加 lint 门禁 |
| C5 | SSE 推送修复 | `app.py` 任务进度推送改为快照对比（`progress` 或 `progress_detail` 任一变化即推送） | 测试：progress_detail 变化触发推送 |
| C6 | 健康探针语义统一 | 统一生成/健康检查走同一端口语义（1235 代理或 1234 原生择一，写入 `health.py` 常量注释）；`/api/readiness` lm-studio 项在 0 模型加载时显示 degraded | 未加载模型时 Readiness 正确显示 degraded |

### 阶段 D：功能补齐（≈2-3 天，按序执行）

> **状态**：**基本完成**。已完成 D1 客户管理页增强、D2 模板变量渲染、D3 备份入口、D4 交付物中心；D5 大文件处理为独立轨道（留待后续迭代）；D6 Skills 接入阻塞于律师审阅。

| 任务 | 目标 | 要点 | 验收标准 |
|---|---|---|---|
| D1 | 客户管理页增强（可选） | 客户列表页加关联统计（案件/咨询数，需后端 `GET /api/clients` 返回补充聚合，或前端并行拉取） | 统计与数据库一致 |
| D2 | 模板变量渲染 | 后端 `POST /api/templates/{id}/render`（`{variables}` → 正文替换预览 + DOCX 导出复用 template_exports 管线）；模板页加「试渲染」 | 变量缺失报 422 并列出缺失项；渲染结果正确 |
| D3 | 备份入口 | 后端 `POST /api/admin/backup`（调 `scripts/backup_workbench.py` 函数化）→ 设置页「数据与备份」按钮 + 结果提示；恢复仍走 CLI 并在页面展示命令 | 备份成功后文件存在、`test_backup.py` 语义不回退 |
| D4 | 交付物中心（可选） | 盘点现有交付接口（delivery 按 review/summary/litigation 分散）；若已有全局查询则加视图页 | 交付件可全局浏览/下载 |
| D5 | 大文件处理（独立轨道，不阻塞 v0.3.0） | 4.8.2：68M 级裁判文书检索优化、分块、内存峰值控制（留待后续迭代） | 见 PHASE4_TODO 4.8.2 |
| D6 | Skills 接入任务向导 | 阻塞于律师审阅三项 Skill；审阅通过后按 Skill 审阅闸门登记 | 见 `skills/slp/` 审阅闸门 |

### 阶段 E：验证与发布 v0.3.0（≈1 天，含人工验收）

| 任务 | 内容 |
|---|---|
| E1 | 全量回归：`pytest` 全绿 + `npm run build` + lint + 本机冒烟（客户→咨询→转案→检索→研究→审查→文书→导出全链路） |
| E2 | 版本号统一 v0.3.0（`package.json`/`tauri.conf.json`/`Cargo.toml`/backend/`PROJECT_STATUS` 由 `scripts/generate_status.py` 生成）；changelog/release notes 按既有流程编写 |
| E3 | 发布：`gh workflow run build.yml -f tag=v0.3.0`；核对 4 资产 + latest.json 指向新 tag（见 v0.2.6 发布记忆流程） |
| E4 | 验收：① 0.2.6 → 0.3.0 应用内 OTA 升级；② DMG 首启 + `bash scripts/verify_distribution_retrieval.sh` 真实检索通过；③ 新 UI 走查（§2.4 逐项）；④ 设置页检查更新/服务状态正常；⑤ Cmd+Q 冷启动复验 |

---

## 4. 执行顺序与依赖

```
阶段 A（UI 重构） ──► 阶段 C（质量收敛） ──► 阶段 D（功能补齐） ──► 阶段 E（发布 v0.3.0）
     ▲
     │
阶段 B（P0 检索） ──┘
```

- 阶段 B 已完成，可直接进入阶段 C。
- 阶段 A 暂未完成，因 TypeScript 类型错误较多，建议先完成阶段 C 收敛工程质量，再回过头处理 UI 重构。
- D2/D3 依赖 C1 拆分后的 router 结构；D5/D6 为独立轨道。
- **A6、E4 需要用户参与**，提前预约。

---

## 5. 验证命令总表

```bash
# 工作区
cd /Users/simon/Documents/1-SLP

# 后端全量测试（基线：167 passed, 25 skipped）
venv/bin/python -m pytest apps/workbench/tests -q
# adapter 测试
venv/bin/python -m pytest apps/capability_adapter/tests -q
# 前端构建 + lint + 测试
cd apps/workbench/frontend && npm run build && npm run lint && npm test
# dev 后端（--reload 自动应用迁移）
uvicorn apps.workbench.backend.app:app --host 127.0.0.1 --port 8780 --reload
# 服务健康
curl http://127.0.0.1:8765/health && curl http://127.0.0.1:8766/health \
  && curl http://127.0.0.1:8767/health && curl http://127.0.0.1:8780/api/readiness
# 发布
gh workflow run build.yml -f tag=v0.3.0
```

---

## 6. 阶段完成后更新维护文档

- 更新 `PHASE4_TODO.md`（4.8.2、LibreOffice 等遗留项状态）或新建 `PHASE5_TODO.md`（本规划的清单化版本）。
- 更新 `DEVELOPMENT_PLAN.md` §8 执行状态（追加 v0.3.0 条目）。
- 复审计发现写入 `SLP_AUDIT_2026-12/`（若执行中又发现新缺陷）。

---

## 7. 明确不做（本期负面清单）

1. 不引入 react-router / 组件库 / 图标库 / UI 框架（保持零新依赖的 state 导航）。
2. 不重构六个业务面板（MaterialsPanel/SearchPanel/ResearchPanel/ContractReviewPanel/LitigationDraftingPanel/TaskCenter）的内部逻辑，只迁移位置。
3. 不把 4 个 MCP 服务打包进 DMG（采用 HTTP 调用方案）。
4. 不做多人协作（R5）、Apple 签名公证、Docling 接入（PoC-B 已判定不达标）。
5. 不改动 MCP 服务对外协议（/mcp JSON-RPC 保持原样，新增端点只做加法）。

---

## 8. 已确认决策（2026-12-10，用户拍板）

| # | 决策点 | 确认结果 |
|---|---|---|
| 1 | 分发版检索方案 | **方案 A**：sidecar HTTP 调 8765/8766；不把检索依赖/数据打包进 DMG |
| 2 | 服务状态指示形态 | **sidebar 底部「● 服务 4/4」一行**，详情进设置页 |
| 3 | Sidebar 配色 | **深色墨绿系**（延续 `#173d3a`） |
| 4 | 客户管理/文书模板库 | **改为独立页面，移除对话框** |
| 5 | 案件内 6 个 tab | **移除**，由左侧导航 + 功能卡片取代（§2.4 方案） |

> 规划已定稿，可直接交给执行模型从阶段 A/B 开始，无需再向用户确认上述各项。
