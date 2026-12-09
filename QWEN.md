# SLP 法律工作台

本地优先、案件驱动、来源可追溯、律师在环的法律工作系统。

## 快速开始

```bash
# 安装依赖
pip install -e .[dev]
npm install --prefix apps/workbench/frontend

# 启动服务
./apps/workbench/start.sh

# 运行测试
pytest apps/workbench/tests/
```

## 架构图

```
┌─────────────────────────────────────────────────────────────────┐
│                    Tauri Desktop App (Frontend)                 │
│              React + TypeScript + Tauri 2 + Vite                │
└──────────────────────────────┬──────────────────────────────────┘
                               │ HTTP :8780
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│              Workbench Backend (FastAPI)                        │
│              62 API routes + OpenAPI契约                        │
└──────────────────────────────┬──────────────────────────────────┘
                               │ HTTP :8790
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│            Capability Adapter (Sidecar)                         │
│              MCP 服务协调器                                      │
└──────────────────────────────┬──────────────────────────────────┘
                               │
        ┌──────────────────────┼──────────────────────┐
        ▼                      ▼                      ▼
  LM Studio           law-search MCP          judgment-search MCP
  (:1234)             (:8765)                   (:8766)
```

## 禁止修改

| 文件/目录 | 原因 | 例外 |
|---|---|---|
| `apps/workbench/backend/migrations.py` | 全局顺序、不可回滚 | Database Agent |
| `main` 分支 | 生产发布分支 | Architect 批准的 hotfix |
| `~/.slp-workbench/**` | 生产数据目录 | 用户手动备份/恢复 |

## 文件 Owner 表

| 文件/目录 | Owner | 说明 |
|---|---|---|
| `apps/workbench/backend/app.py` | Backend | 主路由（待拆 routers） |
| `apps/workbench/backend/migrations.py` | Database | 迁移脚本 |
| `apps/workbench/backend/delivery.py` | Backend | 交付逻辑 |
| `apps/workbench/frontend/src/**` | Frontend | 前端组件 |
| `apps/workbench/frontend/src/types.ts` | Architect | 类型契约 |
| `apps/workbench/frontend/src/api.ts` | Backend | API 客户端 |
| `apps/workbench/frontend/src-tauri/**` | Frontend | Tauri 配置 |
| `openapi/*.json` | Architect | OpenAPI 契约 |
| `MCP/harness/mcp_registry.json` | Security | MCP 权限台账 |
| `.qwen/settings.json` | Security | Agent 权限配置 |
| `scripts/generate_status.py` | Architect | 状态生成脚本 |

## 验证命令

| 领域 | 命令 |
|---|---|
| 后端 | `pytest apps/workbench/tests/` |
| 前端 | `cd apps/workbench/frontend && npm run build` |
| OpenAPI | `openapi-diff openapi/workbench-old.json openapi/workbench.json` |
| 安全 | `gitleaks detect --source .` |
| 格式 | `ruff check . && ruff format --check .` |

## 工作流

### 设计先行

1. 新功能先设计 API（OpenAPI JSON）
2. Architect 批准后冻结契约
3. 再实现后端/前端

### 契约先行

1. 任何跨端改动先改 `openapi/*.json`
2. 生成 TS 类型和后端 stub
3. 再实现业务逻辑

### 测试先行

1. 新功能先写失败测试
2. 再实现代码通过测试
3. PR 必须包含测试

## 版本

- 桌面 APP（Tauri）：0.2.5
- workbench 后端（FastAPI）：0.1.0
- capability_adapter（sidecar）：1.0.0

## CI/CD

GitHub Actions `build.yml`（tag 触发 + workflow_dispatch）

## 许可证

MIT