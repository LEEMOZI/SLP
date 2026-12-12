from apps.workbench.backend.agent_runtime.litigation_draft import (
    compose_legal_draft,
    validate_legal_draft,
)
from apps.workbench.backend.agent_runtime.schemas import (
    AGENT_SCHEMA_VERSION,
    DraftEvidence,
    DraftSection,
    LegalAuthority,
    LegalDraftAnalysis,
)


def _authorities():
    return [
        LegalAuthority(
            handle="L1",
            law_name="民法典",
            article="第五百七十七条",
            title="《民法典》第五百七十七条",
            snippet="当事人一方不履行合同义务或者履行合同义务不符合约定的，应当承担继续履行、采取补救措施或者赔偿损失等违约责任。",
            verified=True,
        )
    ]


def _analysis(**overrides):
    values = {
        "schema_version": AGENT_SCHEMA_VERSION,
        "title": "民事起诉状",
        "parties": "原告：张三，男，1990年出生。\n被告：李四，男，1988年出生。",
        "claims": ["判令被告支付合同款人民币100,000元", "判令被告承担本案诉讼费用"],
        "facts_summary": "2026年1月，原告与被告签订服务合同，原告已按约履行，被告未支付尾款。",
        "sections": [
            DraftSection(
                heading="争议焦点分析",
                content="本案争议焦点为被告是否构成违约。依据《民法典》第五百七十七条 [[L1]]，被告应承担违约责任。",
                legal_basis="《民法典》第五百七十七条 [[L1]]",
            )
        ],
        "evidence": [
            DraftEvidence(name="服务合同", source="原告留存", purpose="证明合同关系及付款约定"),
            DraftEvidence(name="微信聊天记录", source="原告手机", purpose="证明催款事实"),
        ],
        "authorities": ["L1"],
        "unresolved_questions": [],
    }
    values.update(overrides)
    return LegalDraftAnalysis(**values)


def test_legal_draft_validation_passes_for_supported_complaint():
    report = validate_legal_draft(_analysis(), "complaint", _authorities())

    assert report.passed is True
    assert not [issue for issue in report.issues if issue.severity == "error"]


def test_legal_draft_validation_blocks_complaint_without_claims():
    report = validate_legal_draft(_analysis(claims=[]), "complaint", _authorities())

    assert report.passed is False
    assert "missing_claims" in {issue.code for issue in report.issues}


def test_legal_draft_validation_blocks_unknown_handle():
    analysis = _analysis(
        sections=[
            DraftSection(
                heading="法律分析",
                content="依据某条 [[L9]]，被告应承担责任。",
                legal_basis="",
            )
        ],
        authorities=[],
    )
    report = validate_legal_draft(analysis, "complaint", _authorities())

    assert report.passed is False
    assert "unknown_citation" in {issue.code for issue in report.issues}


def test_legal_draft_validation_warns_for_missing_evidence_and_no_authority():
    analysis = _analysis(evidence=[], authorities=[])
    report = validate_legal_draft(analysis, "complaint", [])

    codes = {issue.code for issue in report.issues}
    assert "missing_evidence" in codes
    assert "no_authority" in codes


def test_compose_legal_draft_keeps_structure_and_citations():
    body = compose_legal_draft(_analysis(), "complaint", _authorities())

    assert "民事起诉状" in body
    assert "当事人信息" in body
    assert "诉讼请求" in body
    assert "1. 判令被告支付合同款人民币100,000元" in body
    assert "事实与理由" in body
    assert "争议焦点分析" in body
    assert "证据清单" in body
    assert "服务合同" in body
    assert "法律依据" in body
    assert "[[L1]]" in body
    assert "此致" in body


def test_compose_legal_opinion_uses_law_firm_closing():
    body = compose_legal_draft(_analysis(claims=[]), "legal_opinion", _authorities())

    assert "律师事务所：" in body
    assert "此致" not in body
