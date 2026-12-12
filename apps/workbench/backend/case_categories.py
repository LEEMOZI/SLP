"""案件分类：两级枚举，前后端共用同一套取值。"""

from __future__ import annotations

CASE_CATEGORIES: dict[str, dict] = {
    "ANNUAL_COUNSEL": {
        "label": "常年法律顾问",
        "children": {},
    },
    "SPECIAL_COUNSEL": {
        "label": "专项法律顾问",
        "children": {
            "LITIGATION": "诉讼类",
            "NON_LITIGATION": "非诉讼类",
        },
    },
    "LITIGATION_CASE": {
        "label": "诉讼案件",
        "children": {
            "CIVIL_COMMERCIAL": "民商诉讼",
            "ADMINISTRATIVE": "行政诉讼",
            "CRIMINAL": "刑事诉讼",
        },
    },
    "ARBITRATION": {
        "label": "仲裁案件",
        "children": {
            "LABOR": "劳动仲裁",
            "COMMERCIAL_ARB": "商事仲裁",
        },
    },
}


def validate_category(category: str | None, subcategory: str | None) -> tuple[str, str | None]:
    """返回规范化后的 (category, subcategory)；非法组合抛 ValueError。"""
    if not category:
        return ("", None)

    meta = CASE_CATEGORIES.get(category)
    if meta is None:
        raise ValueError(f"未知案件分类：{category}")

    children = meta["children"]
    if category == "LITIGATION_CASE" and subcategory in {"CIVIL", "COMMERCIAL"}:
        subcategory = "CIVIL_COMMERCIAL"
    if not children:
        if subcategory:
            raise ValueError(f"{meta['label']}没有子分类")
        return (category, None)

    if not subcategory:
        raise ValueError(f"{meta['label']}必须选择子分类")
    if subcategory not in children:
        raise ValueError(f"{meta['label']}没有子分类：{subcategory}")
    return (category, subcategory)
