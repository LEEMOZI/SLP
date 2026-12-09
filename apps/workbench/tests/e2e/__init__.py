"""R3 端到端与合约测试基建：关键路径 E2E + 中断恢复测试。

用法：
  # 关键路径 E2E 测试（完整流程）
  pytest apps/workbench/tests/e2e/test_e2e_workflow.py -v -m e2e

  # 中断恢复测试
  pytest apps/workbench/tests/e2e/test_recovery.py -v -m e2e

  # 大文件处理测试
  pytest apps/workbench/tests/e2e/test_large_files.py -v -m e2e

  # 合约测试（服务契约）
  pytest apps/workbench/tests/e2e/test_contracts.py -v -m e2e

环境变量：
  SLP_E2E=1              # 启用 E2E 测试（默认跳过）
  SLP_WORKBENCH_URL      # workbench 后端 URL（默认 http://127.0.0.1:8780）
  SLP_LAW_SEARCH_URL     # law-search URL（默认 http://127.0.0.1:8765）
  SLP_JUDGMENT_SEARCH_URL # judgment-search URL（默认 http://127.0.0.1:8766）
  SLP_SESSION_STORAGE_URL # session-storage URL（默认 http://127.0.0.1:8767）
  SLP_LM_STUDIO_URL      # LM Studio URL（默认 http://127.0.0.1:1234）
"""

import os

import pytest

# 全局标记：E2E 测试需要真实服务
pytestmark = [
    pytest.mark.e2e,
    pytest.mark.skipif(
        os.getenv("SLP_E2E") != "1",
        reason="需要真实本地服务；设置 SLP_E2E=1 启用",
    ),
]
