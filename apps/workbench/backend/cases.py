import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _normalize(value):
    if isinstance(value, str):
        return " ".join(value.split())
    return value


Confidentiality = Literal["normal", "confidential", "secret"]

# cases 与 clients 左连接：案件响应里带 client_name，便于列表直接展示
_CASE_SELECT = (
    "SELECT cases.*, clients.name AS client_name "
    "FROM cases LEFT JOIN clients ON clients.id = cases.client_id"
)


class CaseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    case_no: str = Field(default="", max_length=80)
    case_type: str = Field(default="", max_length=40)
    jurisdiction: str = Field(default="", max_length=120)
    stage: str = Field(default="", max_length=40)
    client_id: Optional[str] = None
    lead_user: str = Field(default="", max_length=80)
    opposing_party: str = Field(default="", max_length=160)
    confidentiality: Confidentiality = "normal"

    @field_validator(
        "name", "case_no", "case_type", "jurisdiction", "stage",
        "lead_user", "opposing_party",
        mode="before",
    )
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value)


class CaseUpdate(BaseModel):
    """PATCH 语义：仅更新显式提供的字段；client_id 显式传 null 表示解除客户关联。"""

    case_no: Optional[str] = Field(default=None, max_length=80)
    case_type: Optional[str] = Field(default=None, max_length=40)
    jurisdiction: Optional[str] = Field(default=None, max_length=120)
    stage: Optional[str] = Field(default=None, max_length=40)
    client_id: Optional[str] = None
    lead_user: Optional[str] = Field(default=None, max_length=80)
    opposing_party: Optional[str] = Field(default=None, max_length=160)
    confidentiality: Optional[Confidentiality] = None

    @field_validator(
        "case_no", "case_type", "jurisdiction", "stage",
        "lead_user", "opposing_party",
        mode="before",
    )
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value)


class Case(BaseModel):
    id: str
    name: str
    created_at: str
    updated_at: str
    last_opened_at: Optional[str] = None
    archived_at: Optional[str] = None
    case_no: str = ""
    case_type: str = ""
    jurisdiction: str = ""
    stage: str = ""
    client_id: Optional[str] = None
    client_name: Optional[str] = None
    lead_user: str = ""
    opposing_party: str = ""
    confidentiality: Confidentiality = "normal"


class CaseList(BaseModel):
    items: List[Case]
    total: int


class MatterMember(BaseModel):
    id: str
    case_id: str
    member_name: str
    role: str
    created_at: str


class MatterMemberList(BaseModel):
    items: List[MatterMember]
    total: int


class CaseConflictError(Exception):
    pass


class CaseArchivedError(Exception):
    pass


