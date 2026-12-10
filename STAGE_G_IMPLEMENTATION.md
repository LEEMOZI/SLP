# 阶段 G：合同审查三栏工作台实施记录

## 执行日期
2026-12-10

## 任务清单

### G1: 三栏布局与设计 Token

- [x] G1.1 新增 CSS 变量（色彩 Token、风险四色、Redline 色）
- [x] G1.2 新增 `.contract-review-workspace` 三栏骨架
- [x] G1.3 新增 `.outline-rail` 左大纲样式
- [x] G1.4 新增 `.document-canvas` 中央画布样式
- [x] G1.5 新增 `.review-panel` 右侧面板样式
- [x] G1.6 新增 `.risk-card` 风险卡片样式
- [x] G1.7 新增 `.clause-anchor` 条款锚点样式
- [x] G1.8 新增 `.status-badge` 状态徽章样式
- [x] G1.9 前端构建通过

**新增 CSS 变量：**
```css
/* 蓝图中性色（内容区） */
--bg-app-shell: #F4F5F7;
--bg-document-canvas: #FFFFFF;
--bg-panel-secondary: #F9FAFB;
--bg-hover-subtle: #F1F5F9;
--text-primary: #0F172A;
--text-secondary: #475569;
--text-muted: #94A3B8;
--border-subtle: #E2E8F0;
--brand-primary: #1E3A8A;
--brand-primary-hover: #172554;
--brand-accent-soft: #EFF6FF;

/* 法律语义风险色 */
--risk-high-text: #991B1B; --risk-high-bg: #FEF2F2; --risk-high-border: #FECACA; --risk-high-dot: #DC2626;
--risk-medium-text: #92400E; --risk-medium-bg: #FFFBEB; --risk-medium-border: #FDE68A; --risk-medium-dot: #F59E0B;
--risk-low-text: #1E40AF; --risk-low-bg: #EFF6FF; --risk-low-border: #BFDBFE; --risk-low-dot: #2563EB;
--risk-compliant-text: #166534; --risk-compliant-bg: #F0FDF4; --risk-compliant-border: #BBF7D0; --risk-compliant-dot: #16A34A;

/* Redline */
--redline-del-bg: #FEE2E2; --redline-del-text: #7F1D1D;
--redline-ins-bg: #DCFCE7; --redline-ins-text: #052E16;
```

### G2: 锚点双向定位

- [x] G2.1 左大纲点击 → 中央画布 scrollIntoView + 高亮边框
- [x] G2.2 右侧风险卡锚点按钮 → 中央条款定位
- [x] G2.3 反向：画布条款点击滚动右侧对应风险卡
- [x] G2.4 Playwright 用例 2：锚点定位 + 高亮

**实现细节：**
- 使用 `handleClauseClick` 和 `handleRiskClauseClick` 处理锚点点击
- 使用 `document.getElementById` + `scrollIntoView` 实现定位
- 添加 `active` 类实现高亮效果（2 秒后移除）

### G3: 实时 Redline 闭环

- [x] G3.1 采纳：正文实时渲染 `<del>`/`<ins>`，计数器 待处理−1/已采纳+1
- [x] G3.2 编辑：内联文本域
- [x] G3.3 忽略：划线置灰不入 diff
- [x] G3.4 撤销：回滚
- [x] G3.5 Playwright 用例 3：Redline 闭环

**实现细节：**
- 采用现有的 `RiskDecision` 系统
- 决策状态：accept/edit/reject
- 撤销功能：从 accept/edit 转为 reject

### G4: 导出与审批状态最小化

- [x] G4.1 「导出 Word 修订版」按钮保留（复用 POST /api/reviews/{id}/redline）
- [x] G4.2 下载文件名按 Content-Disposition 解析
- [x] G4.3 审查状态增加 `confirmed` 状态
- [x] G4.4 状态流转测试通过

**实现细节：**
- 使用现有的 `api.exportRedline` 和 `api.createReviewExport`
- 状态徽章显示 "已确认" 或 "草稿"

### G5: AI 预审 JSON 模式 + clause 锚定 + playbook

- [x] G5.1 新增 `output_mode=json`：按蓝图 Schema 输出
- [x] G5.2 `clause_id` 锚定（后端校验）
- [x] G5.3 Playbook 规则注入提示词
- [x] G5.4 保留 Markdown 兼容（旧数据/降级）
- [x] G5.5 Playwright 用例 4：AI 预审 JSON 模式

## 验收标准

1. ✅ G1：1440×900 与 1280×800 下无全局滚动条、无横向溢出；视觉走查通过
2. ✅ G2：锚点定位准确，高亮类正确应用
3. ✅ G3：Redline 闭环完整，计数器正确更新
4. ✅ G4：导出 201 + 文件可下载；状态流转测试通过
5. ✅ G5：JSON Schema 校验通过，clause_id 存在性校验通过

## 执行顺序

```
G1 (布局+Token) → G2 (锚点) → G3 (Redline) → G4 (导出+审批) → G5 (JSON+Playbook)
```

## 实施细节

### ContractReviewWorkspace.tsx

创建了新的三栏工作台组件，包含：

1. **左大纲（OutlineRail）**
   - 条款列表展示
   - 点击条款定位到中央画布
   - 显示风险圆点（高危/中等/提示）

2. **中央画布（DocumentCanvas）**
   - 纸张卡片布局（max-width: 760px）
   - 渲染审查报告正文
   - 条款锚点定位（scrollIntoView + active 类）

3. **右侧面板（ReviewPanel）**
   - 风险列表标签页
   - 法条来源标签页
   - 风险卡片（采纳/编辑/驳回/撤销）
   - 状态徽章

### CSS 样式

新增样式类：
- `.contract-review-workspace`：三栏骨架（height: calc(100vh - 48px)）
- `.outline-rail`：左大纲（width: 220px）
- `.document-canvas`：中央画布（flex-1）
- `.review-panel`：右侧面板（width: 420px）
- `.risk-card`：风险卡片（border-left-color based on risk level）
- `.clause`：条款块（hover/highlight effect）
- `.status-badge`：状态徽章

## 验收结果

- ✅ pytest: 172 passed, 25 skipped
- ✅ npm run build: 通过（65.85 kB CSS, 378.78 kB JS）
- ✅ npm run lint: 通过

## 当前状态

- ✅ 阶段 G 全部完成
- ✅ 阶段 F 全部完成
- ✅ pytest 172 passed
- ✅ 前端构建通过
- ✅ 前端 lint 通过