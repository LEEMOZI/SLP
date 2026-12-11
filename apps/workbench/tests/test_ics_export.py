"""期限导出 .ics：结构与可导入性"""

from __future__ import annotations


def _case_with_deadlines(client) -> str:
    case_id = client.post("/api/cases", json={"name": "日历导出案"}).json()["id"]
    client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "提交证据, 含逗号", "due_date": "2099-03-05"},
    )
    client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "开庭", "due_date": "2099-04-06"},
    )
    return case_id


def test_export_returns_calendar(client):
    case_id = _case_with_deadlines(client)
    response = client.get(f"/api/deadlines/export.ics?case_id={case_id}")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/calendar")
    assert "attachment" in response.headers["content-disposition"]

    body = response.text
    assert body.startswith("BEGIN:VCALENDAR")
    assert body.rstrip().endswith("END:VCALENDAR")
    assert body.count("BEGIN:VEVENT") == 2

    # 全天事件 + 稳定 UID
    assert "DTSTART;VALUE=DATE:20990305" in body
    assert "DTEND;VALUE=DATE:20990306" in body
    assert "@slp.local" in body

    # 逗号必须转义，否则部分客户端会解析失败
    assert "SUMMARY:提交证据\\, 含逗号" in body


def test_export_all_cases(client):
    _case_with_deadlines(client)
    response = client.get("/api/deadlines/export.ics")
    assert response.status_code == 200
    assert "BEGIN:VEVENT" in response.text


def test_export_empty_is_valid(client):
    response = client.get("/api/deadlines/export.ics?case_id=no-such-case")
    assert response.status_code == 200
    assert "BEGIN:VCALENDAR" in response.text
    assert "BEGIN:VEVENT" not in response.text
