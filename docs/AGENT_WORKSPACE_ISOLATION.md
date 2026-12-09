# SLP 多 Agent 工作区隔离配置

## 目录

1. [概述](#概述)
2. [工作区隔离方案](#工作区隔离方案)
3. [配置步骤](#配置步骤)
4. [角色到 Agent 的映射](#角色到-agent-的映射)
5. [共享令牌配置](#共享令牌配置)
6. [CI/CD 配置](#ci-cd-配置)

---

## 概述

SLP 使用多个 Agent 并行开发，需要工作区隔离以避免冲突。

### 隔离原则
- 每个 Agent 使用独立的 git worktree
- Agent 仅能写入自己 owner 的文件
- 跨边界需 Architect 批准
- 共享文件使用令牌机制

---

## 工作区隔离方案

### 方案 A: Git Worktree（推荐）

每个 Agent 使用独立的 git worktree：

```
/Users/simon/Documents/1-SLP/              # 主工作区（开发）
├── .qwen/worktrees/                       # Agent 工作区
│   ├── architect/                         # Architect Agent
│   ├── backend/                           # Backend Agent
│   ├── frontend/                          # Frontend Agent
│   ├── database/                          # Database Agent
│   ├── qa/                                # QA Agent
│   └── security/                          # Security Agent
```

### 方案 B: 独立仓库克隆

每个 Agent 使用独立的仓库克隆：

```
/Users/simon/agent-architect/
/Users/simon/agent-backend/
/Users/simon/agent-frontend/
...
```

### 推荐方案

**方案 A (Git Worktree)**，因为：
- 共享同一个仓库，节省磁盘空间
- 同步方便，只需一次 fetch
- 分支管理统一

---

## 配置步骤

### 1. 创建 Agent 工作区

```bash
cd /Users/simon/Documents/1-SLP

# 创建 Architect 工作区
git worktree add .qwen/worktrees/architect main
git -C .qwen/worktrees/architect config user.name "Architect Agent"
git -C .qwen/worktrees/architect config user.email "architect@slp.local"

# 创建 Backend 工作区
git worktree add .qwen/worktrees/backend main
git -C .qwen/worktrees/backend config user.name "Backend Agent"
git -C .qwen/worktrees/backend config user.email "backend@slp.local"

# 创建 Frontend 工作区
git worktree add .qwen/worktrees/frontend main
git -C .qwen/worktrees/frontend config user.name "Frontend Agent"
git -C .qwen/worktrees/frontend config user.email "frontend@slp.local"

# 创建 Database 工作区
git worktree add .qwen/worktrees/database main
git -C .qwen/worktrees/database config user.name "Database Agent"
git -C .qwen/worktrees/database config user.email "database@slp.local"

# 创建 QA 工作区
git worktree add .qwen/worktrees/qa main
git -C .qwen/worktrees/qa config user.name "QA Agent"
git -C .qwen/worktrees/qa config user.email "qa@slp.local"

# 创建 Security 工作区
git worktree add .qwen/worktrees/security main
git -C .qwen/worktrees/security config user.name "Security Agent"
git -C .qwen/worktrees/security config user.email "security@slp.local"
```

### 2. 配置每个 Agent 的权限

每个 Agent 的 `.qwen/settings.json` 应限制其权限：

**Architect Agent**:
- 可写: `docs/**`, `openapi/*.json`, `QWEN.md`
- 禁止: 直接改业务代码

**Backend Agent**:
- 可写: `apps/workbench/backend/**`, `apps/capability_adapter/**`
- 禁止: `apps/workbench/backend/migrations.py`

**Frontend Agent**:
- 可写: `apps/workbench/frontend/src/**`
- 禁止: 改后端返回结构

**Database Agent**:
- 可写: `apps/workbench/backend/migrations.py`, `cases.py`
- 禁止: 改业务查询逻辑

**QA Agent**:
- 可写: `apps/**/tests/**`, `.github/workflows/test.yml`
- 禁止: 为了让测试变绿而改实现

**Security Agent**:
- 可写: `MCP/harness/mcp_registry.json`, `capabilities/default.json`
- 禁止: 直接改业务逻辑

### 3. 创建六角色提示词

每个 Agent 应有对应的提示词：

**Architect Agent**:
- 负责架构决策、OpenAPI 契约、模块边界
- 可写文件白名单
- 禁止直接改业务代码

**Backend Agent**:
- 负责后端开发、Sidecar 能力、异步化
- 必须跑 pytest
- 禁止改 migrations.py

**Frontend Agent**:
- 负责 React + Tauri 开发
- 必须跑 tsc + build
- 禁止改后端返回结构

**Database Agent**:
- 负责数据库迁移、FK、索引
- 必须跑数据库测试
- 禁止改业务查询逻辑

**QA Agent**:
- 负责测试、CI/CD
- 先写失败测试
- 禁止为了让测试变绿而改实现

**Security Agent**:
- 负责安全、令牌、权限
- 必须跑 gitleaks
- 禁止直接改业务逻辑

### 4. 配置共享令牌

创建共享令牌文件：

```bash
# 创建令牌目录
mkdir -p ~/.slp/tokens
chmod 700 ~/.slp/tokens

# 创建共享令牌
python3 -c "import secrets; print(secrets.token_hex(32))" > ~/.slp/tokens/shared.token
chmod 600 ~/.slp/tokens/shared.token
```

### 5. 配置 CI/CD

在 `.github/workflows/build.yml` 中：

```yaml
jobs:
  test-backend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run backend tests
        run: pytest apps/workbench/tests/

  test-frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run frontend build
        run: cd apps/workbench/frontend && npm run build

  security-scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run gitleaks
        run: gitleaks detect --source .
```

---

## 角色到 Agent 的映射

| Role | Qwen Code 形态 | 关键约束 |
|---|---|---|
| Architect | 只读子代理 + 主会话决策 | 禁用写工具；输出 ADR/评审 |
| Backend | 独立 worktree 会话 | 仅写后端路径；必须跑 pytest |
| Frontend | 独立 worktree 会话 | 仅写前端；必须 tsc+build |
| Database | 串行会话（全局锁） | 同一时间只允许一个 |
| QA | 只写 tests/CI | 先写失败测试 |
| Security | 只读审计 + 配置写 | 不碰业务逻辑 |

---

## 共享令牌配置

### 令牌文件

```
~/.slp/tokens/
├── shared.token           # 共享令牌
├── law-search.token       # law-search 服务令牌
├── judgment-search.token  # judgment-search 服务令牌
└── session-storage.token  # session-storage 服务令牌
```

### 令牌使用

每个 Agent 读取共享令牌：

```bash
# 读取令牌
SLP_MCP_TOKEN=$(cat ~/.slp/tokens/shared.token)
export SLP_MCP_TOKEN
```

### 令牌轮换

```bash
# 生成新令牌
python3 -c "import secrets; print(secrets.token_hex(32))" > ~/.slp/tokens/shared.token

# 重载服务
launchctl kickstart -k gui/501/com.law-agent.cloud
launchctl kickstart -k gui/501/com.judgment-search.cloud
launchctl kickstart -k gui/501/com.session-storage.cloud
```

---

## CI/CD 配置

### 测试门禁

```yaml
# .github/workflows/test.yml
name: Test

on: [pull_request, push]

jobs:
  test-backend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run backend tests
        run: pytest apps/workbench/tests/ -q

  test-frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run frontend build
        run: cd apps/workbench/frontend && npm run build

  security-scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run gitleaks
        run: gitleaks detect --source .
```

### 构建门禁

```yaml
# .github/workflows/build.yml
name: Build & Release

on:
  push:
    tags:
      - "v*"

jobs:
  build:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run tests
        run: pytest apps/workbench/tests/ -q
      - name: Run frontend build
        run: cd apps/workbench/frontend && npm run build
      - name: Build Tauri app
        run: npx tauri build --bundles app
```

---

## 验证命令

```bash
# 检查 worktree
git worktree list

# 进入 Agent 工作区
cd .qwen/worktrees/backend

# 检查 Agent 权限
cat .qwen/settings.json

# 运行 Agent 专属测试
cd apps/workbench/tests && pytest test_backend*.py -q
```

---

## 最佳实践

1. **小 PR**: 每个 PR ≤ 400 行 diff
2. **先测试**: 新功能先写失败测试
3. **验证命令**: PR 必须附验证命令和输出
4. **红灯即停**: CI 失败不得合并
5. **每日同步**: 每日 sync 主分支