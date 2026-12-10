"""C2 Playbook 检查：用启用中的规则逐条比对合同条款。

只做确定性判断，不调用模型：
- 规则按 clause_topic 的关键词命中条款正文/标题
- 命中 → matched（有待律师或 LLM 判定合规/偏离）
- 未命中 → missing（合同缺少该主题条款，这是律师最关心的信号）
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from .db import connect as db_connect

_SPLIT = re.compile(r"[、,，;；/\s]+")


def _keywords(topic: str) -> list[str]:
    return [part for part in _SPLIT.split(topic or "") if len(part) >= 2]


def _snippet(text: str, keyword: str, *, width: int = 40) -> str:
    index = text.find(keyword)
    if index == -1:
        return text[: width * 2]
    start = max(0, index - width)
    end = min(len(text), index + width)
    prefix = "…" if start > 0 else ""
    suffix = "…" if end < len(text) else ""
    return f"{prefix}{text[start:end]}{suffix}"


class PlaybookChecker:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def check(
        self,
        case_id: str,
        material_id: str,
        our_role: str | None = None,
    ) -> dict[str, Any]:
        with db_connect(self.db_path) as connection:
            material = connection.execute(
                "SELECT id, case_id, current_version_id FROM materials WHERE id = ?",
                (material_id,),
            ).fetchone()
            if material is None or material["case_id"] != case_id:
                raise LookupError("材料不存在或不属于该案件")
            version_id = material["current_version_id"]
            if not version_id:
                raise LookupError("材料尚未解析完成，暂无条款可比对")

            clauses = connection.execute(
                """
                SELECT clause_id, number, title, content, locator
                FROM material_clauses
                WHERE parse_version_id = ?
                ORDER BY sequence
                """,
                (version_id,),
            ).fetchall()

            rules = connection.execute(
                """
                SELECT id, name, category, our_role, clause_topic, rule_text, severity
                FROM playbook_rules
                WHERE active = 1
                ORDER BY
                  CASE severity WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 1 ELSE 2 END,
                  created_at DESC
                """
            ).fetchall()

        findings: list[dict[str, Any]] = []
        for rule in rules:
            rule_role = rule["our_role"]
            if our_role and rule_role and rule_role != our_role:
                continue

            keywords = _keywords(rule["clause_topic"])
            matches: list[dict[str, Any]] = []
            for clause in clauses:
                haystack = f"{clause['title'] or ''}\n{clause['content'] or ''}"
                hit = next((kw for kw in keywords if kw in haystack), None)
                if hit is None:
                    continue
                locator = clause["locator"]
                try:
                    locator = json.loads(locator) if isinstance(locator, str) else locator
                except ValueError:
                    locator = {}
                matches.append(
                    {
                        "clause_id": clause["clause_id"],
                        "number": clause["number"],
                        "title": clause["title"],
                        "locator": locator or {},
                        "snippet": _snippet(haystack, hit),
                    }
                )

            findings.append(
                {
                    "rule_id": rule["id"],
                    "rule_name": rule["name"],
                    "category": rule["category"],
                    "severity": rule["severity"],
                    "clause_topic": rule["clause_topic"],
                    "rule_text": rule["rule_text"],
                    "status": "matched" if matches else "missing",
                    "matches": matches[:5],
                }
            )

        missing = sum(1 for item in findings if item["status"] == "missing")
        return {
            "material_id": material_id,
            "clause_count": len(clauses),
            "rule_count": len(findings),
            "missing_count": missing,
            "matched_count": len(findings) - missing,
            "findings": findings,
        }
