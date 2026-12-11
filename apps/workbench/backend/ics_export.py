"""把期限导出为 iCalendar（.ics），可双击导入 macOS / iCloud 日历。

设计取舍：
- 只做「单向导出」，不做 CalDAV 同步（同步需要 Apple ID 应用专用密码）
- 全天事件：DTSTART;VALUE=DATE + DTEND 次日
- UID 固定为 slp-deadline-<id>@slp.local，重复导入同一文件不会产生重复事件
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from .db import connect as db_connect


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _fold(line: str) -> str:
    """RFC 5545：每行不超过 75 个八位组，续行以空格开头。"""
    encoded = line.encode("utf-8")
    if len(encoded) <= 75:
        return line
    chunks: list[str] = []
    current = b""
    for byte in encoded:
        if len(current) + 1 > 73:
            chunks.append(current.decode("utf-8", "ignore"))
            current = b""
        current += bytes([byte])
    if current:
        chunks.append(current.decode("utf-8", "ignore"))
    return "\r\n ".join(chunks)


def _date_value(value: str) -> str:
    return value.replace("-", "")[:8]


class IcsExporter:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def export(self, case_id: str | None = None) -> str:
        with db_connect(self.db_path) as connection:
            if case_id:
                rows = connection.execute(
                    """
                    SELECT d.*, c.name AS case_name
                    FROM deadlines d JOIN cases c ON c.id = d.case_id
                    WHERE d.case_id = ?
                    ORDER BY d.due_date
                    """,
                    (case_id,),
                ).fetchall()
            else:
                rows = connection.execute(
                    """
                    SELECT d.*, c.name AS case_name
                    FROM deadlines d JOIN cases c ON c.id = d.case_id
                    ORDER BY d.due_date
                    """
                ).fetchall()

        lines = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//SLP//Legal Workbench//CN",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH",
            "X-WR-CALNAME:SLP 期限",
        ]

        for row in rows:
            due = str(row["due_date"])[:10]
            try:
                due_date = date.fromisoformat(due)
            except ValueError:
                continue
            end_date = due_date + timedelta(days=1)

            description_parts = [f"案件：{row['case_name']}"]
            if row["assignee"]:
                description_parts.append(f"负责人：{row['assignee']}")
            if row["deadline_type"]:
                description_parts.append(f"类型：{row['deadline_type']}")
            description_parts.append(f"SLP 期限 ID：{row['id']}")

            lines.extend(
                [
                    "BEGIN:VEVENT",
                    f"UID:slp-deadline-{row['id']}@slp.local",
                    f"DTSTAMP:{_date_value(due)}T000000Z",
                    f"DTSTART;VALUE=DATE:{_date_value(due)}",
                    f"DTEND;VALUE=DATE:{end_date.strftime('%Y%m%d')}",
                    f"SUMMARY:{_escape(str(row['title']))}",
                    f"DESCRIPTION:{_escape(chr(10).join(description_parts))}",
                    f"CATEGORIES:{_escape(str(row['case_name']))}",
                    "TRANSP:TRANSPARENT",
                ]
            )
            if row["is_completed"]:
                lines.append("STATUS:CONFIRMED")
                lines.append("X-SLP-COMPLETED:TRUE")
            else:
                lines.append("STATUS:TENTATIVE")
            lines.append("END:VEVENT")

        lines.append("END:VCALENDAR")
        folded = [_fold(line) for line in lines]
        return "\r\n".join(folded) + "\r\n"


def reminder_summary(db_path: Path) -> dict[str, Any]:
    """给界面用的小统计（不参与导出）。"""
    with db_connect(db_path) as connection:
        row = connection.execute("SELECT COUNT(*) AS total FROM deadlines").fetchone()
    return {"total": row["total"] if row else 0, "rules": json.dumps([])}
