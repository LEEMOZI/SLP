# SLP 法律工作台开发者文档

> 本地优先、案件驱动、来源可追溯、律师在环的法律工作系统。

## 目录

1. [开发环境](#开发环境)
2. [项目结构](#项目结构)
3. [本地开发](#本地开发)
4. [API 文档](#api-文档)
5. [测试](#测试)
6. [构建发布](#构建发布)
7. [贡献指南](#贡献指南)

---

## 开发环境

### 系统要求

- macOS 13+ (Apple Silicon)
- Python 3.11+
- Node.js 20+
- npm 10+
- Rust 1.74+ (仅构建时需要)

### 安装依赖

```bash
# 安装 Python 依赖
cd /Users/simon/Documents/1-SLP
python3 -m venv venv
source venv/bin/activate
pip install -e .[dev]

# 安装前端依赖
cd apps/workbench/frontend
npm install
```

### 安装开发工具

```bash
# 安装 rust-toolchain
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# 安装 tauri CLI
npm install -g @tauri-apps/cli
```

---

## 项目结构

```
/Users/simon/Documents/1-SLP/
├── apps/
│   ├── workbench/              # 工作台后端 + 前端
│   │   ├── backend/            # FastAPI 后端
│   │   │   ├── app.py          # 主应用
│   │   │   ├── routers/        # 路由拆分
│   │   │   ├── models.py       # 数据模型
│   │   │   ├── migrations.py   # 数据库迁移
│   │   │   └── tests/          # 测试
│   │   └── frontend/           # React + Tauri 前端
│   │       ├── src/
│   │       └── src-tauri/      # Tauri 配置
│   └── capability_adapter/     # Sidecar 能力适配器
├── MCP/                        # MCP 服务
│   ├── law-search/             # 法律检索服务
│   ├── judgment-search/        # 类案检索服务
│   └── session-storage/        # 会话存储服务
├── scripts/                    # 构建和部署脚本
├── docs/                       # 文档
├── openapi/                    # OpenAPI 契约
├── apps/workbench/frontend/src-tauri/
│   └── capabilities/           # Tauri 权限配置
├── pyproject.toml              # Python 项目配置
├── package.json                # Node.js 项目配置
└── tauri.conf.json             # Tauri 配置
```

---

## 本地开发

### 启动后端

```bash
cd /Users/simon/Documents/1-SLP
source venv/bin/activate
uvicorn apps.workbench.backend.app:app --host 127.0.0.1 --port 8780 --reload
```

后端会自动应用数据库迁移并重载代码。

### 启动前端

```bash
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend
npm run dev
```

前端会自动热重载。

### 启动 Sidecar

```bash
cd /Users/simon/Documents/1-SLP
source venv/bin/activate
uvicorn apps.capability_adapter.app:app --host 127.0.0.1 --port 8790 --reload
```

### 启动 MCP 服务

```bash
# 法律检索服务
cd /Users/simon/Documents/1-SLP
source venv/bin/activate
python MCP/law-search/server.py --transport http --host 0.0.0.0 --port 8765

# 类案检索服务
python MCP/judgment-search/server.py --transport http --host 0.0.0.0 --port 8766

# 会话存储服务
python MCP/session-storage/cloud_server.py --transport http --host 0.0.0.0 --port 8767
```

---

## API 文档

### 访问 OpenAPI 文档

启动后端后访问：
- Swagger UI: http://127.0.0.1:8780/docs
- ReDoc: http://127.0.0.1:8780/redoc

### 健康检查

```bash
# 后端健康
curl http://127.0.0.1:8780/api/readiness

# MCP 服务健康
curl http://127.0.0.1:8765/health
curl http://127.0.0.1:8766/health
curl http://127.0.0.1:8767/health
```

---

## 测试

### 运行所有测试

```bash
cd /Users/simon/Documents/1-SLP
./venv/bin/python -m pytest apps/workbench/tests/ apps/capability_adapter/tests/ -v
```

### 运行特定测试

```bash
# 运行 E2E 测试
./venv/bin/python -m pytest apps/workbench/tests/test_e2e_workflow.py -v

# 运行模板导出测试
./venv/bin/python -m pytest apps/workbench/tests/test_template_exports.py -v

# 运行安全测试
./venv/bin/python -m pytest apps/workbench/tests/test_security.py -v
```

### 运行覆盖率报告

```bash
./venv/bin/python -m pytest apps/workbench/tests/ --cov=backend --cov-report=term-missing
```

---

## 构建发布

### 构建桌面应用

```bash
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend
npm run build
```

### 生成 DMG 安装包

```bash
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend
npx tauri build --bundles app
```

### 生成 Sidecar

```bash
cd /Users/simon/Documents/1-SLP
source venv/bin/activate
pyinstaller apps/workbench/scripts/slp_sidecar_entry.py --onefile
```

### 生成 Workbench

```bash
cd /Users/simon/Documents/1-SLP
source venv/bin/activate
pyinstaller apps/workbench/scripts/slp_workbench_entry.py --onefile
```

---

## 贡献指南

### 代码规范

```bash
# 格式化
ruff format .

# 检查
ruff check .

# 类型检查
mypy apps/
```

### 提交规范

```
feat: 新增功能
fix: 修复 bug
docs: 文档更新
test: 测试相关
refactor: 重构
ci: CI/CD 相关
perf: 性能优化
style: 代码格式
chore: 构建过程或辅助工具变动
```

### PR 模板

```
## 描述
[简要描述 PR 内容]

## 相关 Issue
[相关 Issue 编号]

## 变更内容
- [ ] 新增功能
- [ ] 修复 bug
- [ ] 文档更新
- [ ] 测试补充

## 验证
- [ ] 单元测试通过
- [ ] E2E 测试通过
- [ ] 本地构建成功

## 注意事项
[其他需要说明的事项]
```

---

## 常见问题

### Q1: 启动报错 "Module not found"？

A: 运行 `pip install -e .[dev]` 确保所有依赖安装。

### Q2: 数据库迁移失败？

A: 运行 `./venv/bin/python -m apps.workbench.backend.migrations` 查看详细错误。

### Q3: 前端构建失败？

A: 检查 Node.js 版本是否为 20+，运行 `npm ci` 清理依赖。

### Q4: 如何重置开发环境？

A: 删除 `~/.slp-workbench/dev/` 目录，重新启动应用。

---

## 技术栈

- **前端**: React + TypeScript + Tauri 2 + Vite
- **后端**: FastAPI + SQLite + Pydantic
- **打包**: PyInstaller + Tauri
- **测试**: pytest
- **代码质量**: ruff + mypy + prettier

---

## 相关文档

- [用户手册](./USER_GUIDE.md)
- [开发规划](../../DEVELOPMENT_PLAN.md)
- [项目状态](../../PROJECT_STATUS.md)
- [OpenAPI 契约](../../openapi/)