"""R4 文书侧：可编辑模板库（版本 / 适用条件 / 变量字段 / 维护人 / 审核日期）。"""

import json
import sqlite3
import uuid
from contextlib import contextmanager
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from .cases import utc_now


def _normalize(value):
    if isinstance(value, str):
        return " ".join(value.split())
    return value


class TemplateVariable(BaseModel):
    key: str = Field(min_length=1, max_length=40)
    label: str = Field(default="", max_length=80)
    required: bool = False

    @field_validator("key", "label", mode="before")
    @classmethod
    def normalize(cls, value):
        return _normalize(value)


def _validate_variables(variables: List[TemplateVariable]) -> List[TemplateVariable]:
    seen = set()
    for variable in variables:
        if variable.key in seen:
            raise ValueError(f"变量 key 重复：{variable.key}")
        seen.add(variable.key)
    return variables


class TemplateCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    category: str = Field(default="其他", max_length=40)
    body: str = Field(min_length=1, max_length=20000)
    variables: List[TemplateVariable] = Field(default_factory=list)
    applicable_conditions: str = Field(default="", max_length=1000)
    maintainer: str = Field(default="", max_length=80)

    @field_validator("name", "category", "applicable_conditions", "maintainer", mode="before")
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value)

    @field_validator("variables")
    @classmethod
    def unique_variables(cls, value):
        return _validate_variables(value)


class TemplateVersionCreate(BaseModel):
    body: str = Field(min_length=1, max_length=20000)
    variables: List[TemplateVariable] = Field(default_factory=list)
    applicable_conditions: str = Field(default="", max_length=1000)
    maintainer: str = Field(default="", max_length=80)

    @field_validator("applicable_conditions", "maintainer", mode="before")
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value)

    @field_validator("variables")
    @classmethod
    def unique_variables(cls, value):
        return _validate_variables(value)


class TemplateVersion(BaseModel):
    id: str
    template_id: str
    version_number: int
    body: str
    variables: List[TemplateVariable]
    applicable_conditions: str
    maintainer: str
    reviewed_at: Optional[str] = None
    status: str
    created_at: str


class TemplateItem(BaseModel):
    id: str
    name: str
    category: str
    current_version_id: Optional[str] = None
    current_version_number: Optional[int] = None
    created_at: str
    updated_at: str
    current_version: Optional[TemplateVersion] = None


class TemplateDetail(BaseModel):
    template: TemplateItem
    versions: List[TemplateVersion]


class TemplateList(BaseModel):
    items: List[TemplateItem]
    total: int


class TemplateConflictError(Exception):
    pass


class TemplateNotFoundError(Exception):
    pass


class TemplateApprovedError(Exception):
    pass


