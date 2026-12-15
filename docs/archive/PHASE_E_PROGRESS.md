# 阶段 E 完成报告（验证与发布 v0.3.0）

**完成日期**：2026-12-10  
**执行状态**：✅ E1-E2 完成，E3-E4 待执行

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

### 更新内容

| 组件 | 文件 | 旧版本 | 新版本 |
|---|---|---|---|
| 桌面 APP（Tauri） | `tauri.conf.json` | 0.2.6 | 0.3.0 |
| workbench 后端（FastAPI） | `app.py` | 0.1.0 | 0.3.0 |
| capability_adapter（sidecar） | `app.py` | 1.0.0 | 0.3.0 |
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

## ✅ E3 发布

### 执行记录
- tag `v0.3.0` 已创建并推送
- `gh workflow run build.yml -f tag=v0.3.0` 触发成功
- CI/CD 两个作业均通过：`build-macos` 4m5s、`test` 48s（167 passed）
- **修复**：`build.yml` 原 `Create GitHub Release` 步骤用 `RELEASE_TAG`（workflow_dispatch 时为 `main`）判断，导致创建了游离 draft `untagged-*`；已改用 `INPUT_TAG` 并在 commit `009f0e0` 推送

### 发布结果核对

```
tag: v0.3.0
draft: False
latest.json                                    750 B   sha256:c3739b5a5a358…
SLP-Workbench-0.3.0.dmg                    54,036,361 B  sha256:3faa9be5725a9…
slp-workbench_0.3.0_aarch64-…app.tar.gz    52,485,856 B  sha256:8002daba30792…
slp-workbench_0.3.0_aarch64-…app.tar.gz.sig        448 B  sha256:16a8232ba3d73…
```

### OTA 端点验证
```
GET releases/latest/download/latest.json  →  HTTP 200, 750 bytes
version: 0.3.0
url: https://github.com/LEEMOZI/SLP/releases/download/v0.3.0/slp-workbench_0.3.0_aarch64-apple-darwin.app.tar.gz
```

### 待清理
此前失败的 workflow_dispatch 留下一个游离 draft `untagged-a7d3b33c010f54540654`，可在 GitHub Releases 页面删除。
本地下载的 CI 产物 `slp-workbench-macos/`（102 MB）、`gitleaks-results.sarif/` 为未跟踪临时文件，可删除。

---

## ⏳ E4 验收

### E4.1 OTA 升级
- [ ] 在 v0.2.6 应用内点击「检查更新」
- [ ] 成功检测到 v0.3.0
- [ ] 下载并安装成功
- [ ] Cmd+Q 冷启动后版本号显示 0.3.0

### E4.2 DMG 首启
- [ ] 下载 DMG 安装包
- [ ] 安装并启动 v0.3.0
- [ ] 4 个本地服务全部正常
- [ ] 新 UI 布局正确

### E4.3 新 UI 走查
- [ ] Sidebar 232px 宽度
- [ ] TopBar 48px 高度
- [ ] 深色墨绿配色（#0f2b29 / #173d3a）
- [ ] 服务状态紧凑显示（sidebar 底部 ● 4/4）
- [ ] 顶栏无更新按钮
- [ ] 4 个服务卡片已删除
- [ ] 概览/我的案件/任务中心/客户管理/文书模板库/设置页全部正常
- [ ] 案件工具未选案件时置灰

### E4.4 本机冒烟
- [ ] 创建新案件
- [ ] 上传材料
- [ ] 智能检索
- [ ] 研究摘要
- [ ] 合同审查
- [ ] 诉讼文书
- [ ] 任务中心
- [ ] 客户管理
- [ ] 文书模板库
- [ ] 设置页服务状态检查

---

## 📊 阶段 E 当前状态

| 任务 | 状态 |
|---|---|
| E1 全量回归 | ✅ pytest 全绿 + npm run build + lint |
| E2 版本号统一 v0.3.0 | ✅ 完成 |
| E3 发布 | ✅ tag + CI/CD + 4 资产 + OTA 端点已验证 |
| E4 验收 | ⏳ 待执行（需用户操作） |

---

## 📝 备注

1. **版本号更新**：已同步更新所有组件版本为 v0.3.0
2. **测试通过**：170 passed + 0 lint errors + build success
3. **待执行**：E3 发布和 E4 验收需要用户手动执行

---

**阶段 E 进度**：E1-E3 完成（v0.3.0 已发布，OTA 端点可用），E4 验收待执行  
**下一步**：在 0.2.6 里点「检查更新」验证 OTA 升级；或用 DMG 全新安装后走查新 UI