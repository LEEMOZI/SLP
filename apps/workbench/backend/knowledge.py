"""D2 跨案知识库：在全部案件的材料段落与检索证据中做关键词检索。

定位：本地小所的"经验复用"第一版。
- 不做向量检索（Chroma 已用于单案检索），此处用 SQL 关键词匹配，结果可解释
- 只返回可回溯字段（case_id / source_id / locator），便于跳回原文
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .db import connect as db_connect


def _snippet(text: str, query: str, *, width: int = 60) -> str:
    index = text.lower().find(query.lower())
    if index == -1:
        return text[: width * 2]
    start = max(0, index - width)
    end = min(len(text), index + width)
    prefix = "…" if start > 0 else ""
    suffix = "…" if end < len(text) else ""
    return f"{prefix}{text[start:end]}{suffix}"


def _loads(raw: Any) -> dict[str, Any]:
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    try:
        parsed = json.loads(raw)
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


class KnowledgeRepository:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def search(self, query: str, limit: int = 20) -> list[dict[str, Any]]:
        keyword = (query or "").strip()
        if len(keyword) < 2:
            return []
        pattern = f"%{keyword}%"
        capped = max(1, min(limit, 50))

        with db_connect(self.db_path) as connection:
            material_rows = connection.execute(
                """
                SELECT seg.id AS source_id, seg.text, seg.locator, seg.sequence,
                       m.id AS material_id, m.original_name,
                       c.id AS case_id, c.name AS case_name
                FROM material_segments seg
                JOIN material_parse_versions v ON v.id = seg.parse_version_id
                JOIN materials m ON m.id = v.material_id AND m.current_version_id = v.id
                JOIN cases c ON c.id = m.case_id
                WHERE seg.text LIKE ?
                  AND seg.status IN ('ok', 'partial')
                  AND v.status IN ('success', 'partial')
                ORDER BY c.updated_at DESC, seg.sequence
                LIMIT ?
                """,
                (pattern, capped),
            ).fetchall()

            evidence_rows = connection.execute(
                """
                SELECT e.id AS source_id, e.title, e.content, e.excerpt,
                       e.source_label, e.locator,
                       c.id AS case_id, c.name AS case_name
                FROM evidence_items e
                JOIN cases c ON c.id = e.case_id
                WHERE (e.title LIKE ? OR e.content LIKE ? OR e.excerpt LIKE ?)
                ORDER BY c.updated_at DESC
                LIMIT ?
                """,
                (pattern, pattern, pattern, capped),
            ).fetchall()

        results: list[dict[str, Any]] = []
        for row in material_rows:
            text = str(row["text"] or "")
            results.append(
                {
                    "kind": "material_segment",
                    "source_id": row["source_id"],
                    "case_id": row["case_id"],
                    "case_name": row["case_name"],
                    "title": row["original_name"],
                    "source_label": "案件材料",
                    "locator": _loads(row["locator"]),
                    "snippet": _snippet(text, keyword),
                }
            )

        for row in evidence_rows:
            text = str(row["content"] or row["excerpt"] or "")
            results.append(
                {
                    "kind": "evidence",
                    "source_id": row["source_id"],
                    "case_id": row["case_id"],
                    "case_name": row["case_name"],
                    "title": row["title"] or "检索证据",
                    "source_label": row["source_label"] or "检索",
                    "locator": _loads(row["locator"]),
                    "snippet": _snippet(text or str(row["title"] or ""), keyword),
                }
            )

        return results[:capped]
