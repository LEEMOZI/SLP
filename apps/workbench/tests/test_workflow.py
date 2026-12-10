"""D1 工作流模板：模板、实例与步骤勾选"""

from __future__ import annotations


def _case(client, name="工作流案件"):
    return client.post("/api/cases", json={"name": name}).json()["id"]


def test_template_crud(client):
    created = client.post(
        "/api/workflow-templates",
        json={
            "name": "合同审查标准流程",
            "description": "从解析到意见书",
            "steps": [
                {"key": "parse", "title": "解析合同", "task_type": "parse"},
                {"key": "review", "title": "生成审查", "task_type": "review"},
                {"key": "sign", "title": "律师确认"},
            ],
        },
    )
    assert created.status_code == 201, created.text
    template = created.json()
    assert len(template["steps"]) == 3

    listed = client.get("/api/workflow-templates")
    assert any(item["id"] == template["id"] for item in listed.json())

    assert client.delete(f"/api/workflow-templates/{template['id']}").status_code == 204


def test_template_validation(client):
    assert client.post("/api/workflow-templates", json={"steps": [{"title": "x"}]}).status_code == 422
    assert client.post("/api/workflow-templates", json={"name": "空流程"}).status_code == 422


def test_run_from_template_and_step_toggle(client):
    case_id = _case(client)
    template = client.post(
        "/api/workflow-templates",
        json={
            "name": "开庭准备",
            "steps": [
                {"key": "evidence", "title": "整理证据", "task_type": "search"},
                {"key": "draft", "title": "起草代理词", "task_type": "litigation"},
            ],
        },
    ).json()

    run_response = client.post(
        f"/api/cases/{case_id}/workflow-runs",
        json={"template_id": template["id"]},
    )
    assert run_response.status_code == 201, run_response.text
    run = run_response.json()
    assert run["name"] == "开庭准备"
    assert run["total"] == 2 and run["done"] == 0

    step = run["steps"][0]
    updated = client.patch(
        f"/api/workflow-runs/{run['id']}/steps/{step['id']}",
        json={"status": "done"},
    )
    assert updated.status_code == 200
    assert updated.json()["status"] == "done"
    assert updated.json()["completed_at"]

    runs = client.get(f"/api/cases/{case_id}/workflow-runs").json()
    assert runs[0]["done"] == 1

    assert client.delete(f"/api/workflow-runs/{run['id']}").status_code == 204
    assert client.get(f"/api/cases/{case_id}/workflow-runs").json() == []


def test_run_from_inline_steps(client):
    case_id = _case(client, "临时流程")
    response = client.post(
        f"/api/cases/{case_id}/workflow-runs",
        json={"name": "临时清单", "steps": [{"title": "只有一个步骤"}]},
    )
    assert response.status_code == 201
    assert response.json()["total"] == 1


def test_invalid_step_status(client):
    case_id = _case(client, "状态校验")
    run = client.post(
        f"/api/cases/{case_id}/workflow-runs",
        json={"name": "校验", "steps": [{"title": "步骤"}]},
    ).json()
    step_id = run["steps"][0]["id"]
    response = client.patch(f"/api/workflow-runs/{run['id']}/steps/{step_id}", json={"status": "blocked"})
    assert response.status_code == 422
