"""合同条款确定性解析。

模型不负责发明 clause_id；本模块从合同原文生成稳定锚点，
供结构化输出回填与业务校验使用。
"""

from __future__ import annotations

import difflib
import re
import unicodedata

from .schemas import ClauseRef

CLAUSE_PARSER_VERSION = "v1"

_ARTICLE_HEADING = re.compile(
    r"^[ \t]*(第[0-9一二三四五六七八九十百千两]+条)[ \t]*([^\n]{0,100})",
    re.MULTILINE,
)
_CN_SECTION_HEADING = re.compile(
    r"^[ \t]*([一二三四五六七八九十]+、)[ \t]*([^\n]{0,100})",
    re.MULTILINE,
)
_NUM_SECTION_HEADING = re.compile(
    r"^[ \t]*(\d{1,3}[.、])[ \t]*([^\n]{0,100})",
    re.MULTILINE,
)


def normalize_text(text: str) -> str:
    """NFKC + 去空白，用于原文引用比对。"""
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", text or ""))


def _make_clause(
    *,
    sequence: int,
    number: str,
    title: str,
    text: str,
    start: int,
    end: int,
) -> ClauseRef:
    return ClauseRef(
        clause_id=f"clause-{sequence}",
        sequence=sequence,
        number=number.strip()[:40],
        title=title.strip()[:120],
        text=text.strip(),
        start=max(start, 0),
        end=max(end, start),
    )


def build_clause_index(text: str) -> list[ClauseRef]:
    source = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    if not source.strip():
        return []

    matches = list(_ARTICLE_HEADING.finditer(source))
    if not matches:
        matches = list(_CN_SECTION_HEADING.finditer(source))
    if not matches:
        matches = list(_NUM_SECTION_HEADING.finditer(source))

    if not matches:
        return [
            _make_clause(
                sequence=1,
                number="",
                title="",
                text=source,
                start=0,
                end=len(source),
            )
        ]

    clauses: list[ClauseRef] = []
    first_start = matches[0].start()
    if first_start > 0 and source[:first_start].strip():
        clauses.append(
            _make_clause(
                sequence=1,
                number="",
                title="前言",
                text=source[:first_start],
                start=0,
                end=first_start,
            )
        )

    for index, match in enumerate(matches):
        start = match.start()
        end = matches[index + 1].start() if index + 1 < len(matches) else len(source)
        clauses.append(
            _make_clause(
                sequence=len(clauses) + 1,
                number=match.group(1),
                title=match.group(2),
                text=source[start:end],
                start=start,
                end=end,
            )
        )
    return clauses


def clause_map(clauses: list[ClauseRef]) -> dict[str, ClauseRef]:
    return {clause.clause_id: clause for clause in clauses}


def find_clause_for_text(clauses: list[ClauseRef], text: str) -> ClauseRef | None:
    """按原文引用反查条款；先精确匹配，再做相似度兜底。"""
    normalized = normalize_text(text)
    if not normalized:
        return None
    for clause in clauses:
        if normalized in normalize_text(clause.text):
            return clause

    best: tuple[float, ClauseRef] | None = None
    for clause in clauses:
        ratio = difflib.SequenceMatcher(None, normalized, normalize_text(clause.text)).ratio()
        if best is None or ratio > best[0]:
            best = (ratio, clause)
    if best is not None and best[0] >= 0.85:
        return best[1]
    return None
