"""消息中心：聚合逾期/临期期限、失败任务与最近活动"""

from __future__ import annotations


def test_empty_inbox(client):
    body = client.get("/api/inbox").json()
    assert body["overdue"] == []
    assert body["upcoming"] == []
    assert body["failed_tasks"] == []
    assert body["recent_activity"] == []
    assert body["total"] == 0


def test_overdue_and_upcoming_split(client):
    case_id = client.post("/api/cases", json={"name": "收件箱分类案"}).json()["id"]
    client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "已过期", "due_date": "2000-01-01"},
    )
    client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "明天到期", "due_date": "2099-01-01"},
    )

    body = client.get("/api/inbox").json()
    overdue_titles = [item["title"] for item in body["overdue"]]
    assert "已过期" in overdue_titles
    assert body["overdue"][0]["case_name"] == "收件箱分类案"
    # 2099 年不在 7 天窗口内
    assert all(item["title"] != "明天到期" for item in body["upcoming"])


def test_completed_deadline_not_listed(client):
    case_id = client.post("/api/cases", json={"name": "完成项过滤"}).json()["id"]
    deadline = client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "已完成项", "due_date": "2000-01-01"},
    ).json()
    client.patch(
        f"/api/cases/{case_id}/deadlines/{deadline['id']}",
        json={"is_completed": True},
    )
    body = client.get("/api/inbox").json()
    assert all(item["title"] != "已完成项" for item in body["overdue"])


def test_recent_activity_present(client):
    case_id = client.post("/api/cases", json={"name": "活动案"}).json()["id"]
    client.post(
        "/api/audit-logs",
        json={
            "action_type": "DEADLINE_COMPLETED",
            "target_entity": "deadline",
            "target_id": "x",
            "case_id": case_id,
        },
    )
    body = client.get("/api/inbox").json()
    assert any(item["action_type"] == "DEADLINE_COMPLETED" for item in body["recent_activity"])


def test_limit_is_respected(client):
    case_id = client.post("/api/cases", json={"name": "限量案"}).json()["id"]
    for index in range(5):
        client.post(
            f"/api/cases/{case_id}/deadlines",
            json={"title": f"逾期-{index}", "due_date": "2000-01-01"},
        )
    body = client.get("/api/inbox?limit=2").json()
    assert len(body["overdue"]) == 2
