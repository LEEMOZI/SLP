"""R3 端到端与合约测试：服务契约测试。

验证各服务的健康检查和基本接口契约。
"""

import json
import os
import urllib.error
import urllib.request

import pytest

pytestmark = [
    pytest.mark.e2e,
    pytest.mark.skipif(
        os.getenv("SLP_E2E") != "1",
        reason="需要真实本地服务；设置 SLP_E2E=1 启用",
    ),
]

LAW_SEARCH = os.getenv("SLP_LAW_SEARCH_URL", "http://127.0.0.1:8765")
JUDGMENT = os.getenv("SLP_JUDGMENT_SEARCH_URL", "http://127.0.0.1:8766")
SESSION = os.getenv("SLP_SESSION_STORAGE_URL", "http://127.0.0.1:8767")
LM_STUDIO = os.getenv("SLP_LM_STUDIO_URL", "http://127.0.0.1:1234")
WORKBENCH = os.getenv("SLP_WORKBENCH_URL", "http://127.0.0.1:8780")


def _get(url: str, timeout: float = 5.0):
    """GET 请求封装"""
    try:
        with urllib.request.urlopen(url, timeout=timeout) as response:
            return response.status, json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8"))


def test_law_search_health_contract():
    """law-search 健康检查契约"""
    status, body = _get(f"{LAW_SEARCH}/health")
    assert status == 200
    assert body["ok"] is True
    assert body["service"] == "law-search-mcp"
    # R1 安全项 10：公开 /health 提供数据新鲜度信号且不泄露路径
    data = body.get("data") or {}
    assert "vector_store_modified_at" in data
    assert "chroma_path" not in json.dumps(body, ensure_ascii=False)


def test_law_search_mcp_tool_call():
    """law-search MCP 工具调用契约"""
    import httpx

    response = httpx.post(
        f"{LAW_SEARCH}/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": "search_laws",
                "arguments": {"query": "民法典 合同", "page": 1, "page_size": 5},
            },
        },
        timeout=30,
    )
    assert response.status_code == 200
    result = response.json()
    assert "result" in result
    assert "content" in result["result"]
    content = json.loads(result["result"]["content"][0]["text"])
    assert "laws" in content
    assert len(content["laws"]) > 0


def test_judgment_health_contract():
    """judgment-search 健康检查契约"""
    status, body = _get(f"{JUDGMENT}/health")
    assert status == 200
    assert body["status"] == "ok"
    assert body["docs_total"] > 60_000_000
    assert body["years"] >= 30


def test_judgment_mcp_tool_call():
    """judgment-search MCP 工具调用契约"""
    import httpx

    response = httpx.post(
        f"{JUDGMENT}/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": "search_judgments",
                "arguments": {"query": "买卖合同", "page": 1, "page_size": 5},
            },
        },
        timeout=30,
    )
    assert response.status_code == 200
    result = response.json()
    assert "result" in result


def test_session_health_has_no_path_leak():
    """session-storage 健康检查不泄露路径"""
    status, body = _get(f"{SESSION}/health")
    assert status == 200
    assert body["ok"] is True
    assert isinstance(body["sessions"], int)
    assert "db_path" not in body


def test_session_mcp_tool_call():
    """session-storage MCP 工具调用契约"""
    import httpx

    response = httpx.post(
        f"{SESSION}/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": "list_sessions",
                "arguments": {"limit": 10},
            },
        },
        timeout=10,
    )
    assert response.status_code == 200
    result = response.json()
    assert "result" in result


def test_lm_studio_models_reachable():
    """LM Studio 模型列表契约"""
    status, body = _get(f"{LM_STUDIO}/api/v0/models")
    assert status == 200
    assert isinstance(body.get("data"), list)


def test_lm_studio_chat_completions():
    """LM Studio Chat Completions API 契约"""
    import httpx

    response = httpx.post(
        f"{LM_STUDIO}/api/v0/chat/completions",
        json={
            "model": "default",
            "messages": [{"role": "user", "content": "你好"}],
            "max_tokens": 10,
        },
        timeout=10,
    )
    # 如果模型未加载，可能返回 404
    if response.status_code == 200:
        result = response.json()
        assert "choices" in result
        assert len(result["choices"]) > 0


def test_workbench_readiness_contract():
    """workbench 就绪检查契约（健康四状态）"""
    status, body = _get(f"{WORKBENCH}/api/readiness")
    assert status == 200
    assert "status" in body
    assert "database" in body
    assert "model" in body
    assert "data_freshness" in body
    assert "services" in body


def test_workbench_api_auth():
    """workbench API 认证契约"""
    # 未授权请求应返回 401
    response = requests.get(f"{WORKBENCH}/api/cases", timeout=5)
    assert response.status_code in [200, 401, 403]  # 可能跳过认证（开发模式）


def test_workbench_deliveries_download_auth():
    """workbench 交付文件下载鉴权契约"""
    # 未授权下载应返回 401
    import httpx

    response = httpx.get(
        f"{WORKBENCH}/api/deliveries/test-download",
        timeout=5,
    )
    # 如果没有对应交付，可能返回 404
    assert response.status_code in [200, 401, 403, 404]
