"""R4 文书侧：结构化案件事实表（缺失关键项先询问，不补造）。"""

import json
import sqlite3
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from .cases import CaseArchivedError, CaseRepository, utc_now


def _normalize(value):
    if isinstance(value, str):
        return " ".join(value.split())
    return value


class FactParty(BaseModel):
    role: str = Field(default="", max_length=40)
    name: str = Field(default="", max_length=120)
    notes: str = Field(default="", max_length=200)

    @field_validator("role", "name", "notes", mode="before")
    @classmethod
    def normalize(cls, value):
        return _normalize(value)


class FactAmount(BaseModel):
    label: str = Field(default="", max_length=120)
    amount: str = Field(default="", max_length=60)
    currency: str = Field(default="人民币", max_length=20)

    @field_validator("label", "amount", "currency", mode="before")
    @classmethod
    def normalize(cls, value):
        return _normalize(value)


class FactEvent(BaseModel):
    date: str = Field(default="", max_length=40)
    event: str = Field(default="", max_length=500)

    @field_validator("date", "event", mode="before")
    @classmethod
    def normalize(cls, value):
        return _normalize(value)


class CaseFacts(BaseModel):
    parties: List[FactParty] = Field(default_factory=list)
    claims: List[str] = Field(default_factory=list)
    amounts: List[FactAmount] = Field(default_factory=list)
    timeline: List[FactEvent] = Field(default_factory=list)
    evidence: List[str] = Field(default_factory=list)
    jurisdiction: str = Field(default="", max_length=200)
    issues: List[str] = Field(default_factory=list)
    notes: str = Field(default="", max_length=2000)

    @field_validator("claims", "evidence", "issues", mode="before")
    @classmethod
    def normalize_list(cls, value):
        if isinstance(value, list):
            return [_normalize(item) for item in value if isinstance(item, str) and item.strip()]
        return value

    @field_validator("jurisdiction", "notes", mode="before")
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value)

    @model_validator(mode="after")
    def check_parties(self):
        self.parties = [party for party in self.parties if party.name.strip() or party.role.strip()]
        return self


REQUIRED_FIELDS = {
    "parties": "当事人",
    "claims": "诉讼/仲裁请求",
    "jurisdiction": "管辖",
    "issues": "争议焦点",
}


def missing_required_fields(facts: CaseFacts) -> List[str]:
    missing: List[str] = []
    if not any(party.name.strip() for party in facts.parties):
        missing.append(REQUIRED_FIELDS["parties"])
    if not any(claim.strip() for claim in facts.claims):
        missing.append(REQUIRED_FIELDS["claims"])
    if not facts.jurisdiction.strip():
        missing.append(REQUIRED_FIELDS["jurisdiction"])
    if not any(issue.strip() for issue in facts.issues):
        missing.append(REQUIRED_FIELDS["issues"])
    return missing


class FactSheet(BaseModel):
    id: str
    case_id: str
    version_number: int
    status: str
    facts: CaseFacts
    missing_fields: List[str]
    created_at: str
    confirmed_at: Optional[str] = None


class FactSheetList(BaseModel):
    items: List[FactSheet]
    total: int


class FactSheetIncompleteError(Exception):
    def __init__(self, missing_fields: List[str]) -> None:
        super().__init__("事实表缺少关键项：" + "、".join(missing_fields))
        self.missing_fields = missing_fields


class CaseNotFoundError(Exception):
    pass


class FactSheetRepository:
    def __init__(self, case_repository: CaseRepository):
        self.case_repository = case_repository
        self.db_path = case_repository.db_path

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
    def to_sheet(row: sqlite3.Row) -> FactSheet:
        return FactSheet(
            id=row["id"],
            case_id=row["case_id"],
            version_number=row["version_number"],
            status=row["status"],
            facts=CaseFacts(**json.loads(row["facts"] or "{}")),
            missing_fields=json.loads(row["missing_fields"] or "[]"),
            created_at=row["created_at"],
            confirmed_at=row["confirmed_at"],
        )

    def require_case(self, case_id: str, writable: bool = False) -> None:
        case = self.case_repository.get(case_id)
        if case is None:
            raise CaseNotFoundError(case_id)
        if writable and case.archived_at is not None:
            raise CaseArchivedError(case_id)

    def create_version(self, case_id: str, facts: CaseFacts) -> FactSheet:
        self.require_case(case_id, writable=True)
        missing = missing_required_fields(facts)
        sheet_id = str(uuid.uuid4())
        now = utc_now()
        with self.connect() as connection:
            row = connection.execute(
                "SELECT COALESCE(MAX(version_number), 0) AS latest FROM case_fact_sheets WHERE case_id = ?",
                (case_id,),
            ).fetchone()
            version_number = int(row["latest"]) + 1
            connection.execute(
                """
                INSERT INTO case_fact_sheets
                    (id, case_id, version_number, status, facts, missing_fields, created_at, confirmed_at)
                VALUES (?, ?, ?, 'draft', ?, ?, ?, NULL)
                """,
                (
                    sheet_id,
                    case_id,
                    version_number,
                    json.dumps(facts.model_dump(), ensure_ascii=False),
                    json.dumps(missing, ensure_ascii=False),
                    now,
                ),
            )
            row = connection.execute(
                "SELECT * FROM case_fact_sheets WHERE id = ?", (sheet_id,)
            ).fetchone()
        return self.to_sheet(row)

    def confirm(self, case_id: str, sheet_id: str) -> Optional[FactSheet]:
        self.require_case(case_id, writable=True)
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM case_fact_sheets WHERE id = ? AND case_id = ?",
                (sheet_id, case_id),
            ).fetchone()
            if row is None:
                return None
            sheet = self.to_sheet(row)
            if sheet.missing_fields:
                raise FactSheetIncompleteError(sheet.missing_fields)
            now = utc_now()
            connection.execute(
                "UPDATE case_fact_sheets SET status = 'confirmed', confirmed_at = ? WHERE id = ?",
                (now, sheet_id),
            )
            row = connection.execute(
                "SELECT * FROM case_fact_sheets WHERE id = ?", (sheet_id,)
            ).fetchone()
        return self.to_sheet(row)

    def latest(self, case_id: str) -> Optional[FactSheet]:
        self.require_case(case_id)
        with self.connect() as connection:
            row = connection.execute(
                """
                SELECT * FROM case_fact_sheets WHERE case_id = ?
                ORDER BY version_number DESC LIMIT 1
                """,
                (case_id,),
            ).fetchone()
        return self.to_sheet(row) if row else None

    def list(self, case_id: str) -> List[FactSheet]:
        self.require_case(case_id)
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT * FROM case_fact_sheets WHERE case_id = ? ORDER BY version_number DESC",
                (case_id,),
            ).fetchall()
        return [self.to_sheet(row) for row in rows]
