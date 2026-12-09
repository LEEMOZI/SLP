"""R4 辅助界面：合同审查风险的逐条决策（接受/编辑/驳回）与版本轨迹。"""

import sqlite3
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from .cases import utc_now

DecisionKind = Literal["accept", "edit", "reject"]


def _normalize(value):
    if isinstance(value, str):
        return " ".join(value.split())
    return value


class RiskDecisionUpsert(BaseModel):
    decision: DecisionKind
    revision: str = Field(default="", max_length=4000)
    reason: str = Field(default="", max_length=2000)

    @field_validator("revision", "reason", mode="before")
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value)

    @model_validator(mode="after")
    def validate_semantics(self):
        if self.decision == "edit" and not self.revision.strip():
            raise ValueError("编辑决策必须提供修改后条款（revision）")
        if self.decision == "reject" and not self.reason.strip():
            raise ValueError("驳回决策必须说明原因（reason）")
        return self


class RiskDecision(BaseModel):
    id: str
    review_id: str
    version_id: str
    risk_index: int
    decision: DecisionKind
    revision: str
    reason: str
    decided_at: str


class RiskDecisionList(BaseModel):
    items: list[RiskDecision]
    total: int


class ReviewDecisionRepository:
    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(str(self.db_path), timeout=5)
        connection.row_factory = sqlite3.Row
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    @staticmethod
    def to_decision(row: sqlite3.Row) -> RiskDecision:
        return RiskDecision(**dict(row))

    def list(self, review_id: str, version_id: str) -> list[RiskDecision]:
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT * FROM review_risk_decisions
                WHERE review_id = ? AND version_id = ?
                ORDER BY risk_index
                """,
                (review_id, version_id),
            ).fetchall()
        return [self.to_decision(row) for row in rows]

    def upsert(
        self,
        review_id: str,
        version_id: str,
        risk_index: int,
        payload: RiskDecisionUpsert,
    ) -> RiskDecision:
        now = utc_now()
        with self.connect() as connection:
            existing = connection.execute(
                "SELECT id FROM review_risk_decisions WHERE version_id = ? AND risk_index = ?",
                (version_id, risk_index),
            ).fetchone()
            if existing is None:
                decision_id = str(uuid.uuid4())
                connection.execute(
                    """
                    INSERT INTO review_risk_decisions
                        (id, review_id, version_id, risk_index, decision, revision, reason, decided_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        decision_id,
                        review_id,
                        version_id,
                        risk_index,
                        payload.decision,
                        payload.revision,
                        payload.reason,
                        now,
                    ),
                )
            else:
                decision_id = existing["id"]
                connection.execute(
                    """
                    UPDATE review_risk_decisions
                    SET decision = ?, revision = ?, reason = ?, decided_at = ?
                    WHERE id = ?
                    """,
                    (
                        payload.decision,
                        payload.revision,
                        payload.reason,
                        now,
                        decision_id,
                    ),
                )
            row = connection.execute("SELECT * FROM review_risk_decisions WHERE id = ?", (decision_id,)).fetchone()
        return self.to_decision(row)
