"""普通审查和起草共用证据编号、法条定位和提示上下文。"""

import re
from typing import Any


def _article(value: str) -> int | None:
    match = re.search(r"第?([0-9零〇一二三四五六七八九十百千两]+)条", value)
    if not match:
        return None
    digits = match[1]
    if digits.isdecimal():
        return int(digits)
    result = current = 0
    for char in digits.replace("两", "二").replace("〇", "零"):
        if char in "十百千":
            result += (current or 1) * {"十": 10, "百": 100, "千": 1000}[char]
            current = 0
        else:
            current = "零一二三四五六七八九".index(char)
    return result + current or None


def build_evidence_pack(retrieval_result: dict[str, Any], max_items: int = 30) -> list[dict[str, Any]]:
    pack = []
    for row in retrieval_result.get("results", retrieval_result.get("items", []))[:max_items]:
        title = str(row.get("title") or row.get("name") or "").strip()
        text = str(row.get("content") or row.get("excerpt") or "").strip()
        locator = row.get("locator") or {}
        metadata = row.get("metadata") or {}
        label = metadata.get("law_name") or metadata.get("document_title") or title
        match = re.search(r"《([^《》]+)》", label)
        law = match[1] if match else re.split(r"第[0-9一二三四五六七八九十百千零〇]+条", label)[0].strip()
        if not law or not text:
            continue
        raw = str(locator.get("article") or row.get("article") or "")
        number = int(raw) if raw.isdecimal() else _article(raw) or _article(title) or _article(text[:300])
        pack.append(
            {
                "title": title,
                "law_name": law,
                "text": text,
                "article": number,
                "locator": locator,
                "source_ref": row.get("source_ref") or {},
                "retrieval_score": row.get("score") or 0.0,
            }
        )
    return pack


def render_evidence(pack: list[dict[str, Any]]) -> str:
    lines = []
    for index, item in enumerate(pack, 1):
        number = f"第{item['article']}条" if item["article"] else ""
        lines.append(f"[[L{index}]] 《{item['law_name']}》{number} {item['text'][:500]}")
    if lines:
        lines.append("每次引用法条时必须在法条后保留对应编号，如 [[L1]]。")
    return "\n".join(lines)
