# SLP 法律工作台

[![CI](https://github.com/LEEMOZI/SLP/actions/workflows/build.yml/badge.svg)](https://github.com/LEEMOZI/SLP/actions/workflows/build.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

本地优先、案件驱动、来源可追溯、律师在环的法律工作系统。

## 功能

- 📄 **材料解析**：PDF/DOCX/XLSX 等格式解析，支持 OCR
- 🔍 **法律检索**：本地 ChromaDB + BGE 模型 + 裁判文书库（267GB）
- 📝 **文书生成**：起诉状/答辩状/上诉状等诉讼文书
- 🔍 **合同审查**：风险点识别与建议
- 📋 **交付管理**：Docx 导出 + 修订痕迹 + 案件关联

## 架构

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

## 开发

- `./apps/workbench/start.sh [workbench|frontend|sidecar|all]` - 启动服务
- `pytest apps/workbench/tests/` - 运行后端测试
- `cd apps/workbench/frontend && npm run build` - 构建前端
- `ruff check .` - Lint 检查
- `ruff format .` - 格式化

## 版本

- 桌面 APP（Tauri）：0.2.5
- workbench 后端（FastAPI）：0.1.0
- capability_adapter（sidecar）：1.0.0

## CI/CD

GitHub Actions `build.yml`（tag 触发 + workflow_dispatch）

## 许可证

MIT