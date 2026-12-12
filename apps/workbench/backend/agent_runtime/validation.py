"""SLP 业务校验层。

结构化输出合法 != 法律结论正确。本模块独立检查：
- clause_id 是否真实存在；
- 引用原文是否能在对应条款中找到；
- 高风险是否给出可替换文本并强制人工复核；
- 法条引用是否能追溯到本次检索来源。
"""

from __future__ import annotations

import difflib
import re
from typing import Any

from ..cases import utc_now
from ..contract_reviews import LawSource
from .clauses import clause_map, normalize_text
from .schemas import (
    AGENT_SCHEMA_VERSION,
    ClauseRef,
    ContractReviewAnalysis,
    LegalAuthority,
    RiskFinding,
    ValidationIssue,
    ValidationReport,
)

_HANDLE_RE = re.compile(r"\[\[(L[1-9][0-9]*)\]\]")
_LAW_RE = re.compile(r"《([^《》]{2,60})》")
_ARTICLE_RE = re.compile(r"第([0-9一二三四五六七八九十百千两]+)条")

_CN_DIGITS = {
    "零": 0,
    "一": 1,
    "二": 2,
    "两": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "七": 7,
    "八": 8,
    "九": 9,
}

_RISK_LEVEL_CODE = {"高危": "HIGH", "中等": "MEDIUM", "提示": "LOW"}


def _cn_number(value: str) -> int | None:
    text = (value or "").strip()
    if not text:
        return None
    if text.isdigit():
        return int(text)

    units = {"十": 10, "百": 100, "千": 1000}
    total = 0
    current = 0
    for character in text:
        if character in _CN_DIGITS:
            current = _CN_DIGITS[character]
        elif character in units:
            total += (current or 1) * units[character]
            current = 0
        elif character in {"零", "〇"}:
            current = 0
    return total + current if total or current else None


def _article_number(value: str) -> int | None:
    match = _ARTICLE_RE.search(value or "")
    if match:
        return _cn_number(match.group(1))
    return _cn_number(re.sub(r"[^0-9一二三四五六七八九十百千两]", "", value or ""))


def _text_supported(original: str, source: str) -> bool:
    normalized = normalize_text(original)
    haystack = normalize_text(source)
    if not normalized:
        return False
    if normalized in haystack:
        return True
    if len(normalized) < 8:
        return False
    return difflib.SequenceMatcher(None, normalized, haystack).ratio() >= 0.85


def _issue(
    code: str,
    message: str,
    *,
    severity: str = "error",
    risk_index: int | None = None,
    clause_id: str | None = None,
) -> ValidationIssue:
    return ValidationIssue(
        code=code,
        severity=severity,
        message=message,
        risk_index=risk_index,
        clause_id=clause_id,
    )


def _authority_supports(legal_basis: str, authorities: list[LegalAuthority]) -> bool:
    laws = [match.group(1).strip() for match in _LAW_RE.finditer(legal_basis or "")]
    if not laws:
        return False
    articles = {_cn_number(match.group(1)) for match in _ARTICLE_RE.finditer(legal_basis or "")}
    articles.discard(None)
    for law in laws:
        for authority in authorities:
            name_matches = bool(authority.law_name) and (law in authority.law_name or authority.law_name in law)
            if not name_matches:
                continue
            if not articles or not authority.article:
                return True
            if _article_number(authority.article) in articles:
                return True
    return False


def validate_analysis(
    analysis: ContractReviewAnalysis,
    clauses: list[ClauseRef],
    authorities: list[LegalAuthority],
) -> ValidationReport:
    issues: list[ValidationIssue] = []
    by_id = clause_map(clauses)
    handles = {authority.handle for authority in authorities}
    seen: set[tuple[str, str]] = set()

    if analysis.schema_version != AGENT_SCHEMA_VERSION:
        issues.append(
            _issue(
                "schema_version_mismatch",
                f"模型返回的 schema_version={analysis.schema_version}，当前契约={AGENT_SCHEMA_VERSION}",
                severity="warning",
            )
        )

    if not authorities:
        issues.append(
            _issue(
                "no_authority",
                "本次审查没有可引用的法条来源，法律依据需人工核实",
                severity="warning",
            )
        )

    for index, risk in enumerate(analysis.risks):
        clause = by_id.get(risk.clause_id)
        if clause is None:
            issues.append(
                _issue(
                    "unknown_clause",
                    f"风险 {index + 1} 引用了不存在的条款锚点 {risk.clause_id}",
                    risk_index=index,
                    clause_id=risk.clause_id,
                )
            )
            continue

        if not _text_supported(risk.original_text, clause.text):
            issues.append(
                _issue(
                    "original_text_mismatch",
                    f"风险 {index + 1} 的原文引用无法在 {clause.clause_id}（{clause.number or clause.title}）中找到",
                    risk_index=index,
                    clause_id=clause.clause_id,
                )
            )

        if risk.risk_level == "高危" and not risk.suggested_text.strip():
            issues.append(
                _issue(
                    "high_risk_without_suggestion",
                    f"风险 {index + 1} 为高危但未给出可直接替换的条款文本",
                    risk_index=index,
                    clause_id=clause.clause_id,
                )
            )
        if risk.risk_level == "高危" and not risk.requires_human_review:
            issues.append(
                _issue(
                    "high_risk_requires_review",
                    f"风险 {index + 1} 为高危，必须标记 requires_human_review=true",
                    risk_index=index,
                    clause_id=clause.clause_id,
                )
            )

        cited = set(_HANDLE_RE.findall(risk.legal_basis or ""))
        unknown = cited - handles
        if unknown:
            issues.append(
                _issue(
                    "unknown_authority_handle",
                    f"风险 {index + 1} 引用了不存在的法条来源 {', '.join(sorted(unknown))}",
                    severity="warning",
                    risk_index=index,
                    clause_id=clause.clause_id,
                )
            )
        elif risk.legal_basis.strip() and not _authority_supports(risk.legal_basis, authorities):
            issues.append(
                _issue(
                    "unverified_legal_basis",
                    f"风险 {index + 1} 的法律依据未能对应到本次检索来源，需人工核实",
                    severity="warning",
                    risk_index=index,
                    clause_id=clause.clause_id,
                )
            )

        dedupe_key = (risk.clause_id, risk.risk_type.strip())
        if dedupe_key in seen and risk.risk_type.strip():
            issues.append(
                _issue(
                    "duplicate_risk",
                    f"风险 {index + 1} 与同条款的其他风险类型重复",
                    severity="warning",
                    risk_index=index,
                    clause_id=clause.clause_id,
                )
            )
        seen.add(dedupe_key)

    if not analysis.risks:
        issues.append(_issue("no_risk_findings", "模型未识别出任何风险，请人工复核合同", severity="warning"))

    return ValidationReport(
        passed=not any(issue.severity == "error" for issue in issues),
        issues=issues,
        checked_at=utc_now(),
    )


