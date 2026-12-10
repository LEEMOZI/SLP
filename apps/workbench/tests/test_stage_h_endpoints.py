"""阶段 H 回归：期限中心 / 提醒 / 审计日志 / Playbook 端点真实可用"""

from __future__ import annotations


def _create_case(client, name: str = "期限测试案件") -> str:
    response = client.post("/api/cases", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()["id"]


class TestDeadlines:
    def test_crud_roundtrip(self, client):
        case_id = _create_case(client)

        created = client.post(
            f"/api/cases/{case_id}/deadlines",
            json={"title": "举证期限", "due_date": "2099-01-01"},
        )
        assert created.status_code == 201, created.text
        deadline = created.json()
        assert deadline["title"] == "举证期限"
        assert deadline["is_completed"] is False
        # reminder_rules 必须是列表（写入时 JSON 序列化，读回反序列化）
        assert isinstance(deadline["reminder_rules"], list)

        listed = client.get(f"/api/cases/{case_id}/deadlines")
        assert listed.status_code == 200
        assert len(listed.json()) == 1

        updated = client.patch(
            f"/api/cases/{case_id}/deadlines/{deadline['id']}",
            json={"is_completed": True},
        )
        assert updated.status_code == 200
        assert updated.json()["is_completed"] is True

        deleted = client.delete(f"/api/cases/{case_id}/deadlines/{deadline['id']}")
        assert deleted.status_code == 204
        assert client.get(f"/api/cases/{case_id}/deadlines").json() == []

    def test_missing_fields_rejected(self, client):
        case_id = _create_case(client)
        response = client.post(f"/api/cases/{case_id}/deadlines", json={"title": "缺少日期"})
        assert response.status_code == 422

    def test_update_missing_deadline_returns_404(self, client):
        case_id = _create_case(client)
        response = client.patch(f"/api/cases/{case_id}/deadlines/not-exist", json={"title": "x"})
        assert response.status_code == 404


class TestReminders:
    def test_unread_count_follows_completion(self, client):
        case_id = _create_case(client)
        assert client.get("/api/reminders/unread-count").json()["count"] == 0

        deadline_id = client.post(
            f"/api/cases/{case_id}/deadlines",
            json={"title": "开庭", "due_date": "2099-06-01"},
        ).json()["id"]

        assert client.get("/api/reminders/unread-count").json()["count"] == 1

        client.patch(
            f"/api/cases/{case_id}/deadlines/{deadline_id}",
            json={"is_completed": True},
        )
        assert client.get("/api/reminders/unread-count").json()["count"] == 0

    def test_reminders_list_returns_joined_case_name(self, client):
        case_id = _create_case(client, name="带案件名的期限")
        client.post(
            f"/api/cases/{case_id}/deadlines",
            json={"title": "鉴定结论", "due_date": "2099-03-01"},
        )
        items = client.get("/api/reminders/reminders").json()
        assert items and items[0]["case_name"] == "带案件名的期限"


class TestAuditLogs:
    def test_insert_and_query(self, client):
        case_id = _create_case(client)

        created = client.post(
            "/api/audit-logs",
            json={
                "action_type": "DEADLINE_COMPLETED",
                "target_entity": "deadline",
                "target_id": "d-1",
                "case_id": case_id,
                "diff_snapshot": {"before": False, "after": True},
            },
        )
        assert created.status_code == 201, created.text
        assert created.json()["diff_snapshot"] == {"before": False, "after": True}

        by_case = client.get(f"/api/audit-logs?case_id={case_id}")
        assert by_case.status_code == 200
        assert len(by_case.json()) == 1

        # 不传 case_id 时应能跨案件查询（此前该分支不存在）
        recent = client.get("/api/audit-logs")
        assert recent.status_code == 200
        assert len(recent.json()) >= 1

    def test_required_fields(self, client):
        response = client.post("/api/audit-logs", json={"action_type": "X"})
        assert response.status_code == 422


class TestPlaybook:
    def test_crud_and_active_filter(self, client):
        created = client.post(
            "/api/playbook/rules",
            json={
                "name": "付款节点须明确",
                "category": "PAYMENT_TERMS",
                "clause_topic": "付款",
                "rule_text": "必须约定明确的付款节点与逾期利息",
                "severity": "HIGH",
            },
        )
        assert created.status_code == 201, created.text
        rule = created.json()
        assert rule["active"] is True

        active = client.get("/api/playbook/rules/active")
        assert active.status_code == 200
        assert any(item["id"] == rule["id"] for item in active.json())

        paused = client.patch(f"/api/playbook/rules/{rule['id']}", json={"active": False})
        assert paused.status_code == 200
        assert paused.json()["active"] is False

        active_after = client.get("/api/playbook/rules/active")
        assert all(item["id"] != rule["id"] for item in active_after.json())

        assert client.delete(f"/api/playbook/rules/{rule['id']}").status_code == 204

    def test_missing_required_fields(self, client):
        response = client.post("/api/playbook/rules", json={"name": "只有名字"})
        assert response.status_code == 422


class TestSegmentLookup:
    """引用溯源：片段反查接口"""

    def test_unknown_segment_returns_404(self, client):
        response = client.get("/api/material-segments/does-not-exist")
        assert response.status_code == 404

    def test_query_is_valid_sql(self, client):
        """回归：曾因引用不存在的 material_id 列导致 500"""
        response = client.get("/api/material-segments/any-id")
        assert response.status_code in (200, 404)


class TestDeadlineTaskLink:
    """B1：期限与任务联动"""

    def test_link_unknown_task_rejected(self, client):
        case_id = _create_case(client, "联动校验")
        deadline = client.post(
            f"/api/cases/{case_id}/deadlines",
            json={"title": "举证期限", "due_date": "2099-01-01"},
        ).json()
        response = client.patch(
            f"/api/cases/{case_id}/deadlines/{deadline['id']}",
            json={"task_id": "no-such-task"},
        )
        assert response.status_code == 422

    def test_deadline_exposes_task_fields(self, client):
        case_id = _create_case(client, "联动字段")
        created = client.post(
            f"/api/cases/{case_id}/deadlines",
            json={"title": "开庭", "due_date": "2099-02-02"},
        ).json()
        # 未关联时三个字段都应存在且为空（前端据此渲染）
        assert created["task_id"] is None
        assert created["task_title"] is None
        assert created["task_status"] is None


class TestExtractionTables:
    """C1 审查表：建表 / 写格 / 读表 / 删除"""

    def _create(self, client, case_id):
        response = client.post(
            f"/api/cases/{case_id}/extraction-tables",
            json={
                "name": "合同关键条款",
                "columns": [{"key": "amount", "label": "金额"}, {"key": "term", "label": "履行期"}],
            },
        )
        assert response.status_code == 201, response.text
        return response.json()

    def test_roundtrip(self, client):
        case_id = _create_case(client, "审查表演示")
        table = self._create(client, case_id)
        assert len(table["columns"]) == 2

        listed = client.get(f"/api/cases/{case_id}/extraction-tables")
        assert listed.status_code == 200
        assert len(listed.json()) == 1

        cell = client.put(
            f"/api/extraction-tables/{table['id']}/cells",
            json={
                "row_key": "mat-1",
                "row_label": "采购合同.pdf",
                "column_key": "amount",
                "value": "120 万元",
            },
        )
        assert cell.status_code == 200
        assert cell.json()["value"] == "120 万元"

        detail = client.get(f"/api/extraction-tables/{table['id']}")
        assert detail.status_code == 200
        assert len(detail.json()["cells"]) == 1

        assert client.delete(f"/api/extraction-tables/{table['id']}").status_code == 204
        assert client.get(f"/api/extraction-tables/{table['id']}").status_code == 404

    def test_requires_name_and_columns(self, client):
        case_id = _create_case(client, "审查表校验")
        assert (
            client.post(f"/api/cases/{case_id}/extraction-tables", json={"columns": [{"key": "a"}]}).status_code == 422
        )
        assert client.post(f"/api/cases/{case_id}/extraction-tables", json={"name": "表"}).status_code == 422

    def test_upsert_updates_existing_cell(self, client):
        case_id = _create_case(client, "审查表更新")
        table = self._create(client, case_id)
        payload = {
            "row_key": "mat-1",
            "row_label": "合同",
            "column_key": "amount",
            "value": "100",
        }
        client.put(f"/api/extraction-tables/{table['id']}/cells", json=payload)
        payload["value"] = "150"
        client.put(f"/api/extraction-tables/{table['id']}/cells", json=payload)

        cells = client.get(f"/api/extraction-tables/{table['id']}").json()["cells"]
        assert len(cells) == 1
        assert cells[0]["value"] == "150"
