"""R3 模板生成链路：四类确定性导出（材料清单/证据目录/事实时间线/咨询摘要）。"""

import io
import uuid

from docx import Document
from test_materials import create_case, upload


def _create_task_and_attempt(connection, case_id):
    """创建测试用的 task 和 attempt 记录，返回 (task_id, attempt_id)。"""
    task_id = f"t{uuid.uuid4().hex[:8]}"
    attempt_id = f"a{uuid.uuid4().hex[:8]}"
    now = "2026-12-04T00:00:00Z"

    # 先创建 task，active_attempt_id 指向即将创建的 attempt
    connection.execute(
        """
        INSERT INTO tasks (id, case_id, task_type, title, status, current_stage,
                           progress_detail, input_snapshot, active_attempt_id, created_at, updated_at)
        VALUES (?, ?, 'search', '测试任务', 'completed', 'done', '完成', '{}', ?, ?, ?)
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


def _docx_text(content: bytes) -> str:
    document = Document(io.BytesIO(content))
    parts = [paragraph.text for paragraph in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            for cell in row.cells:
                parts.append(cell.text)
    return "\n".join(parts)


def _export(client, case_id, template_id):
    response = client.post(f"/api/cases/{case_id}/template-exports/{template_id}")
    assert response.status_code == 201, response.text
    delivery = response.json()
    assert delivery["kind"] == "template_export"
    downloaded = client.get(f"/api/deliveries/{delivery['id']}/download")
    assert downloaded.status_code == 200
    return delivery, _docx_text(downloaded.content)


def test_material_inventory_export(client):
    case = create_case(client, "材料清单导出")
    upload(client, case["id"], name="采购合同.txt")

    delivery, text = _export(client, case["id"], "material-inventory")
    assert delivery["summary_title"].startswith("材料清单")
    assert "采购合同.txt" in text
    assert "解析状态" in text


def test_evidence_catalog_export(client, repository):
    case = create_case(client, "证据目录导出")
    with repository.connect() as connection:
        task_id, attempt_id = _create_task_and_attempt(connection, case["id"])
        for index, (group, title) in enumerate([("合同文件", "采购合同"), ("付款凭证", "银行回单")], start=1):
            connection.execute(
                """
                INSERT INTO evidence_items (
                    id, case_id, task_id, attempt_id, group_name, source, title,
                    source_label, excerpt, content, hit_reason, match_type,
                    partial_match, rank, created_at
                ) VALUES (?, ?, ?, ?, ?, 'law', ?, '库 A', ?, '全文', '命中', 'exact', 0, ?, '2026-12-04T00:00:00Z')
                """,
                (f"e{index}", case["id"], task_id, attempt_id, group, title, f"{title}摘要", index),
            )

    _delivery, text = _export(client, case["id"], "evidence-catalog")
    assert "采购合同" in text and "银行回单" in text
    assert "证明目的（待填）" in text


def test_fact_timeline_requires_confirmed_sheet(client):
    case = create_case(client, "事实时间线导出")
    blocked = client.post(f"/api/cases/{case['id']}/template-exports/fact-timeline")
    assert blocked.status_code == 422
    assert "事实表" in blocked.json()["detail"]

    payload = {
        "parties": [{"role": "原告", "name": "合成甲公司"}],
        "claims": ["支付货款"],
        "jurisdiction": "上海市第一中级人民法院",
        "issues": ["合同是否成立"],
        "timeline": [
            {"date": "2026-01-10", "event": "签订采购合同"},
            {"date": "日期不明", "event": "交付货物"},
        ],
    }
    sheet = client.post(f"/api/cases/{case['id']}/fact-sheets", json=payload).json()
    assert client.post(f"/api/cases/{case['id']}/fact-sheets/{sheet['id']}/confirm").status_code == 200

    _delivery, text = _export(client, case["id"], "fact-timeline")
    assert "2026-01-10" in text and "签订采购合同" in text
    assert "日期不明" in text and "交付货物" in text


def test_consultation_summary_export(client):
    client_item = client.post("/api/clients", json={"name": "咨询导出客户"}).json()
    consultation = client.post(
        "/api/consultations",
        json={
            "title": "劳动仲裁咨询",
            "client_id": client_item["id"],
            "summary": "员工主张违法解除，需评估仲裁时效。",
        },
    ).json()
    case = client.post(f"/api/consultations/{consultation['id']}/convert", json={}).json()

    _delivery, text = _export(client, case["id"], "consultation-summary")
    assert "劳动仲裁咨询" in text
    assert "员工主张违法解除" in text


def test_template_export_rejects_unknown_and_archived(client):
    case = create_case(client, "导出拒绝案件")
    assert client.post(f"/api/cases/{case['id']}/template-exports/no-such").status_code == 404
    assert (
        client.post("/api/cases/00000000-0000-0000-0000-000000000000/template-exports/material-inventory").status_code
        == 404
    )

    assert client.post(f"/api/cases/{case['id']}/archive").status_code == 200
    assert client.post(f"/api/cases/{case['id']}/template-exports/material-inventory").status_code == 409
