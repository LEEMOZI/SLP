"""R2 任务模板：目录、可用性门禁、从模板创建生成任务。"""

import pytest
from fastapi.testclient import TestClient

from apps.workbench.backend.app import create_app
from conftest import StubHealthChecker
from test_materials import upload, wait_for_task
from test_summaries import SummaryGateway, add_material


@pytest.fixture
def template_client(repository):
    gateway = SummaryGateway()
    with TestClient(
        create_app(
            repository=repository,
            health_checker=StubHealthChecker(),
            capability_gateway=gateway,
        )
    ) as client:
        yield client


def create_case(client, name="模板测试案件"):
    response = client.post("/api/cases", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()


def test_template_catalog_lists_seven_with_availability(template_client):
    body = template_client.get("/api/task-templates").json()
    assert body["total"] == 7
    by_id = {item["id"]: item for item in body["items"]}
    assert set(by_id) == {
        "consultation-summary",
        "material-inventory",
        "fact-timeline",
        "evidence-catalog",
        "legal-research",
        "contract-review",
        "litigation-draft",
    }
    available = {item_id for item_id, item in by_id.items() if item["available"]}
    assert available == {"legal-research", "contract-review", "litigation-draft"}
    for item in body["items"]:
        if not item["available"]:
            assert item["unavailable_reason"]
    assert by_id["legal-research"]["required_inputs"] == ["sources"]
    assert by_id["contract-review"]["required_inputs"] == ["material_id"]
    assert by_id["litigation-draft"]["required_inputs"] == ["doc_type", "title"]


def test_unavailable_template_is_rejected_explicitly(template_client):
    case = create_case(template_client, "模板门禁案件")
    response = template_client.post(
        f"/api/cases/{case['id']}/task-templates/material-inventory", json={}
    )
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "template_unavailable"
    assert "材料清单" in detail["message"]

    missing = template_client.post(
        f"/api/cases/{case['id']}/task-templates/no-such-template", json={}
    )
    assert missing.status_code == 404


def test_legal_research_template_creates_summary_and_task(template_client):
    case = create_case(template_client, "模板法律研究案件")
    source = add_material(template_client, case["id"])

    response = template_client.post(
        f"/api/cases/{case['id']}/task-templates/legal-research",
        json={"question": "该条款是否有效", "sources": [source]},
    )
    assert response.status_code == 201, response.text
    task = response.json()
    assert task["task_type"] == "summarize"
    assert task["input_snapshot"]["summary_id"]

    summaries = template_client.get(f"/api/cases/{case['id']}/summaries").json()
    assert summaries["total"] == 1
    wait_for_task(template_client, task["id"], {"completed"})

    empty = template_client.post(
        f"/api/cases/{case['id']}/task-templates/legal-research", json={"sources": []}
    )
    assert empty.status_code == 422


def test_contract_review_template_creates_review_and_task(template_client):
    case = create_case(template_client, "模板合同审查案件")
    created = upload(template_client, case["id"]).json()
    wait_for_task(template_client, created["task"]["id"], {"completed"})
    material_id = created["material"]["id"]

    response = template_client.post(
        f"/api/cases/{case['id']}/task-templates/contract-review",
        json={"material_id": material_id, "focus_points": "付款与解除"},
    )
    assert response.status_code == 201, response.text
    task = response.json()
    assert task["task_type"] == "review"
    assert task["input_snapshot"]["review_id"]

    reviews = template_client.get(f"/api/cases/{case['id']}/reviews").json()
    assert reviews["total"] == 1

    missing_material = template_client.post(
        f"/api/cases/{case['id']}/task-templates/contract-review", json={}
    )
    assert missing_material.status_code == 422


def test_litigation_template_creates_document_and_task(template_client):
    case = create_case(template_client, "模板诉讼文书案件")

    response = template_client.post(
        f"/api/cases/{case['id']}/task-templates/litigation-draft",
        json={"doc_type": "complaint", "parties": "原告：甲；被告：乙"},
    )
    assert response.status_code == 201, response.text
    task = response.json()
    assert task["task_type"] == "litigation"
    assert task["input_snapshot"]["document_id"]

    docs = template_client.get(f"/api/cases/{case['id']}/litigation-docs").json()
    assert docs["total"] == 1
    assert docs["items"][0]["title"] == "民事起诉状（初稿）"

    invalid_type = template_client.post(
        f"/api/cases/{case['id']}/task-templates/litigation-draft",
        json={"doc_type": "unknown"},
    )
    assert invalid_type.status_code == 422


def test_template_with_missing_case_returns_404(template_client):
    response = template_client.post(
        "/api/cases/00000000-0000-0000-0000-000000000000/task-templates/litigation-draft",
        json={"doc_type": "complaint"},
    )
    assert response.status_code == 404
