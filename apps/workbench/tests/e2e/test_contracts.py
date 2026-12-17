"""R3 端到端与合约测试：服务契约测试。

验证各服务的健康检查和基本接口契约。
"""

import json
import os
import urllib.error
import urllib.request

import pytest

from .live_mcp import call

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
    answer = call("law-search", "search_law", {"question": "民法典关于合同的规定", "top_k": 3})
    assert "民法典" in answer


def test_judgment_health_contract():
    """judgment-search 健康检查契约"""
    status, body = _get(f"{JUDGMENT}/health")
    assert status == 200
    assert body["status"] == "ok"
    assert body["docs_total"] > 60_000_000
    assert body["years"] >= 30


def test_judgment_mcp_tool_call():
    data = json.loads(call("judgment-search", "search_judgment", {"query": "买卖合同", "limit": 5}))
    assert 0 < len(data["results"]) <= 5


def test_session_health_has_no_path_leak():
    """session-storage 健康检查不泄露路径"""
    status, body = _get(f"{SESSION}/health")
    assert status == 200
    assert body["ok"] is True
    assert isinstance(body["sessions"], int)
    assert "db_path" not in body


def test_session_mcp_tool_call():
    assert call("session-storage", "session_stats", {}).strip()


def test_lm_studio_models_reachable():
    """LM Studio 模型列表契约"""
    status, body = _get(f"{LM_STUDIO}/api/v0/models")
    assert status == 200
    assert isinstance(body.get("data"), list)


def test_lm_studio_chat_completions():
    """LM Studio Chat Completions API 契约"""
    import httpx

    models = httpx.get(f"{LM_STUDIO}/v1/models", timeout=10).raise_for_status().json()["data"]
    available = [m["id"] for m in models if "embed" not in m["id"].lower()]
    assert available, "LM Studio 没有可用对话模型"
    model = os.getenv("SLP_TEST_CHAT_MODEL") or available[0]
    assert model in available, f"未找到指定的 LM Studio 对话模型 {model}"
    response = httpx.post(
        f"{LM_STUDIO}/v1/chat/completions",
        json={"model": model, "messages": [{"role": "user", "content": "请只回复 OK"}], "max_tokens": 32},
        timeout=120,
    )
    body = response.raise_for_status().json()
    assert body["choices"]
    assert body["model"] == model, "实际响应模型与指定模型不一致"


def test_workbench_readiness_contract(studio):
    body = studio.http.get("readiness").raise_for_status().json()
    assert {"database", "model", "data_freshness"} <= {item["name"] for item in body["dimensions"]}
    assert len(body["services"]) == 4


def test_workbench_api_auth(studio):
    import httpx

    assert httpx.get(studio.urls["workbench"] + "/api/cases").status_code == 401
    assert studio.http.get("cases").status_code == 200


def test_workbench_deliveries_download_auth(studio):
    import httpx

    path = studio.urls["workbench"] + "/api/deliveries/test-download/download"
    assert httpx.get(path).status_code == 401
    assert httpx.get(path, headers={"Authorization": "Bearer invalid"}).status_code == 401
