#!/bin/bash
# CI 健康检查脚本
# 用于在 CI 中验证服务健康状态

set -e

echo "=== CI 健康检查 ==="

# 检查后端健康
echo "检查后端健康..."
HEALTH=$(curl -s http://127.0.0.1:8780/api/readiness)
STATUS=$(echo "$HEALTH" | python3 -c "import sys,json; print(json.load(sys.stdin)['status'])")
if [ "$STATUS" != "ready" ]; then
    echo "❌ 后端健康检查失败"
    echo "$HEALTH" | python3 -m json.tool
    exit 1
fi
echo "✅ 后端健康检查通过"

# 检查 MCP 服务健康
echo "检查 law-search 服务..."
LAW_HEALTH=$(curl -s http://127.0.0.1:8765/health)
LAW_OK=$(echo "$LAW_HEALTH" | python3 -c "import sys,json; print(json.load(sys.stdin).get('ok', False))")
if [ "$LAW_OK" != "True" ]; then
    echo "❌ law-search 服务健康检查失败"
    exit 1
fi
echo "✅ law-search 服务健康检查通过"

echo "检查 judgment-search 服务..."
JUDGMENT_HEALTH=$(curl -s http://127.0.0.1:8766/health)
JUDGMENT_STATUS=$(echo "$JUDGMENT_HEALTH" | python3 -c "import sys,json; print(json.load(sys.stdin).get('status', ''))")
if [ "$JUDGMENT_STATUS" != "ok" ]; then
    echo "❌ judgment-search 服务健康检查失败"
    exit 1
fi
echo "✅ judgment-search 服务健康检查通过"

echo "检查 session-storage 服务..."
SESSION_HEALTH=$(curl -s http://127.0.0.1:8767/health)
SESSION_OK=$(echo "$SESSION_HEALTH" | python3 -c "import sys,json; print(json.load(sys.stdin).get('ok', False))")
if [ "$SESSION_OK" != "True" ]; then
    echo "❌ session-storage 服务健康检查失败"
    exit 1
fi
echo "✅ session-storage 服务健康检查通过"

echo "=== 所有健康检查通过 ==="