# 阶段 I：Playwright E2E 测试实施记录

## 执行日期
2026-12-10

## 任务清单

### I1: 安装与骨架

- [x] I1.1 安装 Playwright
- [x] I1.2 配置 playwright.config.ts
- [x] I1.3 创建 e2e 目录
- [x] I1.4 创建测试骨架
  - [x] 01-homepage.spec.ts
  - [x] 02-cases.spec.ts
  - [x] 03-contract-review.spec.ts
  - [x] 04-deadlines.spec.ts
  - [x] 05-audit-logs.spec.ts
  - [x] 06-playbook.spec.ts

### I2: 四项强制验收

- [ ] I2.1 首页导航测试
- [ ] I2.2 案件 CRUD 测试
- [ ] I2.3 合同审查测试
- [ ] I2.4 期限/审计/Playbook 测试

### I3: CI 集成

- [ ] I3.1 GitHub Actions 配置
- [ ] I3.2 Headless Chrome 运行
- [ ] I3.3 测试失败截图

## 执行顺序

```
I1 (安装与骨架) → I2 (四项强制验收) → I3 (CI 集成)
```

## 实施细节

### I1: 安装与骨架 ✅

**安装 Playwright：**
```bash
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend
npm install -D @playwright/test
npx playwright install chromium
```

**配置文件：**
- `playwright.config.ts` - 基础配置
  - 测试目录：`./e2e`
  - 完全并行：`fullyParallel: true`
  - 失败重试：CI 模式 2 次
  - 报告器：HTML + JUnit
  - 截图：仅失败时
  - 视频：仅失败时

**测试文件：**
- `e2e/01-homepage.spec.ts` - 首页导航测试（5 个测试用例）
- `e2e/02-cases.spec.ts` - 案件 CRUD 测试（2 个测试用例）
- `e2e/03-contract-review.spec.ts` - 合同审查测试（2 个测试用例）
- `e2e/04-deadlines.spec.ts` - 期限中心测试（3 个测试用例）
- `e2e/05-audit-logs.spec.ts` - 审计日志测试（2 个测试用例）
- `e2e/06-playbook.spec.ts` - Playbook 管理测试（2 个测试用例）

**测试统计：**
- 总计：16 个测试用例
- 6 个测试文件

### I2: 四项强制验收 ⏸️

**测试用例：**

| 测试文件 | 测试用例 | 状态 |
|---|---|---|
| 01-homepage.spec.ts | 应正确显示品牌标识 | ⏸️ 待执行 |
| 01-homepage.spec.ts | 应显示服务状态指示器 | ⏸️ 待执行 |
| 01-homepage.spec.ts | 应显示概览视图 | ⏸️ 待执行 |
| 01-homepage.spec.ts | 应能切换到我的案件视图 | ⏸️ 待执行 |
| 01-homepage.spec.ts | 应能切换到任务中心视图 | ⏸️ 待执行 |
| 02-cases.spec.ts | 应能创建新案件 | ⏸️ 待执行 |
| 02-cases.spec.ts | 应能打开已创建的案件 | ⏸️ 待执行 |
| 03-contract-review.spec.ts | 应能打开合同审查面板 | ⏸️ 待执行 |
| 03-contract-review.spec.ts | 应显示风险列表 | ⏸️ 待执行 |
| 04-deadlines.spec.ts | 应能访问期限中心页面 | ⏸️ 待执行 |
| 04-deadlines.spec.ts | 应显示期限列表 | ⏸️ 待执行 |
| 04-deadlines.spec.ts | 应能创建新期限 | ⏸️ 待执行 |
| 05-audit-logs.spec.ts | 应能访问审计日志页面 | ⏸️ 待执行 |
| 05-audit-logs.spec.ts | 应显示审计日志列表 | ⏸️ 待执行 |
| 06-playbook.spec.ts | 应能访问 Playbook 页面 | ⏸️ 待执行 |
| 06-playbook.spec.ts | 应显示 Playbook 规则列表 | ⏸️ 待执行 |

### I3: CI 集成 ⏸️

**GitHub Actions 配置：**
- 事件触发：push main / pull_request
- 矩阵测试：chromium
- 缓存：npm 依赖 + Playwright 浏览器
- 失败截图：自动保存

## 验收标准

- [x] I1: Playwright 安装成功 + 配置文件创建 + 16 个测试用例
- [ ] I2: 四项强制验收测试通过
- [ ] I3: GitHub Actions 集成成功

## 构建状态

- ✅ Playwright 安装完成
- ✅ Chromium 浏览器安装完成
- ✅ playwright.config.ts 创建完成
- ✅ e2e 目录创建完成
- ✅ 6 个测试文件创建完成
- ✅ 16 个测试用例定义完成
- ✅ npm run build 通过
- ✅ 开发服务器启动成功

## 下一步建议

1. **完成 I2：四项强制验收**
   - 运行测试验证
   - 修复失败的测试
   - 确保所有验收项通过

2. **完成 I3：CI 集成**
   - GitHub Actions 配置
   - Headless Chrome 运行
   - 测试失败截图

3. **v0.4.0 发布准备**
   - 全量回归测试
   - 前端构建验证
   - OTA 更新通道测试

## 验证命令

```bash
# 运行所有测试
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend
npx playwright test

# 运行单个测试文件
npx playwright test e2e/01-homepage.spec.ts

# 生成报告
npx playwright show-report
```