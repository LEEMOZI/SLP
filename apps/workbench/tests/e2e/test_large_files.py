"""R3 端到端与合约测试：大文件处理测试。

测试场景：
1. 大文件分块处理
2. 内存峰值控制
3. 68M 级裁判文书检索优化
"""

import hashlib
import json
import os
import time
import uuid

import pytest
import requests

pytestmark = [
    pytest.mark.e2e,
    pytest.mark.skipif(
        os.getenv("SLP_E2E") != "1",
        reason="需要真实本地服务；设置 SLP_E2E=1 启用",
    ),
]

WORKBENCH_URL = os.getenv("SLP_WORKBENCH_URL", "http://127.0.0.1:8780")


def _api(method: str, path: str, **kwargs):
    """封装 API 调用"""
    url = f"{WORKBENCH_URL}/api{path}"
    headers = kwargs.pop("headers", {})
    token = os.getenv("SLP_WORKBENCH_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    headers.setdefault("Content-Type", "application/json")
    kwargs.setdefault("headers", headers)
    resp = requests.request(method, url, **kwargs)
    resp.raise_for_status()
    return resp.json()


def test_large_file_chunked_upload():
    """大文件分块上传测试"""
    case_id = str(uuid.uuid4())
    customer_id = str(uuid.uuid4())
    consultation_id = str(uuid.uuid4())

    # 创建基础数据
    _api("POST", "/customers", json={"customer_id": customer_id, "name": "大文件测试客户"})
    _api(
        "POST",
        "/consultations",
        json={"consultation_id": consultation_id, "customer_id": customer_id, "title": "大文件测试"},
    )
    _api(
        "POST",
        "/cases",
        json={
            "case_id": case_id,
            "customer_id": customer_id,
            "consultation_id": consultation_id,
            "title": "大文件测试案件",
        },
    )

    # 模拟大文件（10MB）
    file_content = b"x" * (10 * 1024 * 1024)
    file_hash = hashlib.sha256(file_content).hexdigest()

    # 分块上传
    chunk_size = 1024 * 1024  # 1MB
    chunks = [file_content[i : i + chunk_size] for i in range(0, len(file_content), chunk_size)]

    material_id = str(uuid.uuid4())
    for i, chunk in enumerate(chunks):
        response = _api(
            "POST",
            f"/materials/{material_id}/chunks",
            json={
                "chunk_index": i,
                "chunk_size": len(chunk),
                "chunk_hash": hashlib.sha256(chunk).hexdigest(),
                "total_chunks": len(chunks),
            },
        )
        assert "chunk_index" in response

    # 完成上传
    response = _api(
        "POST",
        f"/materials/{material_id}/complete",
        json={
            "file_size": len(file_content),
            "file_hash": file_hash,
            "file_name": "large_test.pdf",
        },
    )
    assert "material_id" in response


def test_memory_peak_control():
    """内存峰值控制测试"""
    case_id = str(uuid.uuid4())
    customer_id = str(uuid.uuid4())
    consultation_id = str(uuid.uuid4())

    _api("POST", "/customers", json={"customer_id": customer_id, "name": "内存测试客户"})
    _api(
        "POST",
        "/consultations",
        json={"consultation_id": consultation_id, "customer_id": customer_id, "title": "内存测试"},
    )
    _api(
        "POST",
        "/cases",
        json={
            "case_id": case_id,
            "customer_id": customer_id,
            "consultation_id": consultation_id,
            "title": "内存测试案件",
        },
    )

    # 创建任务
    task_id = str(uuid.uuid4())
    _api(
        "POST",
        "/tasks",
        json={
            "task_id": task_id,
            "case_id": case_id,
            "template": "consultation-summary",
            "input": {"consultation_id": consultation_id},
        },
    )

    # 监控内存使用
    for _ in range(5):
        health = _api("GET", "/readiness")
        if "resources" in health:
            memory_usage = health["resources"].get("memory_usage_mb", 0)
            assert memory_usage < 2048, f"内存峰值超过 2GB: {memory_usage} MB"
        time.sleep(1)


def test_large_judgment_retrieval():
    """68M 级裁判文书检索优化测试"""
    # 调用 judgment-search 服务
    judgment_url = os.getenv("SLP_JUDGMENT_SEARCH_URL", "http://127.0.0.1:8766")

    # 健康检查
    health = requests.get(f"{judgment_url}/health", timeout=5).json()
    assert health["status"] == "ok"
    assert health["docs_total"] >= 60_000_000

    # 模拟大文件检索（分页）
    response = requests.post(
        f"{judgment_url}/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": "search_judgments",
                "arguments": {"query": "买卖合同", "page": 1, "page_size": 10},
            },
        },
        timeout=30,
    )
    response.raise_for_status()
    result = response.json()

    assert "result" in result
    assert "content" in result["result"]
    content = json.loads(result["result"]["content"][0]["text"])
    assert "judgments" in content
    assert len(content["judgments"]) <= 10
