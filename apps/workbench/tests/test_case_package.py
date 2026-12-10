"""D3 案件包：导出与导入"""

from __future__ import annotations


def _setup(client):
    case_id = client.post(
        "/api/cases",
        json={"name": "包导出案件", "case_no": "2026-001", "case_type": "民事"},
    ).json()["id"]
    client.post(
        f"/api/cases/{case_id}/deadlines",
        json={"title": "举证期限", "due_date": "2099-01-01"},
    )
    table = client.post(
        f"/api/cases/{case_id}/extraction-tables",
        json={"name": "关键条款", "columns": [{"key": "amount", "label": "金额"}]},
    ).json()
    client.put(
        f"/api/extraction-tables/{table['id']}/cells",
        json={"row_key": "m1", "row_label": "合同.pdf", "column_key": "amount", "value": "120 万"},
    )
    return case_id


def test_export_shape(client):
    case_id = _setup(client)
    response = client.get(f"/api/cases/{case_id}/package")
    assert response.status_code == 200
    package = response.json()
    assert package["format"] == "slp-case-package"
    assert package["version"] == 1
    assert package["case"]["name"] == "包导出案件"
    assert len(package["deadlines"]) == 1
    assert len(package["extraction_tables"]) == 1
    assert package["extraction_tables"][0]["cells"][0]["value"] == "120 万"
    # 必须明确声明不含原件
    assert "materials_binary" in package["excludes"]


def test_export_unknown_case(client):
    assert client.get("/api/cases/no-such/package").status_code == 404


def test_import_roundtrip(client):
    case_id = _setup(client)
    package = client.get(f"/api/cases/{case_id}/package").json()

    imported = client.post("/api/cases/import", json={"package": package})
    assert imported.status_code == 201, imported.text
    body = imported.json()
    assert body["deadlines"] == 1
    assert body["cells"] == 1

    new_case_id = body["case_id"]
    assert new_case_id != case_id
    exported_again = client.get(f"/api/cases/{new_case_id}/package").json()
    assert exported_again["case"]["case_no"] == "2026-001"
    assert exported_again["deadlines"][0]["title"] == "举证期限"
    assert exported_again["extraction_tables"][0]["cells"][0]["value"] == "120 万"


def test_rejects_foreign_package(client):
    response = client.post("/api/cases/import", json={"format": "other", "case": {"name": "x"}})
    assert response.status_code == 422


def test_rejects_future_version(client):
    response = client.post(
        "/api/cases/import",
        json={"format": "slp-case-package", "version": 99, "case": {"name": "x"}},
    )
    assert response.status_code == 422


def test_rejects_missing_name(client):
    response = client.post("/api/cases/import", json={"format": "slp-case-package", "version": 1, "case": {}})
    assert response.status_code == 422
