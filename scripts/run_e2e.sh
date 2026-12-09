#!/usr/bin/env bash
set -euo pipefail

# R3 端到端测试脚本
# 用法：
#   ./scripts/run_e2e.sh                    # 运行所有 E2E 测试
#   ./scripts/run_e2e.sh --only contracts   # 仅运行合约测试
#   ./scripts/run_e2e.sh --only workflow    # 仅运行关键路径 E2E
#   ./scripts/run_e2e.sh --only recovery    # 仅运行中断恢复测试
#   ./scripts/run_e2e.sh --only large       # 仅运行大文件测试

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

# 默认运行所有测试
TEST_PATTERN="e2e"

# 解析参数
while [[ $# -gt 0 ]]; do
    case "$1" in
        --only)
            TEST_PATTERN="$2"
            shift 2
            ;;
        --help)
            echo "用法：$0 [--only <pattern>]"
            echo ""
            echo "选项："
            echo "  --only <pattern>  只运行匹配 pattern 的测试（contracts/workflow/recovery/large）"
            exit 0
            ;;
        *)
            echo "未知参数：$1"
            exit 1
            ;;
    esac
done

# 检查 SLP_E2E 环境变量
if [[ "${SLP_E2E:-}" != "1" ]]; then
    echo "错误：需要设置 SLP_E2E=1 环境变量来启用 E2E 测试"
    echo ""
    echo "示例："
    echo "  SLP_E2E=1 ./scripts/run_e2e.sh"
    echo "  SLP_E2E=1 ./scripts/run_e2e.sh --only contracts"
    exit 1
fi

# 检查服务是否运行
check_service() {
    local name=$1
    local url=$2
    if ! curl -sf "$url" > /dev/null 2>&1; then
        echo "错误：$name 服务未运行：$url"
        return 1
    fi
    echo "✓ $name 服务运行正常"
}

echo "=== 检查服务健康状态 ==="
check_service "workbench" "${SLP_WORKBENCH_URL:-http://127.0.0.1:8780}/api/readiness" || exit 1
check_service "law-search" "${SLP_LAW_SEARCH_URL:-http://127.0.0.1:8765}/health" || exit 1
check_service "judgment-search" "${SLP_JUDGMENT_SEARCH_URL:-http://127.0.0.1:8766}/health" || exit 1
check_service "session-storage" "${SLP_SESSION_STORAGE_URL:-http://127.0.0.1:8767}/health" || exit 1
check_service "LM Studio" "${SLP_LM_STUDIO_URL:-http://127.0.0.1:1234}/api/v0/models" || exit 1

echo ""
echo "=== 运行 E2E 测试 ==="
echo "测试模式：$TEST_PATTERN"

# 运行测试
case "$TEST_PATTERN" in
    contracts)
        python3 -m pytest apps/workbench/tests/e2e/test_contracts.py -v -m e2e
        ;;
    workflow)
        python3 -m pytest apps/workbench/tests/e2e/test_e2e_workflow.py -v -m e2e
        ;;
    recovery)
        python3 -m pytest apps/workbench/tests/e2e/test_recovery.py -v -m e2e
        ;;
    large)
        python3 -m pytest apps/workbench/tests/e2e/test_large_files.py -v -m e2e
        ;;
    *)
        python3 -m pytest apps/workbench/tests/e2e -v -m e2e
        ;;
esac

echo ""
echo "=== E2E 测试完成 ==="