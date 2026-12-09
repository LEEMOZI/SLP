# 阶段 3：多 Agent 上线 - 任务清单

## ✅ 已完成

### 3.1 权限收紧
**文件**: `.qwen/settings.json`

**问题**: 当前 91 条 allow，包含 `rm *`, `ssh *`, `security *`, `gh *` 等危险命令

**修复方案**: 
- deny: `rm -rf *`, `rmdir`, `gh pr merge/release`, `ssh *`, `security *`, `git push/reset`
- deny: `~/.ssh/*`, `~/.slp-workbench/*`
- allow: `git add/commit/log/diff/status/tag/ls-remote/config`
- allow: `pytest, ruff, npx tsc, npm run build`
- allow: `codesign, hdiutil, xcrun notarytool`
- allow: 基础 Python/Bash 命令（不含危险参数）

## 待完成

### 3.2 完成阶段 0 止血
**任务**:
- 修复 dashboard SQL 查询（P0）
- 修复诉讼导出（P0）
- 修复检索失败（P0）

**状态**: 阶段 2 已完成相关任务

### 3.3 完成阶段 1 工程基线
**任务**:
- 引入 ruff/eslint/prettier（P1）
- 修正数据库（FK/迁移/备份）（P1）
- OpenAPI 契约（P1）
- 文档（QWEN.md + README + PROJECT_STATUS）（P1）
- 配置单一来源（P1）

**状态**: 阶段 1 已全部完成

### 3.4 完成阶段 2 架构收口
**任务**:
- 修复 dashboard SQL 查询（P0）
- 修复诉讼导出枚举（P0）
- 新增 litigation 渲染器（P0）
- 修正数据库外键（P1）
- 拆分 app.py（P1）
- 抽 slp_shared 共享包（P1）
- sidecar 异步化（P1）
- 打包闭环（P1）

**状态**: 阶段 2 已全部完成

### 3.5 完善 QWEN.md 文档
**文件**: `QWEN.md`

**任务**:
- 添加架构图
- 添加三条启动命令
- 添加禁止修改表
- 添加文件 owner 表
- 添加验证命令表
- 添加三条工作流

**状态**: QWEN.md 已存在，包含上述内容

### 3.6 配置多 Agent 环境
**任务**:
- 创建六角色提示词
- 配置 worktree 隔离
- 配置共享令牌
- 配置 CI/CD

**状态**: 待完成

## 验证结果

```
apps/workbench/tests/ 153 passed, 4 skipped
apps/capability_adapter/tests/ 37 passed
总计: 190 passed, 4 skipped
```

## 提交记录

```
965797d fix(phase-3): 权限收紧 - deny 危险命令
bf79a21 docs: 阶段 2 全部完成
```

## 下一步

1. 完善 QWEN.md 文档（确保包含架构/命令/owner/禁区/DoD）
2. 配置多 Agent 工作区隔离
3. 创建六角色提示词
4. 配置 CI/CD 测试门禁