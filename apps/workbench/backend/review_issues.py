"""FR-08 合同审查：review_issues 仓储层。

风险记录外置，支持 clause_id 锚定。
"""

from __future__ import annotations

import uuid
from typing import Any

from .database import get_connection


class ReviewIssue:
    """风险记录模型"""

    def __init__(
        self,
        id: str,
        review_id: str,
        version_id: str,
        risk_index: int,
        clause_id: str | None,
        risk_level: str,
        issue_category: str | None,
        issue_title: str,
        rationale: str | None,
        legal_basis: str | None,
        original_text: str,
        suggested_text: str | None,
        resolution_status: str,
        created_at: str,
    ):
        self.id = id
        self.review_id = review_id
        self.version_id = version_id
        self.risk_index = risk_index
        self.clause_id = clause_id
        self.risk_level = risk_level
        self.issue_category = issue_category
        self.issue_title = issue_title
        self.rationale = rationale
        self.legal_basis = legal_basis
        self.original_text = original_text
        self.suggested_text = suggested_text
        self.resolution_status = resolution_status
        self.created_at = created_at

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "review_id": self.review_id,
            "version_id": self.version_id,
            "risk_index": self.risk_index,
            "clause_id": self.clause_id,
            "risk_level": self.risk_level,
            "issue_category": self.issue_category,
            "issue_title": self.issue_title,
            "rationale": self.rationale,
            "legal_basis": self.legal_basis,
            "original_text": self.original_text,
            "suggested_text": self.suggested_text,
            "resolution_status": self.resolution_status,
            "created_at": self.created_at,
        }


class ReviewIssueRepository:
    """review_issues 仓储"""

    def __init__(self) -> None:
        pass

    def connect(self):
        return get_connection()

    def get(self, issue_id: str) -> ReviewIssue | None:
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM review_issues WHERE id = ?", (issue_id,)).fetchone()
        if row is None:
            return None
        return self._from_row(row)

    def list_by_version(self, version_id: str) -> list[ReviewIssue]:
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT * FROM review_issues WHERE version_id = ? ORDER BY risk_index",
                (version_id,),
            ).fetchall()
        return [self._from_row(row) for row in rows]

    def list_by_review(self, review_id: str) -> list[ReviewIssue]:
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT * FROM review_issues WHERE review_id = ? ORDER BY risk_index",
                (review_id,),
            ).fetchall()
        return [self._from_row(row) for row in rows]

    def create(
        self,
        review_id: str,
        version_id: str,
        risk_index: int,
        clause_id: str | None,
        risk_level: str,
        issue_category: str | None,
        issue_title: str,
        rationale: str | None,
        legal_basis: str | None,
        original_text: str,
        suggested_text: str | None,
    ) -> ReviewIssue:
        issue_id = str(uuid.uuid4())
        now = self._utc_now()
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO review_issues(
                    id, review_id, version_id, risk_index, clause_id,
                    risk_level, issue_category, issue_title, rationale,
                    legal_basis, original_text, suggested_text,
                    resolution_status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    issue_id,
                    review_id,
                    version_id,
                    risk_index,
                    clause_id,
                    risk_level,
                    issue_category,
                    issue_title,
                    rationale,
                    legal_basis,
                    original_text,
                    suggested_text,
                    "OPEN",
                    now,
                ),
            )
        return self.get(issue_id)

    def update_resolution(self, issue_id: str, resolution_status: str, revision: str | None = None) -> ReviewIssue:
        with self.connect() as connection:
            connection.execute(
                """
                UPDATE review_issues
                SET resolution_status = ?, updated_at = ?
                WHERE id = ?
                """,
                (resolution_status, self._utc_now(), issue_id),
            )
        return self.get(issue_id)

    def _from_row(self, row: Any) -> ReviewIssue:
        return ReviewIssue(
            id=row["id"],
            review_id=row["review_id"],
            version_id=row["version_id"],
            risk_index=row["risk_index"],
            clause_id=row.get("clause_id"),
            risk_level=row["risk_level"],
            issue_category=row.get("issue_category"),
            issue_title=row["issue_title"],
            rationale=row.get("rationale"),
            legal_basis=row.get("legal_basis"),
            original_text=row["original_text"],
            suggested_text=row.get("suggested_text"),
            resolution_status=row["resolution_status"],
            created_at=row["created_at"],
        )

    def _utc_now(self) -> str:
        from .cases import utc_now

        return utc_now()