class DocumentTemplateRepository:
    def __init__(self, case_repository):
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
    def to_version(row: sqlite3.Row) -> TemplateVersion:
        return TemplateVersion(
            id=row["id"],
            template_id=row["template_id"],
            version_number=row["version_number"],
            body=row["body"],
            variables=[
                TemplateVariable(**item)
                for item in json.loads(row["variables"] or "[]")
            ],
            applicable_conditions=row["applicable_conditions"],
            maintainer=row["maintainer"],
            reviewed_at=row["reviewed_at"],
            status=row["status"],
            created_at=row["created_at"],
        )

    def _to_item(self, row: sqlite3.Row, version: Optional[TemplateVersion]) -> TemplateItem:
        return TemplateItem(
            id=row["id"],
            name=row["name"],
            category=row["category"],
            current_version_id=row["current_version_id"],
            current_version_number=version.version_number if version else None,
            created_at=row["created_at"],
            updated_at=row["updated_at"],
            current_version=version,
        )

    def _current_version(self, connection, template_id: str) -> Optional[TemplateVersion]:
        row = connection.execute(
            """
            SELECT v.* FROM document_templates t
            JOIN document_template_versions v ON v.id = t.current_version_id
            WHERE t.id = ?
            """,
            (template_id,),
        ).fetchone()
        return self.to_version(row) if row else None

    def _insert_version(
        self,
        connection,
        template_id: str,
        payload: TemplateVersionCreate,
        version_number: int,
    ) -> TemplateVersion:
        version_id = str(uuid.uuid4())
        now = utc_now()
        connection.execute(
            """
            INSERT INTO document_template_versions
                (id, template_id, version_number, body, variables,
                 applicable_conditions, maintainer, reviewed_at, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'draft', ?)
            """,
            (
                version_id,
                template_id,
                version_number,
                payload.body,
                json.dumps([item.model_dump() for item in payload.variables], ensure_ascii=False),
                payload.applicable_conditions,
                payload.maintainer,
                now,
            ),
        )
        row = connection.execute(
            "SELECT * FROM document_template_versions WHERE id = ?", (version_id,)
        ).fetchone()
        return self.to_version(row)

    def create(self, payload: TemplateCreate) -> TemplateDetail:
        template_id = str(uuid.uuid4())
        now = utc_now()
        try:
            with self.connect() as connection:
                connection.execute(
                    """
                    INSERT INTO document_templates
                        (id, name, normalized_name, category, current_version_id, created_at, updated_at)
                    VALUES (?, ?, ?, ?, NULL, ?, ?)
                    """,
                    (
                        template_id,
                        payload.name,
                        payload.name.casefold(),
                        payload.category,
                        now,
                        now,
                    ),
                )
                version = self._insert_version(
                    connection,
                    template_id,
                    TemplateVersionCreate(
                        body=payload.body,
                        variables=payload.variables,
                        applicable_conditions=payload.applicable_conditions,
                        maintainer=payload.maintainer,
                    ),
                    1,
                )
                connection.execute(
                    "UPDATE document_templates SET current_version_id = ? WHERE id = ?",
                    (version.id, template_id),
                )
                row = connection.execute(
                    "SELECT * FROM document_templates WHERE id = ?", (template_id,)
                ).fetchone()
        except sqlite3.IntegrityError as error:
            raise TemplateConflictError(payload.name) from error
        return TemplateDetail(template=self._to_item(row, version), versions=[version])

    def list(self) -> List[TemplateItem]:
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT * FROM document_templates ORDER BY updated_at DESC, created_at DESC"
            ).fetchall()
            items = []
            for row in rows:
                items.append(self._to_item(row, self._current_version(connection, row["id"])))
        return items

    def get(self, template_id: str) -> TemplateDetail:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM document_templates WHERE id = ?", (template_id,)
            ).fetchone()
            if row is None:
                raise TemplateNotFoundError(template_id)
            version_rows = connection.execute(
                "SELECT * FROM document_template_versions WHERE template_id = ? ORDER BY version_number DESC",
                (template_id,),
            ).fetchall()
            versions = [self.to_version(item) for item in version_rows]
            current = next(
                (item for item in versions if item.id == row["current_version_id"]), None
            )
        return TemplateDetail(template=self._to_item(row, current), versions=versions)

    def add_version(self, template_id: str, payload: TemplateVersionCreate) -> TemplateVersion:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM document_templates WHERE id = ?", (template_id,)
            ).fetchone()
            if row is None:
                raise TemplateNotFoundError(template_id)
            latest = connection.execute(
                "SELECT COALESCE(MAX(version_number), 0) AS latest FROM document_template_versions WHERE template_id = ?",
                (template_id,),
            ).fetchone()
            version = self._insert_version(
                connection, template_id, payload, int(latest["latest"]) + 1
            )
            connection.execute(
                "UPDATE document_templates SET current_version_id = ?, updated_at = ? WHERE id = ?",
                (version.id, utc_now(), template_id),
            )
        return version

    def approve(self, template_id: str) -> TemplateVersion:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM document_templates WHERE id = ?", (template_id,)
            ).fetchone()
            if row is None:
                raise TemplateNotFoundError(template_id)
            version = self._current_version(connection, template_id)
            if version is None:
                raise TemplateNotFoundError(template_id)
            if version.status == "approved":
                raise TemplateApprovedError(template_id)
            now = utc_now()
            connection.execute(
                "UPDATE document_template_versions SET status = 'approved', reviewed_at = ? WHERE id = ?",
                (now, version.id),
            )
            updated = connection.execute(
                "SELECT * FROM document_template_versions WHERE id = ?", (version.id,)
            ).fetchone()
        return self.to_version(updated)
