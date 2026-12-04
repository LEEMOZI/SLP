"""R3 端到端契约测试：对真实本地服务做只读契约校验。

默认跳过；启用：`SLP_E2E=1 pytest apps/workbench/tests/e2e -m e2e`。
只读、不写业务数据，可在日常开发机上安全运行（服务未启动则失败并提示）。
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


def _get(url: str, timeout: float = 5.0):
    with urllib.request.urlopen(url, timeout=timeout) as response:
        return response.status, json.loads(response.read().decode("utf-8"))


def test_law_search_health_contract():
    status, body = _get(f"{LAW_SEARCH}/health")
    assert status == 200
    assert body["ok"] is True
    assert body["service"] == "law-search-mcp"
    # R1 安全项 10：公开 /health 提供数据新鲜度信号且不泄露路径
    data = body.get("data") or {}
    assert "vector_store_modified_at" in data
    assert "chroma_path" not in json.dumps(body, ensure_ascii=False)


def test_judgment_health_contract():
    status, body = _get(f"{JUDGMENT}/health")
    assert status == 200
    assert body["status"] == "ok"
    assert body["docs_total"] > 60_000_000
    assert body["years"] >= 30


def test_session_health_has_no_path_leak():
    status, body = _get(f"{SESSION}/health")
    assert status == 200
    assert body["ok"] is True
    assert isinstance(body["sessions"], int)
    assert "db_path" not in body


def test_lm_studio_models_reachable():
    status, body = _get(f"{LM_STUDIO}/api/v0/models")
    assert status == 200
    assert isinstance(body.get("data"), list)
