import re
import sqlite3

import pytest
import zstandard
from fastapi.testclient import TestClient

from apps.capability_adapter import judgments as judgments_module
from apps.capability_adapter.app import create_app
from apps.capability_adapter.judgments import BlobInvalidReference, BlobReader, JudgmentEngine

CJK_RE = re.compile(r"([\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+)")


def seg(text):
    return CJK_RE.sub(lambda match: " ".join(match.group(1)), text or "")


DDL = """
CREATE TABLE docs (
    id INTEGER PRIMARY KEY,
    ah TEXT, ajmc TEXT, fy TEXT, ssdq TEXT, ajlx TEXT, slcx TEXT,
    cprq TEXT, dsr TEXT, ay TEXT, fl TEXT, nr_zst BLOB, nr_len INTEGER, md5 TEXT
);
CREATE VIRTUAL TABLE docs_fts USING fts5(
    ah, fy, ssdq, ajlx, slcx, dsr, ay, fl, nr,
    content='', contentless_delete=0, tokenize='unicode61'
);
CREATE TABLE progress (k TEXT PRIMARY KEY, v TEXT);
INSERT INTO progress VALUES ('done', '1');
"""


def make_db(root, year, rows):
    path = root / f"judgments_{year}.db"
    connection = sqlite3.connect(path)
    connection.executescript(DDL)
    compressor = zstandard.ZstdCompressor()
    for row in rows:
        text = row["text"]
        values = (
            row["id"],
            row.get("case_number", "{}-1".format(row["id"])),
            row.get("title", "示例民事判决书"),
            row.get("court", "北京市测试人民法院"),
            row.get("region", "北京市"),
            row.get("case_type", "民事案件"),
            row.get("procedure", "一审"),
            row.get("date", f"{year}-01-01"),
            row.get("parties", "甲、乙"),
            row.get("cause", "民间借贷纠纷"),
            row.get("laws", "民法典"),
            compressor.compress(text.encode("utf-8")),
            len(text),
            "md5-{}".format(row["id"]),
        )
        connection.execute("INSERT INTO docs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", values)
        fts_values = (
            row["id"],
            seg(values[1]),
            seg(values[3]),
            seg(values[4]),
            seg(values[5]),
            seg(values[6]),
            seg(values[8]),
            seg(values[9]),
            seg(values[10]),
            seg(text),
        )
        connection.execute(
            "INSERT INTO docs_fts(rowid,ah,fy,ssdq,ajlx,slcx,dsr,ay,fl,nr) VALUES (?,?,?,?,?,?,?,?,?,?)",
            fts_values,
        )
    connection.commit()
    connection.close()
    return path


@pytest.fixture
def judgment_client(tmp_path, monkeypatch):
    root = tmp_path / "judgments"
    root.mkdir()
    make_db(
        root,
        2020,
        [
            {"id": 1, "text": "民间借贷 利息 约定有效", "court": "北京市第一人民法院"},
            {
                "id": 2,
                "text": "买卖合同 违约金 利息",
                "court": "上海市第二人民法院",
                "cause": "买卖合同纠纷",
            },
        ],
    )
    make_db(
        root,
        2021,
        [
            {"id": 1, "text": "民间借贷 利息 司法解释", "court": "北京市第三人民法院"},
        ],
    )
    monkeypatch.setenv("SLP_JUDGMENT_DB_DIR", str(root))
    monkeypatch.setenv("SLP_JUDGMENT_SEARCH_WORKERS", "2")
    return TestClient(create_app()), root


