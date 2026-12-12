from __future__ import annotations


def test_agent_workspace_empty(client):
    body = client.get("/api/agent-workspace").json()
    assert body["configs"] == {}
    assert body["tasks"] == []


def test_agent_workspace_config_roundtrip(client):
    payload = {
        "mode": "remote",
        "model": "qwen4-35b-a3b",
        "permission": "confirm",
        "systemPrompt": "只依据材料作答，不编造法条。",
        "mcpServers": ["law-search"],
        "skills": ["引用可核验"],
        "knowledge": "case",
    }
    response = client.put("/api/agent-workspace/configs/analysis", json=payload)
    assert response.status_code == 200, response.text
    config = response.json()["config"]
    assert config["mode"] == "remote"
    assert config["systemPrompt"] == payload["systemPrompt"]
    assert config["mcpServers"] == ["law-search"]
    assert config["skills"] == ["引用可核验"]

    loaded = client.get("/api/agent-workspace").json()["configs"]["analysis"]
    assert loaded["permission"] == "confirm"
    assert loaded["knowledge"] == "case"


def test_agent_workspace_config_validation(client):
    assert client.put("/api/agent-workspace/configs/unknown", json={}).status_code == 422
    assert (
        client.put(
            "/api/agent-workspace/configs/analysis",
            json={"mode": "invalid"},
        ).status_code
        == 422
    )


def test_agent_workspace_task_roundtrip_and_delete(client):
    task = {
        "id": "task-1",
        "agentId": "analysis",
        "title": "材料分析任务",
        "createdAt": "2026-12-12T10:00:00Z",
        "updatedAt": "2026-12-12T10:01:00Z",
        "status": "done",
        "messages": [
            {"role": "user", "content": "分析这份合同"},
            {"role": "assistant", "content": "已分析", "meta": "local · model"},
        ],
        "params": {"scope": "本案"},
        "caseName": "测试案件",
    }
    response = client.post("/api/agent-workspace/tasks", json=task)
    assert response.status_code == 201, response.text
    saved = response.json()
    assert saved["agentId"] == "analysis"
    assert saved["createdAt"] == task["createdAt"]
    assert saved["messages"][1]["content"] == "已分析"

    items = client.get("/api/agent-workspace/tasks?agent_id=analysis").json()
    assert items["total"] == 1
    assert items["items"][0]["id"] == "task-1"

    assert client.get("/api/agent-workspace/tasks?agent_id=draft").json()["total"] == 0

    deleted = client.delete("/api/agent-workspace/tasks/task-1")
    assert deleted.status_code == 204
    assert client.get("/api/agent-workspace/tasks").json()["total"] == 0
    assert client.delete("/api/agent-workspace/tasks/task-1").status_code == 404


def test_agent_workspace_task_validation(client):
    response = client.post(
        "/api/agent-workspace/tasks",
        json={
            "id": "bad-task",
            "agentId": "analysis",
            "messages": [{"role": "system", "content": "bad"}],
        },
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "agent_workspace_invalid"
