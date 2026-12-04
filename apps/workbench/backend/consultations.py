import sqlite3
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator

from .cases import Case, CaseCreate, CaseRepository, utc_now
from .clients import ClientNotFoundError


def _normalize(value):
    if isinstance(value, str):
        return " ".join(value.split())
    return value


class ConsultationCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    client_id: Optional[str] = None
    summary: str = Field(default="", max_length=5000)

    @field_validator("title", "summary", mode="before")
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value)


class Consultation(BaseModel):
    id: str
    client_id: Optional[str] = None
    title: str
    summary: str
    status: str
    case_id: Optional[str] = None
    created_at: str
    updated_at: str


class ConsultationList(BaseModel):
    items: List[Consultation]
    total: int


class ConsultationNotFoundError(Exception):
    pass


class ConsultationNotConvertibleError(Exception):
    pass


class ConsultationConvertRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value):
        return _normalize(value)


class ConsultationRepository:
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
    def to_consultation(row: sqlite3.Row) -> Consultation:
        return Consultation(**dict(row))

    def create(self, payload: ConsultationCreate) -> Consultation:
        if payload.client_id is not None:
            with self.connect() as connection:
                exists = connection.execute(
                    "SELECT 1 FROM clients WHERE id = ?", (payload.client_id,)
                ).fetchone()
            if exists is None:
                raise ClientNotFoundError(payload.client_id)
        consultation_id = str(uuid.uuid4())
        now = utc_now()
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO consultations
                    (id, client_id, title, summary, status, case_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, 'open', NULL, ?, ?)
                """,
                (consultation_id, payload.client_id, payload.title, payload.summary, now, now),
            )
            row = connection.execute(
                "SELECT * FROM consultations WHERE id = ?", (consultation_id,)
            ).fetchone()
        return self.to_consultation(row)

    def list(self, status: Optional[str] = None) -> List[Consultation]:
        query = "SELECT * FROM consultations"
        params: tuple = ()
        if status is not None:
            query += " WHERE status = ?"
            params = (status,)
        query += " ORDER BY updated_at DESC, created_at DESC"
        with self.connect() as connection:
            rows = connection.execute(query, params).fetchall()
        return [self.to_consultation(row) for row in rows]

    def get(self, consultation_id: str) -> Optional[Consultation]:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM consultations WHERE id = ?", (consultation_id,)
            ).fetchone()
        return self.to_consultation(row) if row else None

    def convert(self, consultation_id: str, name: Optional[str] = None) -> Optional[Case]:
        """转为案件：建案件 + 回填 consultation 关联，同一事务内完成。

        - 咨询不存在 → None；已转案件/已关闭 → ConsultationNotConvertibleError
        - 同名案件 → 事务回滚，咨询保持 open（CaseConflictError 上抛）
        """
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM consultations WHERE id = ?", (consultation_id,)
            ).fetchone()
            if row is None:
                return None
            if row["case_id"] is not None or row["status"] != "open":
                raise ConsultationNotConvertibleError(consultation_id)
            case = CaseRepository(self.db_path).create_in(
                connection,
                CaseCreate(name=name or row["title"], client_id=row["client_id"]),
            )
            cursor = connection.execute(
                """
                UPDATE consultations
                SET case_id = ?, status = 'converted', updated_at = ?
                WHERE id = ? AND status = 'open' AND case_id IS NULL
                """,
                (case.id, utc_now(), consultation_id),
            )
            if cursor.rowcount != 1:
                raise ConsultationNotConvertibleError(consultation_id)
        return case
