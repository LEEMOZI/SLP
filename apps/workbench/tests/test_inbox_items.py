"""消息中心事项：刷新、已读、优先级与状态"""

from __future__ import annotations

from apps.workbench.backend.inbox_items import InboxItemRepository


def _case(client, name="消息案") -> str:
    return client.post("/api/cases", json={"name": name}).json()["id"]


def test_refresh_creates_deadline_item(client):
    case_id = _case(client)
    client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "举证期限", "due_date": "2000-01-01"},
    )
    result = client.post("/api/inbox/refresh").json()
    assert result["created"] == 1

    items = client.get("/api/inbox/items").json()
    assert items["unread"] == 1
    item = items["items"][0]
    assert item["kind"] == "deadline"
    assert "逾期" in item["title"]
    # 逾期默认重要
    assert item["priority"] == "important"
    assert item["status"] == "todo"


def test_agent_approval_item_can_be_created_and_completed(client, repository):
    case_id = _case(client, "Agent 审批通知案")
    repo = InboxItemRepository(repository.db_path)

    item = repo.create(
        kind="agent",
        title="Agent 待确认：软件服务合同",
        body="合同审查草稿 v1，2 条风险。",
        ref_type="agent_run",
        ref_id="run-1",
        priority="important",
        case_id=case_id,
    )
    assert item["kind"] == "agent"
    assert item["case_id"] == case_id
    assert item["priority"] == "important"

    listed = client.get("/api/inbox/items?kind=agent").json()
    assert len(listed["items"]) == 1
    assert listed["items"][0]["ref_id"] == "run-1"

    assert repo.mark_ref_done("agent_run", "run-1") == 1
    done = client.get("/api/inbox/items?kind=agent").json()["items"][0]
    assert done["status"] == "done"
    assert done["read"] is True


def test_reminders_check_and_notify_syncs_inbox(client):
    case_id = _case(client, "提醒同步案")
    client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "提醒同步期限", "due_date": "2000-01-01"},
    )

    result = client.post("/api/reminders/check-and-notify")
    assert result.status_code == 200
    body = result.json()
    assert body["status"] == "ok"
    assert body["created"] == 1

    items = client.get("/api/inbox/items").json()
    assert items["unread"] == 1
    assert items["items"][0]["kind"] == "deadline"


def test_refresh_is_idempotent_and_preserves_read(client):
    case_id = _case(client, "幂等案")
    client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "开庭", "due_date": "2099-01-01"},
    )
    client.post("/api/inbox/refresh")
    item = client.get("/api/inbox/items").json()["items"][0]

    client.patch(f"/api/inbox/items/{item['id']}", json={"read": True, "priority": "important"})
    client.post("/api/inbox/refresh")

    again = client.get("/api/inbox/items").json()["items"][0]
    assert again["id"] == item["id"]
    assert again["read"] is True
    assert again["priority"] == "important"


def test_update_notification_deduplicates(client):
    payload = {
        "kind": "update",
        "title": "发现新版本 v9.9.9",
        "body": "当前版本 v9.9.8",
        "ref_type": "update",
        "ref_id": "9.9.9",
    }
    assert client.post("/api/inbox/items", json=payload).status_code == 201
    updated = payload | {"title": "发现新版本 v9.9.9（更新）"}
    assert client.post("/api/inbox/items", json=updated).status_code == 201

    items = client.get("/api/inbox/items?kind=update").json()["items"]
    assert len(items) == 1
    assert items[0]["title"] == "发现新版本 v9.9.9（更新）"
    assert items[0]["ref_id"] == "9.9.9"


def test_status_and_priority_update(client):
    case_id = _case(client, "状态案")
    client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "待办项", "due_date": "2099-01-01"},
    )
    client.post("/api/inbox/refresh")
    item_id = client.get("/api/inbox/items").json()["items"][0]["id"]

    updated = client.patch(f"/api/inbox/items/{item_id}", json={"status": "doing"}).json()
    assert updated["status"] == "doing"

    done = client.patch(f"/api/inbox/items/{item_id}", json={"status": "done"}).json()
    assert done["status"] == "done"

    assert client.patch(f"/api/inbox/items/{item_id}", json={"status": "bad"}).status_code == 422
    assert client.patch(f"/api/inbox/items/{item_id}", json={"priority": "bad"}).status_code == 422


def test_read_all(client):
    case_id = _case(client, "全部已读案")
    for index in range(3):
        client.post(
            f"/api/cases/{case_id}/deadlines",
            json={"title": f"项{index}", "due_date": "2099-01-01"},
        )
    client.post("/api/inbox/refresh")
    assert client.get("/api/inbox/unread-count").json()["count"] == 3

    assert client.post("/api/inbox/read-all").json()["updated"] == 3
    assert client.get("/api/inbox/unread-count").json()["count"] == 0


def test_manual_item_and_validation(client):
    created = client.post(
        "/api/inbox/items",
        json={"kind": "update", "title": "发现新版本 v0.5.0", "body": "可更新"},
    )
    assert created.status_code == 201
    assert created.json()["kind"] == "update"

    assert client.post("/api/inbox/items", json={"title": ""}).status_code == 422
    assert client.post("/api/inbox/items", json={"kind": "nope", "title": "x"}).status_code == 422


def test_filter_by_status_and_unread(client):
    case_id = _case(client, "筛选案")
    client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "筛选项", "due_date": "2099-01-01"},
    )
    client.post("/api/inbox/refresh")
    item_id = client.get("/api/inbox/items").json()["items"][0]["id"]
    client.patch(f"/api/inbox/items/{item_id}", json={"status": "done"})

    todo = client.get("/api/inbox/items?status=todo").json()["items"]
    done = client.get("/api/inbox/items?status=done").json()["items"]
    assert todo == []
    assert len(done) == 1

    client.patch(f"/api/inbox/items/{item_id}", json={"read": True})
    assert client.get("/api/inbox/items?unread_only=true").json()["items"] == []
