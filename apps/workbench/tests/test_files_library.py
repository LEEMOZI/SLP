"""文件总览：索引上传材料与任务生成交付物，校验筛选、下载与原路径。"""

from urllib.parse import unquote

from apps.workbench.backend.db import connect as db_connect


def _create_case(client, name: str) -> dict:
    response = client.post("/api/cases", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()


def _upload(client, case_id: str, filename: str, content: bytes) -> dict:
    response = client.post(
        f"/api/cases/{case_id}/materials",
        files={"file": (filename, content, "text/plain")},
    )
    assert response.status_code == 201, response.text
    return response.json()["material"]


def test_upload_listing_filters_and_download(client):
    case = _create_case(client, "文件索引-上传")
    material = _upload(client, case["id"], "起诉状草稿.txt", b"hello-file")

    listing = client.get("/api/files").json()
    assert listing["total"] == 1
    assert listing["uploads"] == 1
    assert listing["generated"] == 0
    assert listing["exts"] == {"text": 1}

    item = listing["items"][0]
    assert item["id"] == f"upload:{material['id']}"
    assert item["source"] == "upload"
    assert item["name"] == "起诉状草稿.txt"
    assert item["filename"] == "起诉状草稿.txt"
    assert item["ext"] == "txt"
    assert item["type_group"] == "text"
    assert item["case_id"] == case["id"]
    assert item["case_name"] == case["name"]
    assert item["category"] == "材料"
    assert item["available"] is True
    assert item["storage_hint"].endswith("original.txt")
    assert item["path"].endswith("original.txt")
    assert item["modified_at"]

    assert client.get("/api/files", params={"ext": "pdf"}).json()["total"] == 0
    assert client.get("/api/files", params={"ext": "text"}).json()["total"] == 1
    assert client.get("/api/files", params={"ext": "txt"}).json()["total"] == 1
    assert client.get("/api/files", params={"ext": "doc"}).json()["total"] == 0
    assert client.get("/api/files", params={"source": "generated"}).json()["total"] == 0
    assert client.get("/api/files", params={"source": "upload"}).json()["total"] == 1
    assert client.get("/api/files", params={"q": "起诉"}).json()["total"] == 1
    assert client.get("/api/files", params={"q": "不存在"}).json()["total"] == 0
    # 搜索命中案件名
    assert client.get("/api/files", params={"q": "文件索引-上传"}).json()["total"] == 1
    assert client.get("/api/files", params={"case_id": case["id"]}).json()["total"] == 1
    assert client.get("/api/files", params={"source": "bogus"}).status_code == 422

    download = client.get(f"/api/files/upload:{material['id']}/download")
    assert download.status_code == 200
    assert download.content == b"hello-file"
    assert "起诉状草稿.txt" in unquote(download.headers["content-disposition"])


def test_generated_listing_download_and_missing_file(client, repository, tmp_path):
    case = _create_case(client, "文件索引-生成")
    delivery_id = "delivery-file-test"
    storage_key = f"deliveries/{delivery_id}.docx"
    path = tmp_path / "files" / storage_key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"generated-docx")

    with db_connect(repository.db_path) as connection:
        connection.execute(
            """
            INSERT INTO delivery_versions (
                id, case_id, summary_id, version_id, summary_title, version_number,
                format, status, storage_key, sha256, size_bytes, facts, issues,
                exported_at, kind
            ) VALUES (?, ?, NULL, ?, ?, 1, 'docx', 'official', ?, '', 13, '{}', '[]', ?, 'summary')
            """,
            (
                delivery_id,
                case["id"],
                "version-file-test",
                "合同审查要点",
                storage_key,
                "2026-12-11T10:00:00.000Z",
            ),
        )

    listing = client.get("/api/files", params={"source": "generated"}).json()
    assert listing["generated"] == 1
    assert listing["uploads"] == 0
    assert listing["exts"] == {"doc": 1}

    item = listing["items"][0]
    assert item["id"] == f"generated:{delivery_id}"
    assert item["source"] == "generated"
    assert item["category"] == "研究摘要"
    assert item["type_group"] == "doc"
    assert item["version"] == 1
    assert item["status"] == "official"
    assert item["filename"] == "合同审查要点_v1_summary_official.docx"
    assert item["created_at"] == "2026-12-11T10:00:00.000Z"
    assert item["modified_at"]
    assert item["path"].endswith(f"{delivery_id}.docx")
    assert item["available"] is True
    assert client.get("/api/files", params={"ext": "doc"}).json()["total"] == 1
    assert client.get("/api/files", params={"ext": "ppt"}).json()["total"] == 0

    download = client.get(f"/api/files/generated:{delivery_id}/download")
    assert download.status_code == 200
    assert download.content == b"generated-docx"

    # 原文件被移走后仍保留索引，但标记不可用且下载 404
    path.unlink()
    missing = client.get("/api/files", params={"source": "generated"}).json()["items"][0]
    assert missing["available"] is False
    assert client.get(f"/api/files/generated:{delivery_id}/download").status_code == 404


def test_reveal_file_in_folder(client, monkeypatch):
    import apps.workbench.backend.app as app_module

    case = _create_case(client, "文件索引-定位")
    material = _upload(client, case["id"], "定位测试.txt", b"reveal")
    calls: list[list[str]] = []
    monkeypatch.setattr(app_module.subprocess, "Popen", lambda command: calls.append(command))

    response = client.post(f"/api/files/upload:{material['id']}/reveal")
    assert response.status_code == 200
    body = response.json()
    assert body["revealed"] is True
    assert body["name"] == "定位测试.txt"
    assert "/files/" in body["folder"]
    assert calls
    assert body["folder"] in " ".join(calls[0])

    assert client.post("/api/files/open:bogus/reveal").status_code == 404


def test_unknown_file_id(client):
    assert client.get("/api/files/open:bogus/download").status_code == 404
    assert client.post("/api/files/open:bogus/open").status_code == 404
    assert client.post("/api/files/open:bogus/reveal").status_code == 404
