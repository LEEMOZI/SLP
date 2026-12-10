"""H4 Playbook 管理：Playbook 规则仓储层"""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any

from .cases import utc_now
from .db import connect as db_connect


def _val(row, key, default=None):
    """sqlite3.Row 没有 .get()，缺失列时返回默认值。"""
    try:
        value = row[key]
    except (IndexError, KeyError):
        return default
    return default if value is None else value


class PlaybookRule:
    """Playbook 规则模型"""

    def __init__(
        self,
        id: str,
        name: str,
        category: str,
        our_role: str | None,
        clause_topic: str,
        rule_text: str,
        severity: str,
        active: bool,
        created_at: str,
    ):
        self.id = id
        self.name = name
        self.category = category
        self.our_role = our_role
        self.clause_topic = clause_topic
        self.rule_text = rule_text
        self.severity = severity
        self.active = active
        self.created_at = created_at

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "category": self.category,
            "our_role": self.our_role,
            "clause_topic": self.clause_topic,
            "rule_text": self.rule_text,
            "severity": self.severity,
            "active": self.active,
            "created_at": self.created_at,
        }


class PlaybookRepository:
    """Playbook 规则仓储"""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path


    def connect(self):
        return db_connect(self.db_path)

    def get(self, rule_id: str) -> PlaybookRule | None:
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM playbook_rules WHERE id = ?", (rule_id,)).fetchone()
        if row is None:
            return None
        return self._from_row(row)

    def list_active(self) -> list[PlaybookRule]:
        """获取所有启用的规则"""
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT * FROM playbook_rules WHERE active = 1 ORDER BY created_at DESC"
            ).fetchall()
        return [self._from_row(row) for row in rows]

    def list_all(self, category: str | None = None, active: bool | None = None) -> list[PlaybookRule]:
        """获取规则列表"""
        with self.connect() as connection:
            if category and active is not None:
                rows = connection.execute(
                    "SELECT * FROM playbook_rules WHERE category = ? AND active = ? ORDER BY created_at DESC",
                    (category, 1 if active else 0),
                ).fetchall()
            elif category:
                rows = connection.execute(
                    "SELECT * FROM playbook_rules WHERE category = ? ORDER BY created_at DESC",
                    (category,),
                ).fetchall()
            elif active is not None:
                rows = connection.execute(
                    "SELECT * FROM playbook_rules WHERE active = ? ORDER BY created_at DESC",
                    (1 if active else 0,),
                ).fetchall()
            else:
                rows = connection.execute("SELECT * FROM playbook_rules ORDER BY created_at DESC").fetchall()
        return [self._from_row(row) for row in rows]

    def create(
        self,
        name: str,
        category: str,
        clause_topic: str,
        rule_text: str,
        our_role: str | None = None,
        severity: str = "MEDIUM",
        active: bool = True,
    ) -> PlaybookRule:
        rule_id = str(uuid.uuid4())
        now = utc_now()

        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO playbook_rules(
                    id, name, category, our_role, clause_topic, rule_text, severity, active, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (rule_id, name, category, our_role, clause_topic, rule_text, severity, 1 if active else 0, now),
            )
        return self.get(rule_id)

    def update(
        self,
        rule_id: str,
        name: str | None = None,
        category: str | None = None,
        our_role: str | None = None,
        clause_topic: str | None = None,
        rule_text: str | None = None,
        severity: str | None = None,
        active: bool | None = None,
    ) -> PlaybookRule:
        with self.connect() as connection:
            updates = []
            params = []

            if name is not None:
                updates.append("name = ?")
                params.append(name)
            if category is not None:
                updates.append("category = ?")
                params.append(category)
            if our_role is not None:
                updates.append("our_role = ?")
                params.append(our_role)
            if clause_topic is not None:
                updates.append("clause_topic = ?")
                params.append(clause_topic)
            if rule_text is not None:
                updates.append("rule_text = ?")
                params.append(rule_text)
            if severity is not None:
                updates.append("severity = ?")
                params.append(severity)
            if active is not None:
                updates.append("active = ?")
                params.append(1 if active else 0)

            if not updates:
                return self.get(rule_id)

            params.append(rule_id)
            connection.execute(
                f"UPDATE playbook_rules SET {', '.join(updates)} WHERE id = ?",
                params,
            )
        return self.get(rule_id)

    def delete(self, rule_id: str) -> bool:
        with self.connect() as connection:
            result = connection.execute("DELETE FROM playbook_rules WHERE id = ?", (rule_id,))
            return result.rowcount > 0

    def _from_row(self, row: Any) -> PlaybookRule:
        return PlaybookRule(
            id=row["id"],
            name=row["name"],
            category=row["category"],
            our_role=_val(row, "our_role"),
            clause_topic=row["clause_topic"],
            rule_text=row["rule_text"],
            severity=row["severity"],
            active=bool(row["active"]),
            created_at=row["created_at"],
        )