def _clause_label(clause: ClauseRef | None, risk: RiskFinding) -> str:
    if clause is not None:
        label = " ".join(part for part in (clause.number, clause.title) if part).strip()
        if label:
            return label
    return risk.clause_number.strip() or risk.clause_id


def compose_report(
    analysis: ContractReviewAnalysis,
    clauses: list[ClauseRef],
    authorities: list[LegalAuthority],
    validation: ValidationReport,
) -> str:
    by_id = clause_map(clauses)
    lines = [
        "# 合同审查报告（Agent 辅助草稿）",
        "",
        "> 本报告由结构化模型输出生成，条款锚点与法条来源已做自动校验；仍须律师复核后方可作为正式意见。",
        "",
        "## 一、审查结论",
        "",
        analysis.summary.strip(),
        "",
    ]

    if analysis.risks:
        lines.extend(["## 二、风险清单", ""])
        for index, risk in enumerate(analysis.risks, start=1):
            clause = by_id.get(risk.clause_id)
            lines.append(f"### {index}. [{risk.risk_level}] {_clause_label(clause, risk)}")
            lines.append("")
            lines.append(f"- **风险条款**：{risk.original_text.strip()}")
            lines.append(f"- **风险说明**：{risk.risk_description.strip()}")
            lines.append(f"- **修改建议**：{risk.suggestion.strip()}")
            lines.append(f"- **修改后条款**：{risk.suggested_text.strip() or '无'}")
            lines.append(
                f"- **法律依据**：{risk.legal_basis.strip() or '（本次检索证据未覆盖，建议人工核对相关法律规定）'}"
            )
            lines.append("")
    else:
        lines.extend(["## 二、风险清单", "", "本次结构化审查未识别出需提示的风险，请人工复核。", ""])

    lines.extend(["## 三、审查依据（本次检索）", ""])
    if authorities:
        for authority in authorities:
            label = f"{authority.law_name} {authority.article}".strip() or authority.title
            lines.append(f"- {label} [[{authority.handle}]]")
    else:
        lines.append("- 本次检索未获得可用法条来源，法律依据需人工核对。")
    lines.append("")

    lines.extend(["## 四、缺失条款提示", ""])
    if analysis.missing_clauses:
        lines.extend(f"- {item}" for item in analysis.missing_clauses)
    else:
        lines.append("- 未发现明显缺失的必要条款（仍需律师按交易背景复核）。")
    lines.append("")

    lines.extend(["## 五、待确认事项", ""])
    if analysis.unresolved_questions:
        lines.extend(f"- {item}" for item in analysis.unresolved_questions)
    else:
        lines.append("- 无模型主动提出的待确认事项。")
    lines.append("")

    issues = [issue for issue in validation.issues if issue.severity == "warning"]
    if issues:
        lines.extend(["## 六、自动校验提示", ""])
        lines.extend(f"- {issue.message}" for issue in issues)
        lines.append("")

    return "\n".join(lines).strip() + "\n"


def to_repository_risks(analysis: ContractReviewAnalysis, clauses: list[ClauseRef]) -> list[dict[str, Any]]:
    by_id = clause_map(clauses)
    risks: list[dict[str, Any]] = []
    for risk in analysis.risks:
        clause = by_id.get(risk.clause_id)
        label = _clause_label(clause, risk)
        risks.append(
            {
                "level": risk.risk_level,
                "excerpt": label,
                "risk_issue": risk.risk_description,
                "suggestion": risk.suggestion,
                "revision": risk.suggested_text or "无",
                "legal_basis": risk.legal_basis,
                "clause_id": risk.clause_id,
                "risk_level": _RISK_LEVEL_CODE[risk.risk_level],
                "issue_category": risk.risk_type,
                "issue_title": label,
                "rationale": risk.risk_description,
                "original_text": risk.original_text,
                "suggested_text": risk.suggested_text,
            }
        )
    return risks


def to_law_sources(authorities: list[LegalAuthority], case_id: str) -> dict[str, LawSource]:
    sources: dict[str, LawSource] = {}
    for authority in authorities:
        article_number = _article_number(authority.article)
        sources[authority.handle] = LawSource(
            handle=authority.handle,
            kind="law",
            source_id=authority.handle,
            case_id=case_id,
            title=authority.title or authority.law_name,
            text=authority.snippet[:2000],
            locator=authority.locator or ({"article": authority.article} if authority.article else {}),
            source_label=f"{authority.law_name} {authority.article}".strip(),
            origin_status="completed",
            source_ref=authority.source_ref,
            law_name=authority.law_name,
            article=article_number,
            law_type="statute",
        )
    return sources
