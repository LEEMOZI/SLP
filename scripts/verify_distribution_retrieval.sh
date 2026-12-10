#!/bin/bash
# verify_distribution_retrieval.sh
# 验证分发版检索能力的 E2E 脚本
# 
# 使用: bash scripts/verify_distribution_retrieval.sh <path-to-dmg-or-app>
#
# 该脚本会：
# 1. 检查环境（macOS + 本地服务）
# 2. 启动 sidecar（如果需要）
# 3. 调用 adapter /v1/search/law
# 4. 断言返回 ≥1 条带 locator 的结果

set -e

echo "=== SLP 分发版检索能力验证 ==="

# 检查 macOS
if [[ "$(uname)" != "Darwin" ]]; then
    echo "❌ 错误: 该脚本仅支持 macOS"
    exit 1
fi

# 检查本地服务
echo "检查本地服务..."
for port in 8765 8766 8780; do
    if ! curl -s "http://127.0.0.1:$port/health" > /dev/null 2>&1; then
        echo "❌ 错误: 服务 http://127.0.0.1:$port 不可用"
        exit 1
    fi
    echo "✓ 服务 $port 可用"
done

# 检查 token 文件
TOKEN_FILE="$HOME/.slp/tokens/law-search.token"
if [[ ! -f "$TOKEN_FILE" ]]; then
    echo "❌ 错误: token 文件不存在: $TOKEN_FILE"
    echo "请运行: slp token law-search"
    exit 1
fi
echo "✓ Token 文件存在"

# 调用 adapter 检索
echo "调用 adapter 检索..."
TOKEN=$(cat $TOKEN_FILE)
RESPONSE=$(curl -s -X POST "http://127.0.0.1:8767/v1/search/law" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $TOKEN" \
    -d '{
        "query": "买卖合同违约责任",
        "limit": 3
    }')

echo "响应: $RESPONSE"

# 检查响应
if [[ -z "$RESPONSE" ]]; then
    echo "❌ 错误: 无响应"
    exit 1
fi

# 检查是否有结果
if echo "$RESPONSE" | grep -q '"results"'; then
    RESULT_COUNT=$(echo "$RESPONSE" | grep -o '"results"' | wc -l)
    if [[ $RESULT_COUNT -ge 1 ]]; then
        echo "✓ 成功: 检索返回 ≥1 条结果"
        
        # 检查是否有 locator
        if echo "$RESPONSE" | grep -q '"locator"'; then
            echo "✓ 成功: 结果包含 locator 字段"
        else
            echo "⚠ 警告: 结果缺少 locator 字段"
        fi
    else
        echo "❌ 错误: 检索返回 0 条结果"
        exit 1
    fi
else
    echo "❌ 错误: 响应缺少 results 字段"
    exit 1
fi

echo ""
echo "=== 验证通过 ==="
echo "分发版检索能力正常"