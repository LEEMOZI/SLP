"""C2 Playbook 检查：规则 × 条款的确定性比对"""

from __future__ import annotations

import sqlite3

import pytest

from apps.workbench.backend.playbook_check import PlaybookChecker


@pytest.fixture
def db(client, repository):
    # 迁移由 create_app 启动时执行；借用 client 夹具确保表已建好
    path = repository.db_path
    connection = sqlite3.connect(path)
    connection.execute("PRAGMA foreign_keys = OFF")

    now = "2026-12-10T00:00:00Z"
    connection.execute(
        """
        INSERT INTO materials(
            id, case_id, original_name, format, size_bytes, sha256, storage_key,
            status, current_version_id, created_at, updated_at
        ) VALUES ('m1','c1','合同.pdf','pdf',1,'x','k1','success','v1',?,?)
        """,
        (now, now),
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
    connection.executemany(
        """
        INSERT INTO material_clauses(
            id, parse_version_id, sequence, clause_id, number, title, level,
            content, has_table, locator
        ) VALUES (?,?,?,?,?,?,?,?,?,?)
        """,
        [
            ("mc1", "v1", 1, "clause-1", "第四条", "付款", 1, "甲方应在验收后30日内付款。", 0, "{}"),
            ("mc2", "v1", 2, "clause-2", "第八条", "违约责任", 1, "逾期付款按日万分之五计息。", 0, "{}"),
        ],
    )
    connection.commit()
    connection.close()
    return path


def _rule(connection, name: str, topic: str, severity: str = "HIGH") -> None:
    connection.execute(
        """
        INSERT INTO playbook_rules(
            id, name, category, our_role, clause_topic, rule_text, severity, active, created_at
        ) VALUES (?,?,?,?,?,?,?,1,'2026-12-10T00:00:00Z')
        """,
        (name, name, "PAYMENT_TERMS", None, topic, "规则文本", severity),
    )
    connection.commit()


def test_missing_and_matched(db):
    connection = sqlite3.connect(db)
    _rule(connection, "r-pay", "付款、支付")
    _rule(connection, "r-conf", "保密")
    connection.close()

    result = PlaybookChecker(db).check(case_id="c1", material_id="m1")

    by_name = {item["rule_name"]: item for item in result["findings"]}
    assert by_name["r-pay"]["status"] == "matched"
    assert by_name["r-pay"]["matches"][0]["number"] == "第四条"
    assert by_name["r-conf"]["status"] == "missing"
    assert result["missing_count"] == 1
    assert result["matched_count"] == 1
    assert result["clause_count"] == 2


def test_role_filter(db):
    connection = sqlite3.connect(db)
    connection.execute(
        """
        INSERT INTO playbook_rules(
            id, name, category, our_role, clause_topic, rule_text, severity, active, created_at
        ) VALUES ('r-buyer','r-buyer','PAYMENT_TERMS','BUYER','付款','规则','MEDIUM',1,'2026-12-10T00:00:00Z')
        """
    )
    connection.commit()
    connection.close()

    as_seller = PlaybookChecker(db).check(case_id="c1", material_id="m1", our_role="SELLER")
    assert as_seller["rule_count"] == 0

    as_buyer = PlaybookChecker(db).check(case_id="c1", material_id="m1", our_role="BUYER")
    assert as_buyer["rule_count"] == 1


def test_inactive_rules_ignored(db):
    connection = sqlite3.connect(db)
    connection.execute(
        """
        INSERT INTO playbook_rules(
            id, name, category, our_role, clause_topic, rule_text, severity, active, created_at
        ) VALUES ('r-off','r-off','PAYMENT_TERMS',NULL,'付款','规则','HIGH',0,'2026-12-10T00:00:00Z')
        """
    )
    connection.commit()
    connection.close()

    result = PlaybookChecker(db).check(case_id="c1", material_id="m1")
    assert result["rule_count"] == 0


def test_unknown_material_raises(db):
    with pytest.raises(LookupError):
        PlaybookChecker(db).check(case_id="c1", material_id="nope")


def test_endpoint_requires_material(client):
    case_id = client.post("/api/cases", json={"name": "检查校验"}).json()["id"]
    response = client.post(f"/api/cases/{case_id}/playbook/check", json={})
    assert response.status_code == 422
