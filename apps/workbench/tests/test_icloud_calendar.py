"""iCloud 日历：配置遮蔽、启用校验与事件构建"""

from __future__ import annotations

from apps.workbench.backend.icloud_calendar import ICloudCalendar


def test_defaults(client):
    body = client.get("/api/settings/icloud").json()
    assert body["enabled"] is False
    assert body["calendar_name"] == "SLP 期限"
    assert body["password_set"] is False


def test_save_masks_password(client):
    updated = client.put(
        "/api/settings/icloud",
        json={"enabled": True, "apple_id": "me@example.com", "password": "abcd-efgh-ijkl-mnop"},
    ).json()
    assert updated["enabled"] is True
    assert updated["apple_id"] == "me@example.com"
    assert "password" not in updated
    assert updated["password_hint"].endswith("mnop")


def test_blank_fields_do_not_override(client):
    client.put(
        "/api/settings/icloud",
        json={"apple_id": "keep@example.com", "password": "secret-1234"},
    )
    body = client.put("/api/settings/icloud", json={"apple_id": "  "}).json()
    assert body["apple_id"] == "keep@example.com"
    assert body["password_set"] is True


def test_test_connection_requires_credentials(client):
    response = client.post("/api/settings/icloud/test")
    assert response.status_code == 422
    assert "Apple ID" in response.json()["detail"]


def test_sync_requires_enabled(client):
    client.put(
        "/api/settings/icloud",
        json={"apple_id": "me@example.com", "password": "x"},
    )
    response = client.post("/api/icloud/sync")
    assert response.status_code == 422
    assert "未启用" in response.json()["detail"]


def test_build_event_contains_uid_and_dates():
    calendar = ICloudCalendar.__new__(ICloudCalendar)
    uid, ical = calendar._build_event(
        {
            "id": "d1",
            "title": "提交证据",
            "due_date": "2099-03-05",
            "assignee": "张律师",
            "deadline_type": "CONTRACTUAL",
            "case_name": "示例案",
        }
    )
    assert uid == "slp-deadline-d1@slp.local"
    assert "UID:slp-deadline-d1@slp.local" in ical
    assert "DTSTART;VALUE=DATE:20990305" in ical
    assert "DTEND;VALUE=DATE:20990306" in ical
    assert "提交证据" in ical
    assert "示例案" in ical
