"""R4 修订导出 API：审查风险 → DOCX 修订版交付（含显式建议覆盖与拒绝路径）。"""

import hashlib
import io
import zipfile

import pytest
from docx import Document as DocxDocument
from fastapi.testclient import TestClient

from apps.workbench.backend.app import create_app
from conftest import StubHealthChecker
from test_contract_reviews import ReviewGateway
from test_materials import create_case, wait_for_task


@pytest.fixture
def redline_client(repository):
    gateway = ReviewGateway()
    with TestClient(
        create_app(
            repository=repository,
            health_checker=StubHealthChecker(),
            capability_gateway=gateway,
        )
    ) as client:
        yield client


def _docx_bytes(paragraphs):
    document = DocxDocument()
    for text in paragraphs:
        document.add_paragraph(text)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def _upload_docx(client, case_id, paragraphs, name="contract.docx"):
    return client.post(
        f"/api/cases/{case_id}/materials",
        files={
            "file": (
                name,
                _docx_bytes(paragraphs),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )


def _prepare_review(client, paragraphs, title="服务合同审查"):
    case = create_case(client, f"R4 修订-{title}")
    uploaded = _upload_docx(client, case["id"], paragraphs)
    assert uploaded.status_code == 201, uploaded.text
    wait_for_task(client, uploaded.json()["task"]["id"], {"completed"})
    material_id = uploaded.json()["material"]["id"]

    review = client.post(
        f"/api/cases/{case['id']}/reviews",
        json={
            "material_id": material_id,
            "title": title,
            "contract_type": "服务合同",
            "focus_points": "违约金 / 争议解决",
        },
    )
    assert review.status_code == 201, review.text
    review_id = review.json()["review"]["id"]
    generated = client.post(f"/api/reviews/{review_id}/generate")
    assert generated.status_code == 201, generated.text
    wait_for_task(client, generated.json()["id"], {"completed"})
    assert client.post(f"/api/reviews/{review_id}/confirm").status_code == 200
    return case, material_id, review_id


def _material_path(repository, material_id):
    with repository.connect() as connection:
        key = connection.execute(
            "SELECT storage_key FROM materials WHERE id = ?", (material_id,)
        ).fetchone()["storage_key"]
    return repository.db_path.parent / "files" / key


def _document_xml(content: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        return archive.read("word/document.xml").decode("utf-8")


def _comments_xml(content: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        names = set(archive.namelist())
        if "word/comments.xml" not in names:
            return ""
        return archive.read("word/comments.xml").decode("utf-8")


RISK_PARAGRAPHS = [
    "第 12 条违约金比例过高，违约金为合同总额的 30%。",
    "第 8 条争议解决仅约定仲裁，未约定诉讼管辖。",
    "双方未约定通知送达地址。",
]


def test_redline_from_risks_creates_delivery(redline_client, repository):
    client = redline_client
    _case, material_id, review_id = _prepare_review(client, RISK_PARAGRAPHS)
    source = _material_path(repository, material_id)
    before = hashlib.sha256(source.read_bytes()).hexdigest()

    response = client.post(f"/api/reviews/{review_id}/redline")
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["delivery"]["kind"] == "redline"
    assert body["delivery"]["format"] == "docx"
    assert body["report"]["applied"] == 3
    assert body["report"]["skipped"] == 0

    download = client.get(f"/api/deliveries/{body['delivery']['id']}/download")
    assert download.status_code == 200
    xml = _document_xml(download.content)
    assert "<w:ins " in xml and "<w:del " in xml
    comments = _comments_xml(download.content)
    assert "风险：" in comments and "来源：" in comments

    assert hashlib.sha256(source.read_bytes()).hexdigest() == before  # 原件不变

    deliveries = client.get(f"/api/cases/{body['delivery']['case_id']}/deliveries").json()
    assert any(item["kind"] == "redline" for item in deliveries["items"])


def test_explicit_suggestions_override_risks(redline_client):
    client = redline_client
    _case, _material_id, review_id = _prepare_review(
        client, ["甲方应在收到发票后三十日内付款。"]
    )

    response = client.post(
        f"/api/reviews/{review_id}/redline",
        json={
            "suggestions": [
                {
                    "find": "三十日",
                    "replace": "六十日",
                    "reason": "现金流安排",
                    "risk": "中等",
                    "source": "内部审查意见",
                }
            ]
        },
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["report"]["applied"] == 1
    xml = _document_xml(
        client.get(f"/api/deliveries/{body['delivery']['id']}/download").content
    )
    assert "六十日" in xml and "三十日" in xml


def test_non_docx_material_is_rejected(redline_client):
    client = redline_client
    case = create_case(client, "R4 非 DOCX 拒绝")
    uploaded = client.post(
        f"/api/cases/{case['id']}/materials",
        files={"file": ("notes.txt", "三十日".encode(), "text/plain")},
    )
    assert uploaded.status_code == 201, uploaded.text
    wait_for_task(client, uploaded.json()["task"]["id"], {"completed"})
    material_id = uploaded.json()["material"]["id"]
    review = client.post(
        f"/api/cases/{case['id']}/reviews",
        json={"material_id": material_id, "title": "文本审查", "contract_type": "其他"},
    ).json()
    review_id = review["review"]["id"]
    generated = client.post(f"/api/reviews/{review_id}/generate")
    wait_for_task(client, generated.json()["id"], {"completed"})
    client.post(f"/api/reviews/{review_id}/confirm")

    response = client.post(f"/api/reviews/{review_id}/redline")
    assert response.status_code == 422
    assert "DOCX" in response.json()["detail"]["message"]


def test_no_applicable_suggestions_returns_422(redline_client):
    client = redline_client
    _case, _material_id, review_id = _prepare_review(
        client, ["这份合同没有与风险清单匹配的条款文本。"]
    )

    response = client.post(f"/api/reviews/{review_id}/redline")
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "no_redline_applied"
    assert detail["report"]["applied"] == 0


# ---------------------------------------------------------------------------
# 逐条决策（接受/编辑/驳回）与版本轨迹
# ---------------------------------------------------------------------------


def test_risk_decisions_upsert_and_validation(redline_client):
    client = redline_client
    _case, _material_id, review_id = _prepare_review(client, RISK_PARAGRAPHS)

    empty = client.get(f"/api/reviews/{review_id}/decisions").json()
    assert empty == {"items": [], "total": 0}

    accepted = client.put(
        f"/api/reviews/{review_id}/decisions/0", json={"decision": "accept"}
    )
    assert accepted.status_code == 200
    assert accepted.json()["decision"] == "accept"

    edited = client.put(
        f"/api/reviews/{review_id}/decisions/1",
        json={"decision": "edit", "revision": "经编辑的第八条全文。"},
    )
    assert edited.status_code == 200
    assert edited.json()["revision"] == "经编辑的第八条全文。"

    rejected = client.put(
        f"/api/reviews/{review_id}/decisions/2",
        json={"decision": "reject", "reason": "商业上接受该风险"},
    )
    assert rejected.status_code == 200
    assert rejected.json()["reason"] == "商业上接受该风险"

    # 同一风险 upsert 覆盖
    changed = client.put(
        f"/api/reviews/{review_id}/decisions/0",
        json={"decision": "reject", "reason": "改为驳回"},
    )
    assert changed.json()["decision"] == "reject"
    listed = client.get(f"/api/reviews/{review_id}/decisions").json()
    assert listed["total"] == 3

    edit_without_revision = client.put(
        f"/api/reviews/{review_id}/decisions/1", json={"decision": "edit"}
    )
    assert edit_without_revision.status_code == 422
    reject_without_reason = client.put(
        f"/api/reviews/{review_id}/decisions/1", json={"decision": "reject"}
    )
    assert reject_without_reason.status_code == 422
    assert (
        client.put(f"/api/reviews/{review_id}/decisions/99", json={"decision": "accept"})
        .status_code
        == 404
    )


def test_redline_respects_decisions(redline_client):
    client = redline_client
    _case, _material_id, review_id = _prepare_review(client, RISK_PARAGRAPHS)

    assert client.put(
        f"/api/reviews/{review_id}/decisions/0",
        json={"decision": "reject", "reason": "接受该风险"},
    ).status_code == 200
    assert client.put(
        f"/api/reviews/{review_id}/decisions/1",
        json={"decision": "edit", "revision": "经编辑的第八条全文。"},
    ).status_code == 200
    assert client.put(
        f"/api/reviews/{review_id}/decisions/2", json={"decision": "accept"}
    ).status_code == 200

    response = client.post(f"/api/reviews/{review_id}/redline")
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["report"]["applied"] == 2  # reject 的 0 被排除

    xml = _document_xml(
        client.get(f"/api/deliveries/{body['delivery']['id']}/download").content
    )
    assert "经编辑的第八条全文。" in xml
    assert "第 12 条 违约金以实际损失的 1.3 倍为限。" not in xml  # 被驳回