def test_and_search_filters_and_full_source_read(judgment_client):
    client, _ = judgment_client
    response = client.post(
        "/v1/search/judgments",
        json={
            "query": "民间借贷 利息",
            "year_from": 2020,
            "year_to": 2021,
            "court": "北京市",
            "cause": "民间借贷",
            "limit": 10,
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "success"
    assert len(body["results"]) == 2
    assert all(item["match_type"] == "and" for item in body["results"])
    assert all(item["metadata"]["court"].startswith("北京市") for item in body["results"])
    assert body["coverage"]["completed"] == 2
    assert body["coverage"]["empty"] == 0
    assert body["coverage"]["failed"] == 0
    assert body["coverage"]["timeout"] == 0
    assert body["executed_queries"]

    first = body["results"][0]
    source = client.post("/v1/judgments/source", json=first["source_ref"])
    assert source.status_code == 200
    full = source.json()
    assert full["status"] == "success"
    assert "民间借贷" in full["content"]
    assert full["source_ref"] == first["source_ref"]
    assert full["metadata"]["case_number"]


def test_and_zero_hits_falls_back_to_or_with_partial_match(judgment_client):
    client, _ = judgment_client
    body = client.post(
        "/v1/search/judgments",
        json={"query": "民间借贷 不存在词", "year_from": 2020, "year_to": 2020},
    ).json()

    assert body["results"]
    assert all(item["match_type"] == "or" for item in body["results"])
    assert all(item["partial_match"] for item in body["results"])
    database = body["coverage"]["databases"][0]
    assert database["match_type"] == "or"
    assert database["partial_match"] is True
    assert [item["mode"] for item in body["executed_queries"]] == ["and", "or"]


def test_successful_zero_hits_is_empty_coverage(judgment_client):
    client, _ = judgment_client
    body = client.post(
        "/v1/search/judgments",
        json={"query": "完全不存在", "year_from": 2021, "year_to": 2021},
    ).json()
    assert body["status"] == "success"
    assert body["results"] == []
    assert body["coverage"]["status"] == "completed"
    assert body["coverage"]["empty"] == 1


def test_one_broken_database_does_not_block_other_years(judgment_client):
    client, root = judgment_client
    broken = root / "judgments_2019.db"
    connection = sqlite3.connect(broken)
    connection.execute("CREATE TABLE progress (k TEXT PRIMARY KEY, v TEXT)")
    connection.execute("INSERT INTO progress VALUES ('done', '1')")
    connection.commit()
    connection.close()

    body = client.post(
        "/v1/search/judgments",
        json={"query": "民间借贷", "year_from": 2019, "year_to": 2021, "limit": 10},
    ).json()

    assert body["status"] == "partial"
    assert body["results"]
    assert body["coverage"]["failed"] == 1
    failed = next(item for item in body["coverage"]["databases"] if item["year"] == 2019)
    assert failed["status"] == "failed"
    assert failed["error"]["code"] == "database_failed"
    assert str(broken) not in response_text(body)


def response_text(body):
    import json

    return json.dumps(body, ensure_ascii=False)


def test_timeout_has_per_database_coverage_and_no_fake_executed_query(tmp_path):
    root = tmp_path / "judgments"
    root.mkdir()
    make_db(root, 2020, [{"id": 1, "text": "民间借贷 利息"}])
    engine = JudgmentEngine(root, deadline_s=0, workers=1)

    body = engine.search("民间借贷")

    assert body["status"] == "failed"
    assert body["results"] == []
    assert body["coverage"]["timeout"] == 1
    assert body["coverage"]["databases"][0]["status"] == "timeout"
    assert body["executed_queries"] == []
    assert body["error"]["code"] == "all_databases_unavailable"


def test_source_rejects_nonexistent_and_non_strict_references(judgment_client):
    client, _ = judgment_client
    assert client.post("/v1/judgments/source", json={"year": 1999, "rowid": 1}).status_code == 404
    for year in ("../../2020", "2020", 20201):
        response = client.post("/v1/judgments/source", json={"year": year, "rowid": 1})
        assert response.status_code == 422
    assert client.post("/v1/judgments/source", json={"year": 2020, "rowid": "1 OR 1=1"}).status_code == 422
    assert client.post("/v1/judgments/source", json={"year": 2020, "rowid": 0}).status_code == 422


EXTERNAL_DDL = """
CREATE TABLE docs (
    id INTEGER PRIMARY KEY,
    ah TEXT, ajmc TEXT, fy TEXT, ssdq TEXT, ajlx TEXT, slcx TEXT,
    cprq TEXT, dsr TEXT, ay TEXT, fl TEXT, nr_pack TEXT, nr_off INTEGER, nr_plen INTEGER,
    nr_len INTEGER, md5 TEXT
);
CREATE VIRTUAL TABLE docs_fts USING fts5(
    ah, fy, ssdq, ajlx, slcx, dsr, ay, fl, nr,
    content='', contentless_delete=0, tokenize='unicode61'
);
CREATE TABLE progress (k TEXT PRIMARY KEY, v TEXT);
INSERT INTO progress VALUES ('done', '1');
"""


def make_external_db(root, blobs_root, year, rows):
    """复刻 2026-12-08 迁移后的结构：正文在 NAS pack 文件，库里只存偏移。"""
    path = root / f"judgments_{year}.db"
    pack_dir = blobs_root / str(year)
    pack_dir.mkdir(parents=True, exist_ok=True)
    pack_name = f"blobs_{year}_0001.pack"
    connection = sqlite3.connect(path)
    connection.executescript(EXTERNAL_DDL)
    compressor = zstandard.ZstdCompressor()
    with open(pack_dir / pack_name, "wb") as pack:
        for row in rows:
            text = row["text"]
            compressed = compressor.compress(text.encode("utf-8"))
            offset = pack.tell()
            pack.write(compressed)
            values = (
                row["id"],
                row.get("case_number", "{}-1".format(row["id"])),
                row.get("title", "示例民事判决书"),
                row.get("court", "北京市测试人民法院"),
                row.get("region", "北京市"),
                row.get("case_type", "民事案件"),
                row.get("procedure", "一审"),
                row.get("date", f"{year}-01-01"),
                row.get("parties", "甲、乙"),
                row.get("cause", "民间借贷纠纷"),
                row.get("laws", "民法典"),
                pack_name,
                offset,
                len(compressed),
                len(text),
                "md5-{}".format(row["id"]),
            )
            connection.execute("INSERT INTO docs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", values)
            connection.execute(
                "INSERT INTO docs_fts(rowid,ah,fy,ssdq,ajlx,slcx,dsr,ay,fl,nr) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (
                    row["id"],
                    seg(values[1]),
                    seg(values[3]),
                    seg(values[4]),
                    seg(values[5]),
                    seg(values[6]),
                    seg(values[8]),
                    seg(values[9]),
                    seg(values[10]),
                    seg(text),
                ),
            )
    connection.commit()
    connection.close()
    return path


def test_external_blob_schema_search_and_source_read(tmp_path, monkeypatch):
    root = tmp_path / "judgments"
    blobs = tmp_path / "blobs"
    root.mkdir()
    make_external_db(
        root,
        blobs,
        2021,
        [
            {"id": 1, "text": "民间借贷 利息 约定有效"},
            {"id": 2, "text": "买卖合同 违约金 过高"},
        ],
    )
    monkeypatch.setenv("SLP_JUDGMENT_DB_DIR", str(root))
    monkeypatch.setenv("SLP_JUDGMENT_BLOB_DIR", str(blobs))
    monkeypatch.setenv("SLP_JUDGMENT_SEARCH_WORKERS", "2")
    client = TestClient(create_app())

    body = client.post("/v1/search/judgments", json={"query": "民间借贷 利息"}).json()
    assert body["status"] == "success"
    assert len(body["results"]) == 1
    assert "民间借贷" in body["results"][0]["excerpt"]
    assert body["nas_offline"] == 0
    assert body["coverage"]["failed"] == 0

    source = client.post("/v1/judgments/source", json=body["results"][0]["source_ref"])
    assert source.status_code == 200
    assert "民间借贷 利息 约定有效" in source.json()["content"]


def test_external_blob_schema_degrades_when_nas_offline(tmp_path, monkeypatch):
    root = tmp_path / "judgments"
    blobs = tmp_path / "blobs"
    root.mkdir()
    make_external_db(root, blobs, 2021, [{"id": 1, "text": "民间借贷 利息 约定有效"}])
    monkeypatch.setenv("SLP_JUDGMENT_DB_DIR", str(root))
    monkeypatch.setenv("SLP_JUDGMENT_BLOB_DIR", str(tmp_path / "missing-nas"))
    monkeypatch.setenv("SLP_JUDGMENT_SEARCH_WORKERS", "1")
    client = TestClient(create_app())

    body = client.post("/v1/search/judgments", json={"query": "民间借贷 利息"}).json()
    assert body["status"] == "success"
    assert len(body["results"]) == 1
    assert body["nas_offline"] == 1
    assert "全文暂不可用" in body["results"][0]["excerpt"]
    assert "NAS" in body["fulltext_degraded"]

    source = client.post("/v1/judgments/source", json=body["results"][0]["source_ref"])
    assert source.status_code == 503


def _client_with_external(tmp_path, monkeypatch, rows=None, blob_dir=None):
    root = tmp_path / "judgments"
    blobs = tmp_path / "blobs"
    root.mkdir()
    make_external_db(root, blobs, 2021, rows or [{"id": 1, "text": "民间借贷 利息 约定有效"}])
    monkeypatch.setenv("SLP_JUDGMENT_DB_DIR", str(root))
    monkeypatch.setenv("SLP_JUDGMENT_BLOB_DIR", str(blob_dir or blobs))
    monkeypatch.setenv("SLP_JUDGMENT_SEARCH_WORKERS", "1")
    return root, blobs, TestClient(create_app())


def test_blob_pack_path_traversal_is_rejected(tmp_path, monkeypatch):
    root, blobs, _ = _client_with_external(tmp_path, monkeypatch)
    outside = tmp_path / "outside.pack"
    compressor = zstandard.ZstdCompressor()
    compressed = compressor.compress("外部数据不应被读取".encode())
    outside.write_bytes(compressed)
    connection = sqlite3.connect(root / "judgments_2021.db")
    connection.execute(
        "UPDATE docs SET nr_pack=?, nr_off=0, nr_plen=? WHERE id=1", ("../outside.pack", len(compressed))
    )
    connection.commit()
    connection.close()
    client = TestClient(create_app())

    reader = BlobReader(blobs)
    with pytest.raises(BlobInvalidReference):
        reader.read(2021, "../outside.pack", 0, len(compressed))
    with pytest.raises(BlobInvalidReference):
        reader.read(2021, "/etc/passwd", 0, 10)

    body = client.post("/v1/search/judgments", json={"query": "民间借贷 利息"}).json()
    assert body["results"][0]["fulltext_status"] == "invalid"
    assert "外部数据" not in body["results"][0]["excerpt"]
    source = client.post("/v1/judgments/source", json=body["results"][0]["source_ref"])
    assert source.status_code == 503


def test_blob_pack_symlink_escape_is_rejected(tmp_path, monkeypatch):
    root, blobs, client = _client_with_external(tmp_path, monkeypatch)
    compressor = zstandard.ZstdCompressor()
    compressed = compressor.compress("符号链接外部内容".encode())
    outside = tmp_path / "symlink-target.pack"
    outside.write_bytes(compressed)
    link = blobs / "2021" / "evil.pack"
    link.symlink_to(outside)
    connection = sqlite3.connect(root / "judgments_2021.db")
    connection.execute("UPDATE docs SET nr_pack=?, nr_off=0, nr_plen=? WHERE id=1", ("evil.pack", len(compressed)))
    connection.commit()
    connection.close()

    body = client.post("/v1/search/judgments", json={"query": "民间借贷 利息"}).json()
    assert body["results"][0]["fulltext_status"] == "invalid"
    assert "符号链接外部内容" not in body["results"][0]["excerpt"]
    with pytest.raises(BlobInvalidReference):
        BlobReader(blobs).read(2021, "evil.pack", 0, len(compressed))


def test_blob_truncated_pack_reports_corrupt_and_offline_recovers(tmp_path, monkeypatch):
    root, blobs, client = _client_with_external(tmp_path, monkeypatch)
    pack = blobs / "2021" / "blobs_2021_0001.pack"
    original = pack.read_bytes()
    pack.write_bytes(original[:2])

    body = client.post("/v1/search/judgments", json={"query": "民间借贷 利息"}).json()
    assert body["results"][0]["fulltext_status"] == "corrupt"
    assert "损坏或截断" in body["results"][0]["excerpt"]
    source = client.post("/v1/judgments/source", json=body["results"][0]["source_ref"])
    assert source.status_code == 503
    assert "损坏或截断" in source.json()["detail"]["message"]

    pack.write_bytes(original)
    restored = client.post("/v1/search/judgments", json={"query": "民间借贷 利息"}).json()
    assert restored["results"][0]["fulltext_status"] == "ok"
    assert "民间借贷" in restored["results"][0]["excerpt"]


def test_blob_root_missing_then_mounted_recovers_and_capabilities_report_status(tmp_path, monkeypatch):
    root = tmp_path / "judgments"
    blobs = tmp_path / "blobs"
    root.mkdir()
    make_external_db(root, blobs, 2021, [{"id": 1, "text": "民间借贷 利息 约定有效"}])
    monkeypatch.setenv("SLP_JUDGMENT_DB_DIR", str(root))
    monkeypatch.setenv("SLP_JUDGMENT_BLOB_DIR", str(tmp_path / "not-mounted"))
    monkeypatch.setenv("SLP_JUDGMENT_SEARCH_WORKERS", "1")
    monkeypatch.setattr(judgments_module, "_BLOB_TTL_S", 0.0)
    client = TestClient(create_app())
    if blobs.parent != tmp_path:
        raise AssertionError("unexpected fixture path")

    offline = client.post("/v1/search/judgments", json={"query": "民间借贷 利息"}).json()
    assert offline["results"][0]["fulltext_status"] == "nas_offline"
    capabilities = client.get("/v1/capabilities").json()
    assert capabilities["judgments"]["index"]["status"] == "available"
    assert capabilities["judgments"]["fulltext"]["available"] is False

    # 将可用目录移动到配置的根路径，模拟 NAS 挂载恢复
    configured = tmp_path / "not-mounted"
    blobs.rename(configured)
    # 恢复挂载后无需重建引擎即可恢复全文
    reader = client.app.state.judgment_engine.blobs
    reader._checked_at = 0.0
    restored = client.post("/v1/search/judgments", json={"query": "民间借贷 利息"}).json()
    assert restored["results"][0]["fulltext_status"] == "ok"
    assert "民间借贷" in restored["results"][0]["excerpt"]
    reader.close()


def test_blob_dir_loaded_from_controlled_config_file(tmp_path, monkeypatch):
    root = tmp_path / "judgments"
    blobs = tmp_path / "blobs"
    root.mkdir()
    make_external_db(root, blobs, 2021, [{"id": 1, "text": "民间借贷 利息 约定有效"}])
    config = tmp_path / "judgment_storage.json"
    config.write_text('{"blob_dir": "' + str(blobs) + '"}', encoding="utf-8")
    monkeypatch.setenv("SLP_JUDGMENT_DB_DIR", str(root))
    monkeypatch.setenv("SLP_JUDGMENT_STORAGE_CONFIG", str(config))
    monkeypatch.delenv("SLP_JUDGMENT_BLOB_DIR", raising=False)
    monkeypatch.delenv("JUDGMENT_BLOB_DIR", raising=False)
    monkeypatch.setenv("SLP_JUDGMENT_SEARCH_WORKERS", "1")
    client = TestClient(create_app())

    caps = client.get("/v1/capabilities").json()["judgments"]
    assert caps["fulltext"]["configured"] is True
    assert caps["fulltext"]["root"] == str(blobs.resolve())
    assert caps["fulltext"]["available"] is True
    body = client.post("/v1/search/judgments", json={"query": "民间借贷 利息"}).json()
    assert body["results"][0]["fulltext_status"] == "ok"
