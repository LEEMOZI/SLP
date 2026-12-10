"""C1 审查表：按案件抽取结构化字段，每格可溯源。

设计要点：
- 一张表 = 一组字段（columns）+ 若干行（row_key 通常是材料 id）
- 每格存 value + source_id + locator，保证结论可回溯
- 本轮只做人工填写与编辑；LLM 自动抽取在 C1b 接入
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from .cases import utc_now
from .db import connect as db_connect


def _val(row: Any, key: str, default: Any = None) -> Any:
    try:
        value = row[key]
    except (IndexError, KeyError):
        return default
    return default if value is None else value


class ExtractionTable:
    def __init__(
        self,
        id: str,
        case_id: str,
        name: str,
        columns: list[dict[str, str]],
        created_at: str,
    ) -> None:
        self.id = id
        self.case_id = case_id
        self.name = name
        self.columns = columns
        self.created_at = created_at

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "case_id": self.case_id,
            "name": self.name,
            "columns": self.columns,
            "created_at": self.created_at,
        }


class ExtractionCell:
    def __init__(
        self,
        row_key: str,
        row_label: str,
        column_key: str,
        value: str | None,
        source_id: str | None,
        locator: dict[str, Any] | None,
        updated_at: str | None,
    ) -> None:
        self.row_key = row_key
        self.row_label = row_label
        self.column_key = column_key
        self.value = value
        self.source_id = source_id
        self.locator = locator
        self.updated_at = updated_at

    def to_dict(self) -> dict[str, Any]:
        return {
            "row_key": self.row_key,
            "row_label": self.row_label,
            "column_key": self.column_key,
            "value": self.value,
            "source_id": self.source_id,
            "locator": self.locator,
            "updated_at": self.updated_at,
        }


class ExtractionTableRepository:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def connect(self):
        return db_connect(self.db_path)

    def list_by_case(self, case_id: str) -> list[ExtractionTable]:
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT * FROM extraction_tables
                WHERE case_id = ?
                ORDER BY created_at DESC
                """,
                (case_id,),
            ).fetchall()
        return [self._table(row) for row in rows]

    def get(self, table_id: str) -> ExtractionTable | None:
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM extraction_tables WHERE id = ?", (table_id,)).fetchone()
        return self._table(row) if row else None

    def create(
        self,
        case_id: str,
        name: str,
        columns: list[dict[str, str]],
    ) -> ExtractionTable:
        table_id = str(uuid.uuid4())
        now = utc_now()
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO extraction_tables(id, case_id, name, columns, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (table_id, case_id, name, json.dumps(columns, ensure_ascii=False), now),
            )
        created = self.get(table_id)
        if created is None:
            raise RuntimeError("审查表创建失败")
        return created

    def delete(self, table_id: str) -> bool:
        with self.connect() as connection:
            connection.execute("DELETE FROM extraction_cells WHERE table_id = ?", (table_id,))
            result = connection.execute("DELETE FROM extraction_tables WHERE id = ?", (table_id,))
            return result.rowcount > 0

    def list_cells(self, table_id: str) -> list[ExtractionCell]:
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT * FROM extraction_cells
                WHERE table_id = ?
                ORDER BY row_label, column_key
                """,
                (table_id,),
            ).fetchall()
        return [self._cell(row) for row in rows]

    def upsert_cell(
        self,
        table_id: str,
        row_key: str,
        row_label: str,
        column_key: str,
        value: str | None,
        source_id: str | None = None,
        locator: dict[str, Any] | None = None,
    ) -> ExtractionCell:
        now = utc_now()
        with self.connect() as connection:
            existing = connection.execute(
                """
                SELECT id FROM extraction_cells
                WHERE table_id = ? AND row_key = ? AND column_key = ?
                """,
                (table_id, row_key, column_key),
            ).fetchone()
            if existing:
                connection.execute(
                    """
                    UPDATE extraction_cells
                    SET value = ?, source_id = ?, locator = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        value,
                        source_id,
                        json.dumps(locator, ensure_ascii=False) if locator is not None else None,
                        now,
                        existing["id"],
                    ),
                )
            else:
                connection.execute(
                    """
                    INSERT INTO extraction_cells(
                        id, table_id, row_key, row_label, column_key, value,
                        source_id, locator, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid.uuid4()),
                        table_id,
                        row_key,
                        row_label,
                        column_key,
                        value,
                        source_id,
                        json.dumps(locator, ensure_ascii=False) if locator is not None else None,
                        now,
                    ),
                )
        for cell in self.list_cells(table_id):
            if cell.row_key == row_key and cell.column_key == column_key:
                return cell
        raise RuntimeError("单元格写入失败")

    def _table(self, row: Any) -> ExtractionTable:
        raw = _val(row, "columns", "[]")
        try:
            columns = json.loads(raw) if isinstance(raw, str) else raw
        except ValueError:
            columns = []
        return ExtractionTable(
            id=row["id"],
            case_id=row["case_id"],
            name=row["name"],
            columns=columns or [],
            created_at=row["created_at"],
        )

    def _cell(self, row: Any) -> ExtractionCell:
        raw = _val(row, "locator")
        locator = None
        if raw:
            try:
                locator = json.loads(raw) if isinstance(raw, str) else raw
            except ValueError:
                locator = None
        return ExtractionCell(
            row_key=row["row_key"],
            row_label=row["row_label"],
            column_key=row["column_key"],
            value=_val(row, "value"),
            source_id=_val(row, "source_id"),
            locator=locator,
            updated_at=_val(row, "updated_at"),
        )
