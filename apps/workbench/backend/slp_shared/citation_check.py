"""引用校验共享函数"""

import re
from typing import Any

# 从 contract_reviews.py 复制的正则表达式
_CITE_LAW_RE = re.compile(r"《([^《》]{2,40})》")
_CITE_ART_RE = re.compile(r"第([0-9一二三四五六七八九十百千]+)条")


def _norm_article(value: str) -> str | None:
    """归一化条文编号"""
    if not value:
        return None
    value = value.strip()
    # 转换中文数字
    cn_digits = {
        "零": 0,
        "一": 1,
        "二": 2,
        "三": 3,
        "四": 4,
        "五": 5,
        "六": 6,
        "七": 7,
        "八": 8,
        "九": 9,
    }
    if value.isdigit():
        return value
    # 简单处理中文数字
    result = ""
    for char in value:
        if char in cn_digits:
            result += str(cn_digits[char])
        elif char == "十":
            result += "10"
        elif char == "百":
            result += "100"
        elif char.isdigit():
            result += char
    return result if result else None


def _law_matches(law1: str, law2: str) -> bool:
    """判断法律名称是否匹配（忽略格式差异）"""
    if not law1 or not law2:
        return False
    # 简单归一化
    return law1.strip() == law2.strip()


def extract_cited_articles(document: str) -> list[tuple[str, str | None]]:
    """从文档中提取引用的法律和条文。

    返回: [(法律名, 条文编号), ...]
    """
    if not document:
        return []

    results: list[tuple[str, str | None]] = []
    for law_match in _CITE_LAW_RE.finditer(document):
        law_name = law_match.group(1).strip()
        # 尝试提取条文
        after_law = document[law_match.end() :]
        art_match = _CITE_ART_RE.match(after_law)
        if art_match:
            results.append((law_name, art_match.group(1)))
        else:
            results.append((law_name, None))
    return results


def check_citations(document: str, evidence_pack: list[dict[str, Any]]) -> list[str]:
    """引用一致性校验。

    返回 warning 列表（soft，不阻断确认）：
    - 文书引用了检索之外的法律
    - 法律命中但条号未命中
    """
    if not (document or "").strip():
        return ["文档为空，未做法条引用校验。"]

    known: set = set()
    for ev in evidence_pack or []:
        law = (ev.get("law_name") or "").strip()
        num = _norm_article(str(ev.get("article") or ""))
        if law:
            known.add((law, num))
    known_laws = list({law for law, _ in known})

    warnings: list[str] = []
    for law, num in extract_cited_articles(document):
        if not any(_law_matches(law, k) for k in known_laws):
            warnings.append(f"引用了检索结果之外的法律：《{law}》第{num}条 — 请人工核实该条文是否真实存在及现行有效")
        elif not any(_law_matches(law, law_item) and n == num for law_item, n in known if n is not None):
            warnings.append(f"《{law}》第{num}条未在本次检索证据中出现 — 请核实条号及内容是否与案情匹配")
    return warnings
