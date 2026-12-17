"""跨进程实测客户、咨询、案件、解析、交付和重启持久性。"""

import hashlib

import pytest

pytestmark = pytest.mark.e2e


def test_e2e_workflow(studio):
    http = studio.http
    client = http.post("clients", json={"name": "测试客户"}).raise_for_status().json()
    consult = (
        http.post("consultations", json={"client_id": client["id"], "title": "合同审查咨询"}).raise_for_status().json()
    )
    case = http.post(f"consultations/{consult['id']}/convert").raise_for_status().json()
    assert case["client_id"] == client["id"]
    material = studio.upload(case["id"]).raise_for_status().json()
    assert studio.wait(material["task"]["id"])["status"] == "completed"
    delivery = http.post(f"cases/{case['id']}/template-exports/material-inventory").raise_for_status().json()
    document = http.get(f"deliveries/{delivery['id']}/download").raise_for_status()
    assert hashlib.sha256(document.content).hexdigest() == delivery["sha256"]


def test_e2e_duplicate_upload_idempotent(studio):
    case = studio.case()
    first = studio.upload(case, key="sample").raise_for_status().json()
    again = studio.upload(case, key="sample").raise_for_status().json()
    assert first["task"]["id"] == again["task"]["id"]
    assert first["material"]["id"] == again["material"]["id"]
    assert studio.upload(case, b"other", key="sample").status_code == 409
    assert studio.wait(first["task"]["id"])["status"] == "completed"


def test_e2e_service_restart_recovery(studio):
    case = studio.case()
    studio.start("workbench")
    assert studio.http.get("cases/" + case).raise_for_status().json()["id"] == case
