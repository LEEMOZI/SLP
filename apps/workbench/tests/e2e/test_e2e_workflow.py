"""R3 端到端与合约测试：关键路径 E2E 测试。

测试流程：客户→咨询→案件→任务→交付
"""

import hashlib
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
    """封装 API 调用，自动添加 Bearer token（如果配置了 SLP_WORKBENCH_TOKEN）"""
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


def test_e2e_workflow():
    """完整关键路径 E2E 测试：客户→咨询→案件→任务→交付

    流程：
    1. 创建客户
    2. 创建咨询
    3. 创建案件
    4. 上传材料
    5. 创建任务
    6. 获取交付
    """
    # 步骤 1：创建客户
    customer_id = str(uuid.uuid4())
    customer = _api(
        "POST",
        "/customers",
        json={
            "customer_id": customer_id,
            "name": "测试客户",
            "contact": "13800138000",
            "email": "test@example.com",
        },
    )
    assert "customer_id" in customer
    assert customer["name"] == "测试客户"

    # 步骤 2：创建咨询
    consultation_id = str(uuid.uuid4())
    consultation = _api(
        "POST",
        "/consultations",
        json={
            "consultation_id": consultation_id,
            "customer_id": customer_id,
            "title": "合同审查咨询",
            "content": "客户需要审查一份买卖合同",
        },
    )
    assert "consultation_id" in consultation
    assert consultation["title"] == "合同审查咨询"

    # 步骤 3：创建案件
    case_id = str(uuid.uuid4())
    case = _api(
        "POST",
        "/cases",
        json={
            "case_id": case_id,
            "customer_id": customer_id,
            "consultation_id": consultation_id,
            "title": "买卖合同争议",
            "type": "civil",
        },
    )
    assert "case_id" in case
    assert case["title"] == "买卖合同争议"

    # 步骤 4：上传材料（模拟小文件）
    material_id = str(uuid.uuid4())
    material = _api(
        "POST",
        "/materials",
        json={
            "material_id": material_id,
            "case_id": case_id,
            "name": "买卖合同.pdf",
            "type": "pdf",
            "size": 1024,
            "hash": hashlib.sha256(b"test pdf content").hexdigest(),
        },
    )
    assert "material_id" in material

    # 步骤 5：创建任务
    task_id = str(uuid.uuid4())
    task = _api(
        "POST",
        "/tasks",
        json={
            "task_id": task_id,
            "case_id": case_id,
            "template": "consultation-summary",
            "input": {"consultation_id": consultation_id},
        },
    )
    assert "task_id" in task

    # 等待任务完成（轮询）
    for _ in range(10):
        task_status = _api("GET", f"/tasks/{task_id}")
        if task_status.get("status") in ["completed", "failed"]:
            break
        time.sleep(0.5)

    # 步骤 6：获取交付
    deliveries = _api("GET", f"/cases/{case_id}/deliveries")
    assert isinstance(deliveries, list)
    assert len(deliveries) > 0

    # 验证交付内容
    delivery = deliveries[0]
    assert "delivery_id" in delivery
    assert "case_id" in delivery
    assert delivery["case_id"] == case_id


def test_e2e_duplicate_upload_idempotent():
    """重复上传幂等性测试"""
    material_id = str(uuid.uuid4())
    material_hash = hashlib.sha256(b"test duplicate content").hexdigest()

    # 第一次上传
    material1 = _api(
        "POST",
        "/materials",
        json={
            "material_id": material_id,
            "case_id": str(uuid.uuid4()),
            "name": "test.pdf",
            "type": "pdf",
            "size": 100,
            "hash": material_hash,
        },
    )

    # 第二次上传相同 hash（幂等）
    material2 = _api(
        "POST",
        "/materials",
        json={
            "material_id": material_id,
            "case_id": str(uuid.uuid4()),
            "name": "test.pdf",
            "type": "pdf",
            "size": 100,
            "hash": material_hash,
        },
    )

    # 两次应该返回相同结果
    assert material1["material_id"] == material2["material_id"]


def test_e2e_service_restart_recovery():
    """服务重启恢复测试（模拟）"""
    # 健康检查
    health = _api("GET", "/readiness")
    assert "status" in health
    assert health["status"] in ["ok", "degraded"]

    # 重启服务（通过 API）
    # 注意：实际重启需要管理员权限，这里仅验证 API 存在
    restart_response = _api("POST", "/admin/restart")
    assert restart_response.get("status") == "restarting"

    # 等待服务恢复
    for _ in range(20):
        try:
            health = _api("GET", "/readiness")
            if health["status"] == "ok":
                break
        except Exception:
            pass
        time.sleep(1)

    assert health["status"] == "ok"
