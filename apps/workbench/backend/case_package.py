"""D3 案件包：导出/导入结构化案件数据。

明确边界：**不含材料原件**（PDF/DOCX 二进制）与解析结果。
用于案件交接、结构备份与跨机器迁移；原件仍需单独备份。
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from .cases import CaseConflictError, CaseCreate, CaseRepository, utc_now
from .db import connect as db_connect

FORMAT = "slp-case-package"
VERSION = 1


class PackageError(Exception):
    pass


def _loads(raw: Any, default: Any) -> Any:
    if not raw:
        return default
    if isinstance(raw, (list, dict)):
        return raw
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return default


def export_case(db_path: Path, case_id: str) -> dict[str, Any]:
    with db_connect(db_path) as connection:
        case = connection.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
        if case is None:
            raise LookupError("案件不存在")

        deadlines = connection.execute(
            """
            SELECT title, deadline_type, due_date, reminder_rules, is_completed, assignee
            FROM deadlines WHERE case_id = ? ORDER BY due_date
            """,
            (case_id,),
        ).fetchall()

        tables = connection.execute(
            "SELECT * FROM extraction_tables WHERE case_id = ? ORDER BY created_at",
            (case_id,),
        ).fetchall()

        exported_tables = []
        for table in tables:
            cells = connection.execute(
                """
                SELECT row_key, row_label, column_key, value, source_id, locator
                FROM extraction_cells WHERE table_id = ?
                ORDER BY row_label, column_key
                """,
                (table["id"],),
            ).fetchall()
            exported_tables.append(
                {
                    "name": table["name"],
                    "columns": _loads(table["columns"], []),
                    "cells": [
                        {
                            "row_key": cell["row_key"],
                            "row_label": cell["row_label"],
                            "column_key": cell["column_key"],
                            "value": cell["value"],
                            "source_id": cell["source_id"],
                            "locator": _loads(cell["locator"], None),
                        }
                        for cell in cells
                    ],
                }
            )

    return {
        "format": FORMAT,
        "version": VERSION,
        "exported_at": utc_now(),
        "includes": ["case", "deadlines", "extraction_tables"],
        "excludes": ["materials_binary", "parse_versions", "segments"],
        "case": {
            "name": case["name"],
            "case_no": case["case_no"] or "",
            "case_type": case["case_type"] or "",
            "jurisdiction": case["jurisdiction"] or "",
            "stage": case["stage"] or "",
            "lead_user": case["lead_user"] or "",
            "opposing_party": case["opposing_party"] or "",
            "confidentiality": case["confidentiality"] or "normal",
        },
        "deadlines": [
            {
                "title": row["title"],
                "deadline_type": row["deadline_type"],
                "due_date": row["due_date"],
                "reminder_rules": _loads(row["reminder_rules"], []),
                "is_completed": bool(row["is_completed"]),
                "assignee": row["assignee"],
            }
            for row in deadlines
        ],
        "extraction_tables": exported_tables,
    }


def import_case(db_path: Path, package: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(package, dict) or package.get("format") != FORMAT:
        raise PackageError("不是 SLP 案件包")
    if int(package.get("version") or 0) > VERSION:
        raise PackageError("案件包版本高于当前应用，请先升级")

    case_payload = package.get("case") or {}
    name = str(case_payload.get("name") or "").strip()
    if not name:
        raise PackageError("案件包缺少案件名称")

    repository = CaseRepository(db_path)

    def make_payload(candidate: str) -> CaseCreate:
        return CaseCreate(
            name=candidate,
            case_no=str(case_payload.get("case_no") or "")[:80],
            case_type=str(case_payload.get("case_type") or "")[:40],
            jurisdiction=str(case_payload.get("jurisdiction") or "")[:120],
            stage=str(case_payload.get("stage") or "")[:40],
            lead_user=str(case_payload.get("lead_user") or "")[:80],
            opposing_party=str(case_payload.get("opposing_party") or "")[:160],
            confidentiality=case_payload.get("confidentiality") or "normal",
        )

    # 案件名唯一：导入时若重名，自动追加「（导入 N）」
    created = None
    for attempt in range(0, 20):
        candidate = name if attempt == 0 else f"{name}（导入{f' {attempt}' if attempt > 1 else ''}）"
        try:
            created = repository.create(make_payload(candidate))
            break
        except CaseConflictError:
            continue
    if created is None:
        raise PackageError("同名案件过多，导入失败；请先重命名或删除部分案件")

    now = utc_now()
    deadline_count = 0
    cell_count = 0
    with db_connect(db_path) as connection:
        for item in package.get("deadlines") or []:
            title = str(item.get("title") or "").strip()
            due_date = str(item.get("due_date") or "").strip()
            if not title or not due_date:
                continue
            connection.execute(
                """
                INSERT INTO deadlines(
                    id, case_id, source_material_id, title, deadline_type,
                    due_date, reminder_rules, is_completed, assignee, created_at
                ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    created.id,
                    title,
                    item.get("deadline_type") or "CONTRACTUAL",
                    due_date,
                    json.dumps(item.get("reminder_rules") or [], ensure_ascii=False),
                    1 if item.get("is_completed") else 0,
                    item.get("assignee"),
                    now,
                ),
            )
            deadline_count += 1

        for table in package.get("extraction_tables") or []:
            table_name = str(table.get("name") or "").strip()
            columns = table.get("columns") or []
            if not table_name or not columns:
                continue
            table_id = str(uuid.uuid4())
            connection.execute(
                """
                INSERT INTO extraction_tables(id, case_id, name, columns, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (table_id, created.id, table_name, json.dumps(columns, ensure_ascii=False), now),
            )
            for cell in table.get("cells") or []:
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
                        str(cell.get("row_key") or ""),
                        str(cell.get("row_label") or ""),
                        str(cell.get("column_key") or ""),
                        cell.get("value"),
                        cell.get("source_id"),
                        json.dumps(cell["locator"], ensure_ascii=False) if cell.get("locator") else None,
                        now,
                    ),
                )
                cell_count += 1

    return {
        "case_id": created.id,
        "case_name": created.name,
        "deadlines": deadline_count,
        "extraction_tables": len(package.get("extraction_tables") or []),
        "cells": cell_count,
        "note": "案件包不含材料原件；如需完整迁移请另行备份材料目录。",
    }