class CaseRepository:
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

    def initialize(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as connection:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS cases (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    normalized_name TEXT NOT NULL UNIQUE,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    last_opened_at TEXT,
                    archived_at TEXT
                );
                CREATE INDEX IF NOT EXISTS idx_cases_updated_at
                    ON cases(updated_at DESC);
                """
            )

    @staticmethod
    def to_case(row: sqlite3.Row) -> Case:
        return Case(**dict(row))

    @staticmethod
    def to_member(row: sqlite3.Row) -> MatterMember:
        return MatterMember(**dict(row))

    def create(self, payload: CaseCreate) -> Case:
        with self.connect() as connection:
            return self.create_in(connection, payload)

    def create_in(self, connection, payload: CaseCreate) -> Case:
        """在调用方事务内建案件（含 owner 成员行），供咨询转案件等组合操作用。"""
        case_id = str(uuid.uuid4())
        now = utc_now()
        try:
            connection.execute(
                """
                INSERT INTO cases (
                    id, name, normalized_name, created_at, updated_at,
                    case_no, case_type, jurisdiction, stage, client_id,
                    lead_user, opposing_party, confidentiality
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    case_id,
                    payload.name,
                    payload.name.casefold(),
                    now,
                    now,
                    payload.case_no,
                    payload.case_type,
                    payload.jurisdiction,
                    payload.stage,
                    payload.client_id,
                    payload.lead_user,
                    payload.opposing_party,
                    payload.confidentiality,
                ),
            )
            # 单用户阶段：建唯一 owner 成员行，为多用户协作留模型
            owner_name = payload.lead_user or os.getenv("SLP_OWNER_NAME", "本机用户")
            connection.execute(
                """
                INSERT OR IGNORE INTO matter_members
                    (id, case_id, member_name, role, created_at)
                VALUES (?, ?, ?, 'owner', ?)
                """,
                (str(uuid.uuid4()), case_id, owner_name, now),
            )
            row = connection.execute(
                f"{_CASE_SELECT} WHERE cases.id = ?", (case_id,)
            ).fetchone()
        except sqlite3.IntegrityError as error:
            raise CaseConflictError(payload.name) from error
        return self.to_case(row)

    def list(self, include_archived: bool = False) -> List[Case]:
        query = _CASE_SELECT
        if not include_archived:
            query += " WHERE cases.archived_at IS NULL"
        query += " ORDER BY cases.updated_at DESC, cases.created_at DESC"
        with self.connect() as connection:
            rows = connection.execute(query).fetchall()
        return [self.to_case(row) for row in rows]

    def get(self, case_id: str) -> Optional[Case]:
        with self.connect() as connection:
            row = connection.execute(
                f"{_CASE_SELECT} WHERE cases.id = ?", (case_id,)
            ).fetchone()
        return self.to_case(row) if row else None

    def update_details(self, case_id: str, payload: CaseUpdate) -> Optional[Case]:
        provided = payload.model_fields_set
        updates = {}
        for field, value in payload.model_dump(exclude_unset=True).items():
            if field == "client_id":
                if "client_id" in provided:
                    updates["client_id"] = value
            elif value is not None:
                updates[field] = value
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM cases WHERE id = ?", (case_id,)
            ).fetchone()
            if row is None:
                return None
            if row["archived_at"] is not None:
                raise CaseArchivedError(case_id)
            if updates:
                now = utc_now()
                assignments = ", ".join(f"{field} = ?" for field in updates)
                connection.execute(
                    f"UPDATE cases SET {assignments}, updated_at = ? WHERE id = ?",
                    (*updates.values(), now, case_id),
                )
            row = connection.execute(
                f"{_CASE_SELECT} WHERE cases.id = ?", (case_id,)
            ).fetchone()
        return self.to_case(row)

    def open(self, case_id: str) -> Optional[Case]:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM cases WHERE id = ?", (case_id,)
            ).fetchone()
            if row is None:
                return None
            if row["archived_at"] is not None:
                raise CaseArchivedError(case_id)
            now = utc_now()
            connection.execute(
                "UPDATE cases SET last_opened_at = ?, updated_at = ? WHERE id = ?",
                (now, now, case_id),
            )
            row = connection.execute(
                f"{_CASE_SELECT} WHERE cases.id = ?", (case_id,)
            ).fetchone()
        return self.to_case(row)

    def archive(self, case_id: str) -> Optional[Case]:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM cases WHERE id = ?", (case_id,)
            ).fetchone()
            if row is None:
                return None
            if row["archived_at"] is None:
                now = utc_now()
                connection.execute(
                    "UPDATE cases SET archived_at = ?, updated_at = ? WHERE id = ?",
                    (now, now, case_id),
                )
                row = connection.execute(
                    f"{_CASE_SELECT} WHERE cases.id = ?", (case_id,)
                ).fetchone()
        return self.to_case(row)

    def list_members(self, case_id: str) -> Optional[List[MatterMember]]:
        with self.connect() as connection:
            exists = connection.execute(
                "SELECT 1 FROM cases WHERE id = ?", (case_id,)
            ).fetchone()
            if exists is None:
                return None
            rows = connection.execute(
                "SELECT * FROM matter_members WHERE case_id = ? ORDER BY created_at, id",
                (case_id,),
            ).fetchall()
        return [self.to_member(row) for row in rows]
