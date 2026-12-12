"""消息中心的事项：持久化已读/优先级/状态，并按来源自动刷新。

来源：
- deadline：未完成期限 → 待办；逾期 → 重要
- task：排队/进行中 → 在办；失败 → 待办 + 重要
- update：软件更新（无自动来源，由客户端在检查到新版本时上报）

刷新采用「按 (ref_type, ref_id) 去重」的 upsert，只更新标题/正文，
保留用户设置的已读、优先级与状态。
"""

from __future__ import annotations

import uuid
from datetime import date
from pathlib import Path
from typing import Any

from .cases import utc_now
from .db import connect as db_connect

KINDS = ("deadline", "task", "update", "agent", "manual")
PRIORITIES = ("important", "normal")
STATUSES = ("todo", "doing", "done")


def _val(row: Any, key: str, default: Any = None) -> Any:
    try:
        value = row[key]
    except (IndexError, KeyError):
        return default
    return default if value is None else value


class InboxItemRepository:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    # ---------- 同步来源 ----------
    def refresh(self) -> dict[str, int]:
        today = date.today().isoformat()
        now = utc_now()
        created = 0

        with db_connect(self.db_path) as connection:
            deadlines = connection.execute(
                """
                SELECT d.id, d.title, d.due_date, d.is_completed, d.case_id, c.name AS case_name
                FROM deadlines d JOIN cases c ON c.id = d.case_id
                WHERE d.is_completed = 0
                """
            ).fetchall()
            for row in deadlines:
                overdue = str(row["due_date"]) < today
                body = f"{row['case_name']} · 到期 {row['due_date']}"
                created += self._upsert(
                    connection,
                    kind="deadline",
                    title=("【逾期】" if overdue else "") + str(row["title"]),
                    body=body,
                    case_id=row["case_id"],
                    ref_type="deadline",
                    ref_id=row["id"],
                    default_priority="important" if overdue else "normal",
                    default_status="todo",
                    now=now,
                )

            tasks = connection.execute(
                """
                SELECT t.id, t.title, t.task_type, t.status, t.case_id, c.name AS case_name
                FROM tasks t LEFT JOIN cases c ON c.id = t.case_id
                WHERE t.status IN ('queued', 'running', 'failed')
                """
            ).fetchall()
            for row in tasks:
                failed = row["status"] == "failed"
                body = f"{row['case_name'] or '—'} · {row['task_type']}"
                created += self._upsert(
                    connection,
                    kind="task",
                    title=("【失败】" if failed else "任务进行中：") + (row["title"] or row["task_type"]),
                    body=body,
                    case_id=_val(row, "case_id"),
                    ref_type="task",
                    ref_id=row["id"],
                    default_priority="important" if failed else "normal",
                    default_status="todo" if failed else "doing",
                    now=now,
                )

        return {"created": created}

    def _upsert(
        self,
        connection,
        *,
        kind: str,
        title: str,
        body: str,
        case_id: str | None,
        ref_type: str,
        ref_id: str,
        default_priority: str,
        default_status: str,
        now: str,
    ) -> int:
        existing = connection.execute(
            "SELECT id FROM inbox_items WHERE ref_type = ? AND ref_id = ?",
            (ref_type, ref_id),
        ).fetchone()
        if existing:
            connection.execute(
                "UPDATE inbox_items SET title = ?, body = ?, updated_at = ? WHERE id = ?",
                (title, body, now, existing["id"]),
            )
            return 0
        connection.execute(
            """
            INSERT INTO inbox_items(
                id, kind, title, body, case_id, ref_type, ref_id,
                priority, status, read_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                kind,
                title,
                body,
                case_id,
                ref_type,
                ref_id,
                default_priority,
                default_status,
                now,
                now,
            ),
        )
        return 1

    # ---------- 查询 ----------
    def list(
        self,
        *,
        status: str | None = None,
        kind: str | None = None,
        unread_only: bool = False,
    ) -> list[dict[str, Any]]:
        query = "SELECT * FROM inbox_items WHERE 1 = 1"
        params: list[Any] = []
        if status:
            query += " AND status = ?"
            params.append(status)
        if kind:
            query += " AND kind = ?"
            params.append(kind)
        if unread_only:
            query += " AND read_at IS NULL"
        query += " ORDER BY CASE priority WHEN 'important' THEN 0 ELSE 1 END, created_at DESC"

        with db_connect(self.db_path) as connection:
            rows = connection.execute(query, params).fetchall()
        return [self._to_dict(row) for row in rows]

    def unread_count(self) -> int:
        with db_connect(self.db_path) as connection:
            row = connection.execute("SELECT COUNT(*) AS count FROM inbox_items WHERE read_at IS NULL").fetchone()
        return row["count"] if row else 0

    # ---------- 变更 ----------
    def update(
        self,
        item_id: str,
        *,
        priority: str | None = None,
        status: str | None = None,
        mark_read: bool = False,
    ) -> dict[str, Any]:
        with db_connect(self.db_path) as connection:
            row = connection.execute("SELECT id FROM inbox_items WHERE id = ?", (item_id,)).fetchone()
            if row is None:
                raise LookupError("消息不存在")

            updates: list[str] = []
            params: list[Any] = []
            if priority:
                if priority not in PRIORITIES:
                    raise ValueError("priority 只能是 important 或 normal")
                updates.append("priority = ?")
                params.append(priority)
            if status:
                if status not in STATUSES:
                    raise ValueError("status 只能是 todo / doing / done")
                updates.append("status = ?")
                params.append(status)
            if mark_read:
                updates.append("read_at = COALESCE(read_at, ?)")
                params.append(utc_now())

            if updates:
                updates.append("updated_at = ?")
                params.append(utc_now())
                params.append(item_id)
                connection.execute(f"UPDATE inbox_items SET {', '.join(updates)} WHERE id = ?", params)

            updated = connection.execute("SELECT * FROM inbox_items WHERE id = ?", (item_id,)).fetchone()
        return self._to_dict(updated)

    def mark_ref_done(self, ref_type: str, ref_id: str) -> int:
        """审批完成后把对应通知标记为已读/完成。"""
        now = utc_now()
        with db_connect(self.db_path) as connection:
            result = connection.execute(
                """
                UPDATE inbox_items
                SET status = 'done', read_at = COALESCE(read_at, ?), updated_at = ?
                WHERE ref_type = ? AND ref_id = ? AND status != 'done'
                """,
                (now, now, ref_type, ref_id),
            )
            return result.rowcount

    def mark_all_read(self) -> int:
        now = utc_now()
        with db_connect(self.db_path) as connection:
            result = connection.execute(
                "UPDATE inbox_items SET read_at = ?, updated_at = ? WHERE read_at IS NULL",
                (now, now),
            )
            return result.rowcount

    def create(
        self,
        *,
        kind: str,
        title: str,
        body: str = "",
        ref_type: str = "manual",
        ref_id: str | None = None,
        priority: str = "normal",
        case_id: str | None = None,
    ) -> dict[str, Any]:
        if kind not in KINDS:
            raise ValueError(f"未知消息类型：{kind}")
        now = utc_now()

        # 有稳定来源（如 update:<version>）时按来源去重，避免定时检测重复插入。
        if ref_type != "manual" and ref_id:
            with db_connect(self.db_path) as connection:
                self._upsert(
                    connection,
                    kind=kind,
                    title=title,
                    body=body,
                    case_id=case_id,
                    ref_type=ref_type,
                    ref_id=ref_id,
                    default_priority=priority,
                    default_status="todo",
                    now=now,
                )
                row = connection.execute(
                    "SELECT * FROM inbox_items WHERE ref_type = ? AND ref_id = ?",
                    (ref_type, ref_id),
                ).fetchone()
            return self._to_dict(row)

        item_id = str(uuid.uuid4())
        with db_connect(self.db_path) as connection:
            connection.execute(
                """
                INSERT INTO inbox_items(
                    id, kind, title, body, case_id, ref_type, ref_id,
                    priority, status, read_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'todo', NULL, ?, ?)
                """,
                (item_id, kind, title, body, case_id, ref_type, ref_id or item_id, priority, now, now),
            )
            row = connection.execute("SELECT * FROM inbox_items WHERE id = ?", (item_id,)).fetchone()
        return self._to_dict(row)

    def _to_dict(self, row: Any) -> dict[str, Any]:
        return {
            "id": row["id"],
            "kind": row["kind"],
            "title": row["title"],
            "body": row["body"],
            "case_id": _val(row, "case_id"),
            "ref_type": row["ref_type"],
            "ref_id": row["ref_id"],
            "priority": row["priority"],
            "status": row["status"],
            "read": row["read_at"] is not None,
            "read_at": _val(row, "read_at"),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }
