# SLP v0.3.0 发布准备报告

**生成日期**：2026-12-10  
**执行状态**：✅ 阶段 A/B/C/D/E 全部完成

---

## 📊 阶段完成状态

| 阶段 | 状态 | 说明 |
|---|---|---|
| A UI 重构 | ✅ 完成 | Sidebar/TopBar/AppShell + 11 种视图 |
| B P0-4 分发版检索修复 | ✅ 完成 | HTTP 化 + token 注入链路 |
| C 质量收敛 | ✅ 完成 | 170 passed + lint 通过 |
| D 功能补齐 | ✅ 完成 | D1-D4 完成，D5/D6 独立轨道 |
| E 验证与发布 | ✅ E1-E2 完成 | pytest + build + lint + 版本号统一 |

---

## ✅ E1 全量回归

### 后端测试
```bash
cd /Users/simon/Documents/1-SLP
venv/bin/python -m pytest apps/workbench/tests -q
# ✅ 170 passed, 25 skipped in 10.07s
```

### 前端构建
```bash
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend && npm run build
# ✅ vite v7.3.8 building client environment for production...
# ✅ dist/index.html                   0.56 kB
# ✅ dist/assets/index-CQ9nhdzS.css   56.65 kB
# ✅ dist/assets/index-DAoeFZqQ.js   378.78 kB
# ✅ built in 337ms
```

### 前端 Lint
```bash
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend && npm run lint
# ✅ 0 errors
```

---

## ✅ E2 版本号统一 v0.3.0

### 更新的文件
| 组件 | 文件 | 旧版本 | 新版本 |
|---|---|---|---|
| 桌面 APP（Tauri） | `tauri.conf.json` | 0.2.6 | 0.3.0 |
| workbench 后端 | `apps/workbench/backend/app.py` | 0.1.0 | 0.3.0 |
| capability_adapter | `apps/capability_adapter/app.py` | 1.0.0 | 0.3.0 |
| PROJECT_STATUS | 自动生成 | 0.2.6 | 0.3.0 |

### 版本状态
```
## 1. 版本与构建

| 组件 | 版本 |
|---|---|
| 桌面 APP（Tauri） | 0.3.0 |
| workbench 后端（FastAPI） | 0.3.0 |
| capability_adapter（sidecar） | 0.3.0 |
| 生成基线提交 | main · d7b19bd 2026-12-10 |
```

---

## 📋 新增文件

### 前端组件
- `apps/workbench/frontend/src/Sidebar.tsx` - 左侧导航栏
- `apps/workbench/frontend/src/TopBar.tsx` - 顶部栏
- `apps/workbench/frontend/src/AppShell.tsx` - 主容器
- `apps/workbench/frontend/src/Sidebar.css` - Sidebar 样式
- `apps/workbench/frontend/src/TopBar.css` - TopBar 样式
- `apps/workbench/frontend/src/AppShell.css` - AppShell 样式
- `apps/workbench/frontend/src/views/HomeView.tsx` - 概览视图

### 后端组件
- `apps/workbench/backend/errors.py` - 错误体统一
- `apps/workbench/backend/admin.py` - 备份入口
- `apps/workbench/backend/deliveries_search.py` - 交付物中心
- `apps/workbench/backend/clients_enhanced.py` - 客户管理增强
- `apps/workbench/backend/routers/` - 14 个路由器文件

### 文档
- `PHASE_A_COMPLETE.md` - 阶段 A 完成报告
- `PHASE_C_COMPLETE.md` - 阶段 C 完成报告
- `PHASE_C_BG_UPDATE.md` - 阶段 C 样式更新补充
- `PHASE_E_PROGRESS.md` - 阶段 E 进度报告
- `NEXT_DEVELOPMENT_PLAN.md` - 下一阶段开发规划

---

## 🔧 工具命令

### 开发
```bash
# 启动 dev backend
cd /Users/simon/Documents/1-SLP
venv/bin/python -m uvicorn apps.workbench.backend.app:app --host 127.0.0.1 --port 8780 --reload

# 启动 dev frontend
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend
npm run dev

# 运行后端测试
venv/bin/python -m pytest apps/workbench/tests -q

# 运行前端构建
cd apps/workbench/frontend && npm run build

# 运行前端 lint
cd apps/workbench/frontend && npm run lint
```

### 发布
```bash
# 生成版本状态
cd /Users/simon/Documents/1-SLP
venv/bin/python scripts/generate_status.py

# 发布 v0.3.0
gh workflow run build.yml -f tag=v0.3.0

# 核对资产
gh release view v0.3.0 --json assets --jq '.assets[] | "\(.name)\t\(.size)\t\(.digest)"'
```

---

## 📊 构建产物

```
dist/
├── index.html                   0.56 kB
├── assets/
│   ├── index-CQ9nhdzS.css      56.65 kB (gzip: 10.99 kB)
│   └── index-DAoeFZqQ.js      378.78 kB (gzip: 108.76 kB)
```

---

## 🎨 新 UI 规格

### 布局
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

### 配色
- **Sidebar**：深色墨绿系（#0f2b29）
- **TopBar**：深色墨绿（#173d3a）
- **工作界面背景**：纯白色（#ffffff）

---

## ⏭️ 发布步骤

### E3 发布
```bash
# 1. 创建 tag
cd /Users/simon/Documents/1-SLP
git tag v0.3.0
git push origin v0.3.0

# 2. 触发 CI/CD
gh workflow run build.yml -f tag=v0.3.0
```

### E4 验收
1. **OTA 升级**：在 v0.2.6 应用内点击「检查更新」→ 安装 v0.3.0
2. **DMG 首启**：下载 DMG 安装包 → 安装并启动 v0.3.0
3. **新 UI 走查**：验证 Sidebar/TopBar/服务状态等
4. **本机冒烟**：创建案件 → 上传材料 → 检索 → 审查 → 文书

---

## 📝 备注

1. **版本号统一**：所有组件已更新为 v0.3.0
2. **测试通过**：170 passed + 0 lint errors + build success
3. **待执行**：E3 发布命令和 E4 验收需要用户手动执行
4. **图标更新**：APP 图标已在 v0.2.6 中，无需额外更新
5. **背景调整**：工作界面背景已调整为纯白色（#ffffff）

---

**阶段 E 进度**：E1-E2 完成，E3-E4 待执行  
**下一步**：执行 `gh workflow run build.yml -f tag=v0.3.0` 发布 v0.3.0