"""R2 案件时间线：生命周期事件聚合、类型过滤与分页。"""

import uuid


def _create_task_and_attempt(connection, case_id):
    """创建测试用的 task 和 attempt 记录，返回 (task_id, attempt_id)。"""
    task_id = f"t{uuid.uuid4().hex[:8]}"
    attempt_id = f"a{uuid.uuid4().hex[:8]}"
    now = "2026-12-04T09:00:00Z"

    # 先创建 task，active_attempt_id 指向即将创建的 attempt
    connection.execute(
        """
        INSERT INTO tasks (id, case_id, task_type, title, status, current_stage,
                           progress_detail, input_snapshot, active_attempt_id, created_at, updated_at)
        VALUES (?, ?, 'parse', '测试解析', 'completed', 'done', '完成', '{}', ?, ?, ?)
        """,
        (task_id, case_id, attempt_id, now, now),
    )
    # 再创建 attempt
    connection.execute(
        """
        INSERT INTO task_attempts (id, task_id, attempt_number, status, current_stage,
                                   progress_detail, input_snapshot, created_at, started_at, finished_at)
        VALUES (?, ?, 1, 'completed', 'done', '完成', '{}', ?, ?, ?)
        """,
        (attempt_id, task_id, now, now, now),
    )
    return task_id, attempt_id


def test_timeline_empty_case_and_missing(client):
    case = client.post("/api/cases", json={"name": "时间线空案件"}).json()
    body = client.get(f"/api/cases/{case['id']}/timeline").json()
    assert body["total"] == 1
    assert body["items"][0]["type"] == "case.created"
    assert body["next_cursor"] is None

    missing = client.get("/api/cases/00000000-0000-0000-0000-000000000000/timeline")
    assert missing.status_code == 404


def test_timeline_aggregates_lifecycle_events(client, repository):
    consultation = client.post("/api/consultations", json={"title": "时间线咨询"}).json()
    converted = client.post(f"/api/consultations/{consultation['id']}/convert")
    assert converted.status_code == 201
    case_id = converted.json()["id"]

    with repository.connect() as connection:
        task_id, attempt_id = _create_task_and_attempt(connection, case_id)
        connection.execute(
            """
            INSERT INTO materials (id, case_id, original_name, format, size_bytes,
                                   sha256, storage_key, status, created_at, updated_at)
            VALUES ('m1', ?, '起诉状.pdf', 'pdf', 10, 'h1', 'st1', 'success',
                    '2026-12-04T09:00:00.000Z', '2026-12-04T09:00:00.000Z')
            """,
            (case_id,),
        )
        connection.execute(
            """
            INSERT INTO material_parse_versions
                (id, material_id, task_id, attempt_id, status, char_count, created_at, finished_at)
            VALUES ('pv1', 'm1', ?, ?, 'success', 1234,
                    '2026-12-04T09:01:00.000Z', '2026-12-04T09:02:00.000Z')
            """,
            (task_id, attempt_id),
        )
        connection.execute(
            """
            INSERT INTO research_summaries (id, case_id, title, created_at, updated_at)
            VALUES ('s1', ?, '研究摘要A', '2026-12-04T09:03:00.000Z', '2026-12-04T09:03:00.000Z')
            """,
            (case_id,),
        )
        connection.execute(
            """
            INSERT INTO research_summary_versions
                (id, summary_id, version_number, status, body, saved_at, confirmed_at)
            VALUES ('sv1', 's1', 1, 'confirmed', '', '2026-12-04T09:04:00.000Z',
                    '2026-12-04T09:05:00.000Z')
            """
        )
        connection.execute("UPDATE research_summaries SET current_version_id = 'sv1' WHERE id = 's1'")
        connection.execute(
            """
            INSERT INTO contract_reviews (id, case_id, material_id, title, created_at, updated_at)
            VALUES ('r1', ?, 'm1', '审查A', '2026-12-04T09:06:00.000Z', '2026-12-04T09:06:00.000Z')
            """,
            (case_id,),
        )
        connection.execute(
            """
            INSERT INTO litigation_documents (id, case_id, doc_type, title, created_at, updated_at)
            VALUES ('l1', ?, 'complaint', '起诉状草稿', '2026-12-04T09:07:00.000Z',
                    '2026-12-04T09:07:00.000Z')
            """,
            (case_id,),
        )
        connection.execute(
            """
            INSERT INTO delivery_versions (id, case_id, summary_id, version_id,
                                           summary_title, version_number, format, status,
                                           storage_key, sha256, size_bytes, exported_at)
            VALUES ('d1', ?, 's1', 'sv1', '研究摘要A', 1, 'docx', 'generated',
                    'dk1', 'sh1', 100, '2026-12-04T09:08:00.000Z')
            """,
            (case_id,),
        )

    body = client.get(f"/api/cases/{case_id}/timeline?limit=200").json()
    types = {item["type"] for item in body["items"]}
    assert {
        "case.created",
        "consultation.created",
        "material.uploaded",
        "material.parsed",
        "summary.created",
        "summary.confirmed",
        "review.created",
        "litigation.created",
        "delivery.exported",
    } <= types
    assert body["total"] == len(body["items"]) == 9
    ats = [item["at"] for item in body["items"]]
    assert ats == sorted(ats, reverse=True)

    filtered = client.get(f"/api/cases/{case_id}/timeline?types=material.uploaded,delivery.exported").json()
    assert filtered["total"] == 2
    assert {item["type"] for item in filtered["items"]} == {
        "material.uploaded",
        "delivery.exported",
    }

    first_page = client.get(f"/api/cases/{case_id}/timeline?limit=4").json()
    assert len(first_page["items"]) == 4
    assert first_page["next_cursor"] == 4
    second_page = client.get(f"/api/cases/{case_id}/timeline?limit=4&cursor={first_page['next_cursor']}").json()
    assert len(second_page["items"]) == 4
    assert second_page["next_cursor"] == 8
    third_page = client.get(f"/api/cases/{case_id}/timeline?limit=4&cursor={second_page['next_cursor']}").json()
    assert len(third_page["items"]) == 1
    assert third_page["next_cursor"] is None


def test_timeline_records_archival(client):
    case = client.post("/api/cases", json={"name": "时间线归档案件"}).json()
    assert client.post(f"/api/cases/{case['id']}/archive").status_code == 200
    body = client.get(f"/api/cases/{case['id']}/timeline").json()
    types = [item["type"] for item in body["items"]]
    assert "case.archived" in types
    assert body["items"][0]["type"] == "case.archived"
