"""H3 审计日志：审计日志仓储层"""

from __future__ import annotations

from typing import Any

from .cases import utc_now
from .database import get_connection


class AuditLog:
    """审计日志模型"""

    def __init__(
        self,
        id: int,
        case_id: str | None,
        actor: str,
        action_type: str,
        target_entity: str,
        target_id: str,
        diff_snapshot: dict | None,
        created_at: str,
    ):
        self.id = id
        self.case_id = case_id
        self.actor = actor
        self.action_type = action_type
        self.target_entity = target_entity
        self.target_id = target_id
        self.diff_snapshot = diff_snapshot
        self.created_at = created_at

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "case_id": self.case_id,
            "actor": self.actor,
            "action_type": self.action_type,
            "target_entity": self.target_entity,
            "target_id": self.target_id,
            "diff_snapshot": self.diff_snapshot,
            "created_at": self.created_at,
        }


class AuditLogRepository:
    """审计日志仓储（仅 INSERT）"""

    def connect(self):
        return get_connection()

    def insert(
        self,
        actor: str,
        action_type: str,
        target_entity: str,
        target_id: str,
        case_id: str | None = None,
        diff_snapshot: dict | None = None,
    ) -> AuditLog:
        """插入审计日志（仅 INSERT，不允许 UPDATE/DELETE）"""
        now = utc_now()

        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO audit_logs(
                    case_id, actor, action_type, target_entity, target_id, diff_snapshot, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (case_id, actor, action_type, target_entity, target_id, diff_snapshot, now),
            )

            # 返回刚插入的日志
            row = connection.execute(
                "SELECT * FROM audit_logs WHERE created_at = ? ORDER BY id DESC LIMIT 1",
                (now,),
            ).fetchone()

        if row is None:
            raise RuntimeError("审计日志插入失败")
        return self._from_row(row)

    def list_by_case(self, case_id: str, limit: int = 50, offset: int = 0) -> list[AuditLog]:
        """按案件查询审计日志"""
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT * FROM audit_logs 
                WHERE case_id = ? 
                ORDER BY created_at DESC 
                LIMIT ? OFFSET ?
                """,
                (case_id, limit, offset),
            ).fetchall()
        return [self._from_row(row) for row in rows]

    def count_by_case(self, case_id: str) -> int:
        """统计案件的审计日志数量"""
        with self.connect() as connection:
            row = connection.execute(
                "SELECT COUNT(*) as count FROM audit_logs WHERE case_id = ?",
                (case_id,),
            ).fetchone()
        return row["count"] if row else 0

    def _from_row(self, row: Any) -> AuditLog:
        return AuditLog(
            id=row["id"],
            case_id=row.get("case_id"),
            actor=row["actor"],
            action_type=row["action_type"],
            target_entity=row["target_entity"],
            target_id=row["target_id"],
            diff_snapshot=row.get("diff_snapshot"),
            created_at=row["created_at"],
        )
