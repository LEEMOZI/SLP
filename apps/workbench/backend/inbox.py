"""消息中心：聚合逾期/临期期限、失败任务与最近活动。

只做只读汇总，不产生新数据；界面按分组展示并可跳转到对应模块。
"""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from typing import Any

from .db import connect as db_connect


class InboxRepository:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def summary(self, limit: int = 6) -> dict[str, Any]:
        today = date.today()
        horizon = (today + timedelta(days=7)).isoformat()

        with db_connect(self.db_path) as connection:
            overdue_rows = connection.execute(
                """
                SELECT d.id, d.title, d.due_date, d.case_id, c.name AS case_name
                FROM deadlines d JOIN cases c ON c.id = d.case_id
                WHERE d.is_completed = 0 AND d.due_date < ?
                ORDER BY d.due_date ASC
                LIMIT ?
                """,
                (today.isoformat(), limit),
            ).fetchall()

            upcoming_rows = connection.execute(
                """
                SELECT d.id, d.title, d.due_date, d.case_id, c.name AS case_name
                FROM deadlines d JOIN cases c ON c.id = d.case_id
                WHERE d.is_completed = 0 AND d.due_date >= ? AND d.due_date <= ?
                ORDER BY d.due_date ASC
                LIMIT ?
                """,
                (today.isoformat(), horizon, limit),
            ).fetchall()

            failed_rows = connection.execute(
                """
                SELECT t.id, t.title, t.task_type, t.case_id, c.name AS case_name, t.created_at
                FROM tasks t LEFT JOIN cases c ON c.id = t.case_id
                WHERE t.status = 'failed'
                ORDER BY t.created_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()

            activity_rows = connection.execute(
                """
                SELECT a.action_type, a.target_entity, a.target_id, a.actor,
                       a.created_at, a.case_id, c.name AS case_name
                FROM audit_logs a LEFT JOIN cases c ON c.id = a.case_id
                ORDER BY a.created_at DESC, a.id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()

            pending_row = connection.execute(
                "SELECT COUNT(*) AS count FROM tasks WHERE status IN ('queued', 'running')"
            ).fetchone()

        def deadline(row: Any, kind: str) -> dict[str, Any]:
            return {
                "kind": kind,
                "id": row["id"],
                "title": row["title"],
                "due_date": row["due_date"],
                "case_id": row["case_id"],
                "case_name": row["case_name"],
            }

        overdue = [deadline(row, "overdue") for row in overdue_rows]
        upcoming = [deadline(row, "upcoming") for row in upcoming_rows]
        failed = [
            {
                "id": row["id"],
                "title": row["title"],
                "task_type": row["task_type"],
                "case_id": row["case_id"],
                "case_name": row["case_name"],
                "created_at": row["created_at"],
            }
            for row in failed_rows
        ]
        activity = [
            {
                "action_type": row["action_type"],
                "target_entity": row["target_entity"],
                "target_id": row["target_id"],
                "actor": row["actor"],
                "created_at": row["created_at"],
                "case_name": row["case_name"],
            }
            for row in activity_rows
        ]

        return {
            "overdue": overdue,
            "upcoming": upcoming,
            "failed_tasks": failed,
            "recent_activity": activity,
            "pending_tasks": pending_row["count"] if pending_row else 0,
            "total": len(overdue) + len(upcoming) + len(failed),
        }
