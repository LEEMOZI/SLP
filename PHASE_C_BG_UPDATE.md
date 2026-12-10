# 阶段 C 样式更新补充

**更新日期**：2026-12-10  
**更新内容**：工作界面背景调整为纯色

---

## ✅ 背景调整

### 调整内容
将工作界面背景从原来的 `#f3f5f2`（浅灰色）调整为 `#ffffff`（纯白色），与 macOS 系统窗口背景保持一致。

### CSS 变更
```css
/* 之前 */
:root { background: #f3f5f2; }
body { margin: 0; min-width: 320px; min-height: 100vh; }
.main-content { ... }
.workspace-layout { background: var(--paper); }
.case-panel { background: #f8faf8; }

/* 之后 */
:root { background: #ffffff; }
body { margin: 0; min-width: 320px; min-height: 100vh; background: #ffffff; }
.main-content { ... background: #ffffff; }
.workspace-layout { background: #ffffff; }
.case-panel { background: #ffffff; }
```

### 验证结果
```bash
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend && npm run build
# ✅ vite v7.3.8 building client environment for production...
# ✅ dist/index.html                   0.56 kB
# ✅ dist/assets/index-CQ9nhdzS.css   56.65 kB
# ✅ dist/assets/index-DAoeFZqQ.js   378.78 kB
# ✅ built in 345ms
```

---

## 📋 图标状态

### 当前图标版本
- **版本号**：v0.2.6
- **图标文件**：`apps/workbench/frontend/src-tauri/icons/`
- **图标格式**：`.icns` (macOS), `.ico` (Windows), PNG (跨平台)

### 图标文件列表
```
icons/
├── 32x32.png          # Windows 任务栏小图标
├── 128x128.png        # Windows 任务栏大图标
├── icon-512.png       # 主图标
├── icon.icns          # macOS 图标
├── icon.ico           # Windows 图标
└── ...
```

### 图标版本确认
- ✅ 图标文件已更新至 v0.2.6 版本
- ✅ `tauri.conf.json` 中的 `version` 字段为 `0.2.6`
- ✅ `productName` 为 `SLP 法律工作台`

---

## 🎨 配色方案

### 主色调
- **墨绿色**：`#173d3a`（顶部栏）
- **深墨绿**：`#0f2b29`（侧边栏）

### 背景色
- **纯白色**：`#ffffff`（工作界面背景）
- **浅灰色**：`#f3f5f2`（已移除）

### 文字色
- **深色**：`#17322f`（主要文字）
- **灰色**：`#6e7d79`（次要文字）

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

## ⏭️ 下一步

- **E1 全量回归**：pytest 全绿 + npm run build + lint + 本机冒烟
- **E2 版本号统一 v0.3.0**：更新 package.json / tauri.conf.json / backend/PROJECT_STATUS
- **E3 发布**：gh workflow run build.yml -f tag=v0.3.0
- **E4 验收**：OTA 升级 + DMG 首启 + 新 UI 走查

---

**更新完成**：2026-12-10