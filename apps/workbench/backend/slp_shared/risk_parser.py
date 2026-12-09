"""风险解析共享函数"""

from typing import Any

# 风险等级常量
RISK_LEVELS = ("高危", "中等", "提示")
RISK_LEVEL_KEYWORDS = {"高危", "高风险", "中等风险", "中等", "提示风险", "提示"}


def parse_risks_from_body(body: str) -> list[dict[str, Any]]:
    """从合同审查报告的"二、风险清单"章节解析结构化风险项。

    保底策略：按行扫描匹配三级关键词，尝试提取条款引用/风险说明/修改建议/法律依据。
    解析失败时返回空列表，前端仍可显示完整 body。
    """
    if not body:
        return []

    risks: list[dict[str, Any]] = []
    current_level: str | None = None
    current_risk: dict[str, Any] | None = None

    def _finalize():
        nonlocal current_risk
        if current_risk is not None and current_risk.get("excerpt"):
            risks.append(current_risk)
        current_risk = None

    for raw_line in (body or "").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        # 匹配风险三级标题
        if any(keyword in line for keyword in RISK_LEVEL_KEYWORDS):
            _finalize()
            for level in RISK_LEVELS:
                if level in line:
                    current_level = level
                    break
            # 尝试在同一行提取风险项
            import re

            if current_level:
                m = re.search(r"风险条款[：:]\s*(.+?)(?:[；;]\s*风险说明|$)", line)
                if m:
                    current_risk = {"level": current_level, "excerpt": m.group(1).strip()}
            continue
        # 子字段匹配
        if current_level and current_risk is not None:
            import re

            for field, pattern in (
                ("excerpt", r"风险条款[：:]\s*(.+)"),
                ("risk_issue", r"风险说明[：:]\s*(.+)"),
                ("suggestion", r"修改建议[：:]\s*(.+)"),
                ("revision", r"修改后条款[：:]\s*(.+)"),
                ("legal_basis", r"法律依据[：:]\s*(.+)"),
            ):
                m_field = re.match(pattern, line)
                if m_field and not current_risk.get(field):
                    current_risk[field] = m_field.group(1).strip()
                    break
            continue
        # 普通行且在二级风险区块
        if current_level and current_risk is None:
            import re

            m = re.match(r"^[-*]\s*(.+)", line)
            if m:
                excerpt = m.group(1).strip()
                current_risk = {"level": current_level, "excerpt": excerpt}
                continue

    _finalize()
    # 补齐空字段
    for risk in risks:
        risk.setdefault("risk_issue", "")
        risk.setdefault("suggestion", "")
        risk.setdefault("revision", "")
        risk.setdefault("legal_basis", "")
    return risks
