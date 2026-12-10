"""H1 期限中心：期限 CRUD 仓储层"""

from __future__ import annotations

import json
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


class Deadline:
    """期限模型"""

    def __init__(
        self,
        id: str,
        case_id: str,
        source_material_id: str | None,
        title: str,
        deadline_type: str,
        due_date: str,
        reminder_rules: list[str],
        is_completed: bool,
        assignee: str | None,
        created_at: str,
        case_name: str = "",
        task_id: str | None = None,
        task_title: str | None = None,
        task_status: str | None = None,
    ):
        self.id = id
        self.case_id = case_id
        self.source_material_id = source_material_id
        self.title = title
        self.deadline_type = deadline_type
        self.due_date = due_date
        self.reminder_rules = reminder_rules
        self.is_completed = is_completed
        self.assignee = assignee
        self.created_at = created_at
        self.case_name = case_name
        self.task_id = task_id
        self.task_title = task_title
        self.task_status = task_status

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "case_id": self.case_id,
            "source_material_id": self.source_material_id,
            "title": self.title,
            "deadline_type": self.deadline_type,
            "due_date": self.due_date,
            "reminder_rules": self.reminder_rules,
            "is_completed": self.is_completed,
            "assignee": self.assignee,
            "created_at": self.created_at,
            "case_name": self.case_name,
            "task_id": self.task_id,
            "task_title": self.task_title,
            "task_status": self.task_status,
        }


class DeadlineRepository:
    """期限仓储"""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def connect(self):
        return db_connect(self.db_path)

    def get(self, deadline_id: str) -> Deadline | None:
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM deadlines WHERE id = ?", (deadline_id,)).fetchone()
        if row is None:
            return None
        return self._from_row(row)

    def list_by_case(self, case_id: str) -> list[Deadline]:
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT * FROM deadlines WHERE case_id = ? ORDER BY due_date DESC",
                (case_id,),
            ).fetchall()
        return [self._from_row(row) for row in rows]

    def list_all(self, case_id: str | None = None) -> list[Deadline]:
        with self.connect() as connection:
            if case_id:
                rows = connection.execute(
                    """
                    SELECT d.*, t.title AS task_title, t.status AS task_status
                    FROM deadlines d
                    LEFT JOIN tasks t ON t.id = d.task_id
                    WHERE d.case_id = ?
                    ORDER BY d.due_date DESC
                    """,
                    (case_id,),
                ).fetchall()
            else:
                rows = connection.execute(
                    """
                    SELECT d.*, c.name AS case_name,
                           t.title AS task_title, t.status AS task_status
                    FROM deadlines d
                    JOIN cases c ON d.case_id = c.id
                    LEFT JOIN tasks t ON t.id = d.task_id
                    ORDER BY d.due_date DESC
                    """
                ).fetchall()
        return [self._from_row(row) for row in rows]

    def count_unread(self) -> int:
        """统计未完成且未逾期的期限数量"""
        with self.connect() as connection:
            row = connection.execute(
                """
                SELECT COUNT(*) as count FROM deadlines 
                WHERE is_completed = 0 
                AND due_date >= date('now')
                """
            ).fetchone()
        return row["count"] if row else 0

    def create(
        self,
        case_id: str,
        source_material_id: str | None,
        title: str,
        deadline_type: str = "CONTRACTUAL",
        due_date: str = "",
        reminder_rules: list[str] | None = None,
        assignee: str | None = None,
        task_id: str | None = None,
    ) -> Deadline:
        deadline_id = str(uuid.uuid4())
        now = utc_now()
        reminder_rules = reminder_rules or ["30d", "7d", "1d"]

        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO deadlines(
                    id, case_id, source_material_id, title, deadline_type,
                    due_date, reminder_rules, is_completed, assignee, task_id, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
                """,
                (
                    deadline_id,
                    case_id,
                    source_material_id,
                    title,
                    deadline_type,
                    due_date,
                    json.dumps(reminder_rules, ensure_ascii=False),
                    assignee,
                    task_id,
                    now,
                ),
            )
        return self.get(deadline_id)

    def update(
        self,
        deadline_id: str,
        title: str | None = None,
        deadline_type: str | None = None,
        due_date: str | None = None,
        reminder_rules: list[str] | None = None,
        is_completed: bool | None = None,
        assignee: str | None = None,
        task_id: str | None = None,
    ) -> Deadline:
        with self.connect() as connection:
            # 构建动态更新语句
            updates = []
            params = []

            if title is not None:
                updates.append("title = ?")
                params.append(title)
            if deadline_type is not None:
                updates.append("deadline_type = ?")
                params.append(deadline_type)
            if due_date is not None:
                updates.append("due_date = ?")
                params.append(due_date)
            if reminder_rules is not None:
                updates.append("reminder_rules = ?")
                params.append(json.dumps(reminder_rules, ensure_ascii=False))
            if task_id is not None:
                updates.append("task_id = ?")
                params.append(task_id or None)
            if is_completed is not None:
                updates.append("is_completed = ?")
                params.append(1 if is_completed else 0)
            if assignee is not None:
                updates.append("assignee = ?")
                params.append(assignee)

            if not updates:
                return self.get(deadline_id)

            params.append(deadline_id)
            connection.execute(
                f"UPDATE deadlines SET {', '.join(updates)} WHERE id = ?",
                params,
            )
        return self.get(deadline_id)

    def delete(self, deadline_id: str) -> bool:
        with self.connect() as connection:
            result = connection.execute("DELETE FROM deadlines WHERE id = ?", (deadline_id,))
            return result.rowcount > 0

    def _from_row(self, row: Any) -> Deadline:

        reminder_rules = _val(row, "reminder_rules") or "[]"
        if isinstance(reminder_rules, str):
            reminder_rules = json.loads(reminder_rules)

        return Deadline(
            id=row["id"],
            case_id=row["case_id"],
            source_material_id=_val(row, "source_material_id"),
            title=row["title"],
            deadline_type=row["deadline_type"],
            due_date=row["due_date"],
            reminder_rules=reminder_rules,
            is_completed=bool(row["is_completed"]),
            assignee=_val(row, "assignee"),
            created_at=row["created_at"],
            case_name=_val(row, "case_name", ""),
            task_id=_val(row, "task_id"),
            task_title=_val(row, "task_title"),
            task_status=_val(row, "task_status"),
        )
