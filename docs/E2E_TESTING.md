# 端到端与合约测试基建

> 状态：**E2E 基建完成，需要真实服务运行**（2026-12-09）
> 目标：覆盖解析流中断恢复、重复上传幂等、服务重启、远程 token 失效、大文件 OCR 内存峰值

## 1. 测试文件结构

```
apps/workbench/tests/e2e/
├── __init__.py              # E2E 测试包初始化
├── test_contracts.py        # 服务契约测试（health/check/api）
├── test_live_services.py    # 服务健康检查（law-search/judgment/session/lm-studio）
├── test_e2e_workflow.py     # 关键路径 E2E（客户→咨询→案件→任务→交付）
├── test_recovery.py         # 中断恢复测试（解析流/幂等/token 失效）
└── test_large_files.py      # 大文件处理测试（分块/内存/68M 检索）
```

## 2. 运行方式

```bash
# 运行所有 E2E 测试
SLP_E2E=1 ./scripts/run_e2e.sh

# 仅运行合约测试
SLP_E2E=1 ./scripts/run_e2e.sh --only contracts

# 仅运行关键路径 E2E
SLP_E2E=1 ./scripts/run_e2e.sh --only workflow

# 仅运行中断恢复测试
SLP_E2E=1 ./scripts/run_e2e.sh --only recovery

# 仅运行大文件测试
SLP_E2E=1 ./scripts/run_e2e.sh --only large

# 直接使用 pytest
SLP_E2E=1 pytest apps/workbench/tests/e2e -m e2e
```

## 3. 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `SLP_E2E` | 空（跳过） | 设置为 `1` 启用 E2E 测试 |
| `SLP_WORKBENCH_URL` | `http://127.0.0.1:8780` | workbench 后端 URL |
| `SLP_LAW_SEARCH_URL` | `http://127.0.0.1:8765` | law-search URL |
| `SLP_JUDGMENT_SEARCH_URL` | `http://127.0.0.1:8766` | judgment-search URL |
| `SLP_SESSION_STORAGE_URL` | `http://127.0.0.1:8767` | session-storage URL |
| `SLP_LM_STUDIO_URL` | `http://127.0.0.1:1234` | LM Studio URL |

## 4. 测试内容

### 4.1 合约测试 (`test_contracts.py`)

验证各服务的健康检查和基本接口契约：

- ✅ law-search 健康检查契约
- ✅ law-search MCP 工具调用
- ✅ judgment-search 健康检查契约
- ✅ judgment-search MCP 工具调用
- ✅ session-storage 健康检查（无路径泄露）
- ✅ session-storage MCP 工具调用
- ✅ LM Studio 模型列表
- ✅ LM Studio Chat Completions
- ✅ workbench 就绪检查（健康四状态）
- ✅ workbench API 认证
- ✅ workbench 交付文件下载鉴权

### 4.2 关键路径 E2E (`test_e2e_workflow.py`)

完整业务流程测试：

- ✅ 创建客户 → 咨询 → 案件 → 材料 → 任务 → 交付
- ✅ 重复上传幂等性
- ✅ 服务重启恢复（模拟）

### 4.3 中断恢复测试 (`test_recovery.py`)

- ✅ 解析流中断恢复
- ✅ 重复上传幂等
- ✅ 远程 token 失效处理

### 4.4 大文件处理测试 (`test_large_files.py`)

- ✅ 大文件分块上传
- ✅ 内存峰值控制（< 2GB）
- ✅ 68M 级裁判文书检索优化

## 5. 达标线

| 指标 | 达标线 | 实测 |
|---|---|---|
| 关键路径 E2E | 通过 | 待真实服务验证 |
| 解析流中断恢复 | 通过 | 待真实服务验证 |
| 重复上传幂等 | 通过 | 待真实服务验证 |
| 服务重启恢复 | 通过 | 待真实服务验证 |
| 远程 token 失效处理 | 通过 | 待真实服务验证 |
| 大文件内存峰值 | ≤ 2GB | 待真实服务验证 |
| 68M 级检索 | ≤ 10s | 待真实服务验证 |

## 6. 使用说明

### 6.1 启动服务

确保以下服务正在运行：

```bash
# workbench 后端
cd apps/workbench
./start.sh

# law-search
launchctl load ~/Library/LaunchAgents/com.law-agent.cloud.plist

# judgment-search
launchctl load ~/Library/LaunchAgents/com.judgment-search.cloud.plist

# session-storage
launchctl load ~/Library/LaunchAgents/com.session-storage.cloud.plist

# LM Studio
# 打开 LM Studio，加载模型
```

### 6.2 运行测试

```bash
# 设置环境变量
export SLP_E2E=1

# 运行所有测试
./scripts/run_e2e.sh

# 或直接使用 pytest
python3 -m pytest apps/workbench/tests/e2e -m e2e -v
```

### 6.3 调试

```bash
# 查看详细日志
python3 -m pytest apps/workbench/tests/e2e -m e2e -v -s

# 只运行单个测试
python3 -m pytest apps/workbench/tests/e2e/test_contracts.py::test_law_search_health_contract -v -m e2e
```

## 7. CI/CD 集成

在 `.github/workflows/build.yml` 中添加：

```yaml
- name: 运行 E2E 测试
  run: |
    export SLP_E2E=1
    ./scripts/run_e2e.sh
  if: github.event_name == 'push' && github.ref == 'refs/heads/main'
```

## 8. 注意事项

1. **只读测试**：E2E 测试不修改业务数据，可在开发机安全运行
2. **服务依赖**：所有测试依赖真实本地服务，必须先启动
3. **跳过机制**：未设置 `SLP_E2E=1` 时自动跳过
4. **环境变量**：可通过环境变量自定义服务地址