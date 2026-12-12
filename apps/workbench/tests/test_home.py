"""R2 首页聚合 API：最近案件 / 进行中咨询 / 待办计数 / 服务状态。"""


def test_home_empty_state(client):
    response = client.get("/api/home")
    assert response.status_code == 200
    body = response.json()
    assert body["recent_cases"] == []
    assert body["open_consultations"] == []
    assert body["counts"] == {
        "todos": 0,
        "active_tasks": 0,
        "unconfirmed_outputs": 0,
        "failed_materials": 0,
    }
    assert body["services"]["can_manage_cases"] is True


def test_home_aggregates_cases_consultations_and_counts(client, repository):
    client_item = client.post("/api/clients", json={"name": "聚合客户"}).json()
    case = client.post("/api/cases", json={"name": "聚合案件", "client_id": client_item["id"]}).json()
    consultation = client.post("/api/consultations", json={"title": "聚合咨询", "client_id": client_item["id"]}).json()

    # 聚合端点只读；任务/材料/成果链路较重，这里直接落最小行验证统计口径
    with repository.connect() as connection:
        connection.execute(
            """
            INSERT INTO tasks (
                id, case_id, task_type, title, status, current_stage,
                progress_detail, input_snapshot, active_attempt_id, created_at, updated_at
            ) VALUES ('t1', ?, 'search', '进行中任务', 'running', '执行中', '', '{}', '',
                      '2026-12-04T00:00:00Z', '2026-12-04T00:00:00Z')
            """,
            (case["id"],),
        )
        connection.execute(
            """
            INSERT INTO materials (
                id, case_id, original_name, format, size_bytes, sha256,
                storage_key, status, created_at, updated_at
            ) VALUES ('m1', ?, '失败材料.pdf', 'pdf', 1, 'x', 'k1', 'failed',
                      '2026-12-04T00:00:00Z', '2026-12-04T00:00:00Z')
            """,
            (case["id"],),
        )
        connection.execute(
            """
            INSERT INTO research_summaries (id, case_id, title, created_at, updated_at)
            VALUES ('s1', ?, '草稿摘要', '2026-12-04T00:00:00Z', '2026-12-04T00:00:00Z')
            """,
            (case["id"],),
        )
        connection.execute(
            """
            INSERT INTO research_summary_versions
                (id, summary_id, version_number, status, body, saved_at)
            VALUES ('v1', 's1', 1, 'draft', '', '2026-12-04T00:00:00Z')
            """
        )
        connection.execute("UPDATE research_summaries SET current_version_id = 'v1' WHERE id = 's1'")

    body = client.get("/api/home").json()
    assert [item["id"] for item in body["recent_cases"]] == [case["id"]]
    assert [item["id"] for item in body["open_consultations"]] == [consultation["id"]]
    assert body["counts"] == {
        "todos": 1,
        "active_tasks": 1,
        "unconfirmed_outputs": 1,
        "failed_materials": 1,
    }
    assert [service["name"] for service in body["services"]["services"]] == ["stub"]

    todo = client.get("/api/home/items", params={"kind": "todo", "limit": 3}).json()["items"]
    assert [(item["id"], item["status"]) for item in todo] == [("material:m1", "解析失败")]
    active = client.get("/api/home/items", params={"kind": "active"}).json()["items"]
    assert [(item["id"], item["status"]) for item in active] == [("task:t1", "执行中")]
    review = client.get("/api/home/items", params={"kind": "review"}).json()["items"]
    assert [(item["id"], item["item_type"]) for item in review] == [("summary:s1", "研究摘要")]
    assert client.get("/api/home/items", params={"kind": "unknown"}).status_code == 422


def test_home_excludes_archived_cases_and_converted_consultations(client):
    case = client.post("/api/cases", json={"name": "首页归档案件"}).json()
    consultation = client.post("/api/consultations", json={"title": "首页转案咨询"}).json()
    assert client.post(f"/api/consultations/{consultation['id']}/convert").status_code == 201
    assert client.post(f"/api/cases/{case['id']}/archive").status_code == 200

    body = client.get("/api/home").json()
    case_ids = {item["id"] for item in body["recent_cases"]}
    assert case["id"] not in case_ids  # 归档案件不出现
    assert len(body["recent_cases"]) == 1  # 转案生成的新案件仍可见
    assert body["open_consultations"] == []
