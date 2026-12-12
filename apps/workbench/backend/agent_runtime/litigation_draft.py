"""法律文书起草的业务校验与确定性组装。

模型只负责章节内容；当事人、诉请、证据清单、法律依据、落款由 SLP 统一组装，
避免模型自由发挥导致结构缺失或引用不可追溯。
"""

from __future__ import annotations

import re

from ..cases import utc_now
from ..litigation_documents import DOC_TYPE_LABELS
from .schemas import (
    AGENT_SCHEMA_VERSION,
    LegalAuthority,
    LegalDraftAnalysis,
    ValidationIssue,
    ValidationReport,
)

_HANDLE_RE = re.compile(r"\[\[(L[1-9][0-9]*)\]\]")
_TEXT_LAW_RE = re.compile(r"《[^《》]{2,60}》\s*第[0-9一二三四五六七八九十百千两零〇]+条")


def _issue(
    code: str,
    message: str,
    *,
    severity: str = "error",
    risk_index: int | None = None,
) -> ValidationIssue:
    return ValidationIssue(
        code=code,
        severity=severity,
        message=message,
        risk_index=risk_index,
    )


def validate_legal_draft(
    analysis: LegalDraftAnalysis,
    doc_type: str,
    authorities: list[LegalAuthority],
) -> ValidationReport:
    issues: list[ValidationIssue] = []
    handles = {authority.handle for authority in authorities}

    if analysis.schema_version != AGENT_SCHEMA_VERSION:
        issues.append(
            _issue(
                "schema_version_mismatch",
                f"模型返回的 schema_version={analysis.schema_version}，当前契约={AGENT_SCHEMA_VERSION}",
                severity="warning",
            )
        )

    if doc_type not in DOC_TYPE_LABELS:
        issues.append(_issue("unknown_doc_type", f"不支持的文书类型：{doc_type}"))

    if doc_type == "complaint" and not analysis.claims:
        issues.append(_issue("missing_claims", "民事起诉状必须包含诉讼请求"))

    if doc_type in {"complaint", "defense"} and not analysis.evidence:
        issues.append(
            _issue(
                "missing_evidence",
                "文书未列明证据清单，需律师根据案件材料补充",
                severity="warning",
            )
        )

    if not authorities:
        issues.append(
            _issue(
                "no_authority",
                "本次起草没有可引用的法条来源，法律依据需人工核实",
                severity="warning",
            )
        )

    cited: set[str] = set(analysis.authorities)
    for section in analysis.sections:
        cited |= set(_HANDLE_RE.findall(section.content))
        cited |= set(_HANDLE_RE.findall(section.legal_basis))
    unknown = cited - handles
    if unknown:
        issues.append(
            _issue(
                "unknown_citation",
                f"文书中引用了不存在的法条来源：{', '.join(sorted(unknown))}",
            )
        )

    inline_citations = set()
    for section in analysis.sections:
        inline_citations |= set(_HANDLE_RE.findall(section.content))
    if authorities and not inline_citations:
        issues.append(
            _issue(
                "no_inline_citation",
                "正文未在论述中引用 [[Lx]]；报告末尾会统一列出法律依据，建议律师在正文关键结论处补引",
                severity="warning",
            )
        )

    textual_citations = []
    for section in analysis.sections:
        textual_citations.extend(_TEXT_LAW_RE.findall(section.content))
    if textual_citations and not cited:
        issues.append(
            _issue(
                "text_citation_without_handle",
                "正文使用了《法名》第X条文字引用，但没有对应 [[Lx]] handle，确认前需补充",
                severity="warning",
            )
        )

    for index, question in enumerate(analysis.unresolved_questions[:5]):
        issues.append(
            _issue(
                "unresolved_question",
                f"待确认：{question}",
                severity="warning",
                risk_index=index,
            )
        )

    return ValidationReport(
        passed=not any(issue.severity == "error" for issue in issues),
        issues=issues,
        checked_at=utc_now(),
    )


def compose_legal_draft(
    analysis: LegalDraftAnalysis,
    doc_type: str,
    authorities: list[LegalAuthority],
) -> str:
    label = DOC_TYPE_LABELS.get(doc_type, "法律文书")
    title = analysis.title.strip() or label
    lines: list[str] = [title, "", "当事人信息", analysis.parties.strip(), ""]

    if analysis.claims:
        claim_heading = {
            "complaint": "诉讼请求",
            "defense": "答辩请求",
            "representation": "代理请求",
            "legal_opinion": "请求事项",
        }.get(doc_type, "请求事项")
        lines.extend([claim_heading, ""])
        for index, claim in enumerate(analysis.claims, start=1):
            lines.append(f"{index}. {claim.strip()}")
        lines.append("")

    lines.extend(["事实与理由", analysis.facts_summary.strip(), ""])

    for section in analysis.sections:
        heading = section.heading.strip()
        if not heading:
            continue
        lines.extend([heading, "", section.content.strip(), ""])
        if section.legal_basis.strip():
            lines.extend([f"法律依据：{section.legal_basis.strip()}", ""])

    lines.extend(["证据清单", ""])
    if analysis.evidence:
        for index, evidence in enumerate(analysis.evidence, start=1):
            details = "；".join(part for part in (evidence.source.strip(), evidence.purpose.strip()) if part)
            suffix = f"（{details}）" if details else ""
            lines.append(f"{index}. {evidence.name.strip()}{suffix}")
    else:
        lines.append("（未提供证据材料，需律师补充）")
    lines.append("")

    lines.extend(["法律依据", ""])
    by_handle = {authority.handle: authority for authority in authorities}
    selected: list[str] = []
    for handle in analysis.authorities:
        if handle in by_handle and handle not in selected:
            selected.append(handle)
    if not selected:
        selected = [authority.handle for authority in authorities]
    if selected:
        for handle in selected:
            authority = by_handle[handle]
            label_text = f"《{authority.law_name}》" if authority.law_name else ""
            article = f"第{authority.article}条" if authority.article else ""
            lines.append(f"- {label_text}{article} [[{handle}]]")
    else:
        lines.append("（本次检索未获得可用法条来源，需律师补充并核对）")
    lines.append("")

    if doc_type in {"complaint", "defense"}:
        lines.extend(["此致", "XX人民法院", "", "具状人：", "日期："])
    elif doc_type == "representation":
        lines.extend(["此致", "XX人民法院", "", "代理人：", "日期："])
    else:
        lines.extend(["律师事务所：", "经办律师：", "日期："])

    return "\n".join(lines).strip() + "\n"
