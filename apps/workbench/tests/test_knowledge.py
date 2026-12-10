"""D2 跨案知识库：材料段落与检索证据的关键词检索"""

from __future__ import annotations

import sqlite3

import pytest

from apps.workbench.backend.knowledge import KnowledgeRepository


@pytest.fixture
def seeded(client, repository):
    case_id = client.post("/api/cases", json={"name": "知识库案件甲"}).json()["id"]
    other_case = client.post("/api/cases", json={"name": "知识库案件乙"}).json()["id"]

    connection = sqlite3.connect(repository.db_path)
    connection.execute("PRAGMA foreign_keys = OFF")
    now = "2026-12-10T00:00:00Z"
    connection.execute(
        """
        INSERT INTO materials(
            id, case_id, original_name, format, size_bytes, sha256, storage_key,
            status, current_version_id, created_at, updated_at
        ) VALUES ('m1',?,'劳动合同.pdf','pdf',1,'h1','k-m1','success','v1',?,?)
        """,
        (case_id, now, now),
    )
    connection.execute(
        """
        INSERT INTO material_parse_versions(
            id, material_id, task_id, attempt_id, parser_version, status,
            segment_count, char_count, coverage, created_at
        ) VALUES ('v1','m1','t1','a1','p','success',1,100,'{}',?)
        """,
        (now,),
    )
    connection.execute(
        """
        INSERT INTO material_segments(
            id, parse_version_id, sequence, text, status, locator
        ) VALUES ('seg-1','v1',1,'试用期不得超过六个月，违反者需支付赔偿金。','ok','{"paragraph":"3"}')
        """
    )
    connection.execute(
        """
        INSERT INTO evidence_items(
            id, case_id, task_id, attempt_id, group_name, source, title,
            source_label, excerpt, content, hit_reason, match_type, rank, locator, created_at
        ) VALUES ('ev-1',?,'t1','a1','法律依据','law','劳动合同法第十九条',
                  '劳动合同法','试用期最长六个月','试用期最长不得超过六个月。','关键词命中','exact',1,'{"article":"第十九条"}','2026-12-10T00:00:00Z')
        """,
        (other_case,),
    )
    connection.commit()
    connection.close()

    return {"repository": repository, "case_id": case_id, "other_case": other_case}


def test_search_material_segment(seeded):
    repo = KnowledgeRepository(seeded["repository"].db_path)
    results = repo.search("试用期")
    assert results, "应命中材料段落"
    hit = next(item for item in results if item["kind"] == "material_segment")
    assert hit["case_name"] == "知识库案件甲"
    assert hit["source_id"] == "seg-1"
    assert "试用期" in hit["snippet"]
    assert hit["locator"] == {"paragraph": "3"}


def test_search_evidence(seeded):
    repo = KnowledgeRepository(seeded["repository"].db_path)
    results = repo.search("六个月")
    kinds = {item["kind"] for item in results}
    assert "evidence" in kinds
    evidence = next(item for item in results if item["kind"] == "evidence")
    assert evidence["case_name"] == "知识库案件乙"
    assert evidence["locator"] == {"article": "第十九条"}


def test_short_query_returns_empty(seeded):
    repo = KnowledgeRepository(seeded["repository"].db_path)
    assert repo.search("试") == []


def test_no_match_returns_empty(seeded):
    repo = KnowledgeRepository(seeded["repository"].db_path)
    assert repo.search("不存在的关键词") == []


def test_endpoint_returns_results(client, seeded):
    response = client.get("/api/knowledge/search", params={"q": "试用期"})
    assert response.status_code == 200
    body = response.json()
    assert isinstance(body, list)
    assert any(item["case_name"] == "知识库案件甲" for item in body)
