from apps.workbench.backend.agent_runtime.clauses import build_clause_index, find_clause_for_text
from apps.workbench.backend.agent_runtime.schemas import (
    AGENT_SCHEMA_VERSION,
    ContractReviewAnalysis,
    LegalAuthority,
    RiskFinding,
)
from apps.workbench.backend.agent_runtime.tools import parse_authorities
from apps.workbench.backend.agent_runtime.validation import (
    compose_report,
    to_law_sources,
    to_repository_risks,
    validate_analysis,
)
from apps.workbench.backend.contract_reviews import extract_cited_articles

CONTRACT = """第一条 合同标的
甲方委托乙方开发合同管理系统，乙方应按期交付。
第二条 付款
合同总价为人民币一百万元，签约后支付百分之三十。
第三条 违约责任
乙方逾期交付的，每日按合同总价的千分之五支付违约金。
第四条 争议解决
双方争议提交北京仲裁委员会仲裁。
"""


def _analysis(**overrides):
    risk = {
        "clause_id": "clause-3",
        "clause_number": "第三条",
        "risk_level": "高危",
        "risk_type": "违约金",
        "original_text": "每日按合同总价的千分之五支付违约金",
        "risk_description": "违约金比例可能过分高于实际损失。",
        "suggestion": "调整为与实际损失相称的比例。",
        "suggested_text": "乙方逾期交付的，每日按合同总价的万分之五支付违约金。",
        "legal_basis": "《民法典》第五百八十五条 [[L1]]",
        "confidence": "high",
        "requires_human_review": True,
    }
    risk.update(overrides)
    return ContractReviewAnalysis(
        schema_version=AGENT_SCHEMA_VERSION,
        summary="合同整体可签，但违约金条款需调整。",
        risks=[RiskFinding(**risk)],
        missing_clauses=["通知送达"],
        unresolved_questions=[],
    )


def _authorities():
    return [
        LegalAuthority(
            handle="L1",
            law_name="民法典",
            article="第五百八十五条",
            title="《民法典》第五百八十五条",
            snippet="当事人可以约定一方违约时应当根据违约情况向对方支付一定数额的违约金。",
            verified=True,
        )
    ]


def test_clause_index_builds_stable_ids_and_finds_quotes():
    clauses = build_clause_index(CONTRACT)

    assert [clause.clause_id for clause in clauses] == ["clause-1", "clause-2", "clause-3", "clause-4"]
    assert clauses[2].number == "第三条"
    assert clauses[2].title == "违约责任"
    found = find_clause_for_text(clauses, "每日按合同总价的千分之五支付违约金")
    assert found is not None
    assert found.clause_id == "clause-3"


def test_validation_passes_for_supported_high_risk_finding():
    clauses = build_clause_index(CONTRACT)
    report = validate_analysis(_analysis(), clauses, _authorities())

    assert report.passed is True
    assert not [issue for issue in report.issues if issue.severity == "error"]


def test_validation_blocks_unknown_clause_and_unsupported_quote():
    clauses = build_clause_index(CONTRACT)
    report = validate_analysis(
        _analysis(clause_id="clause-99", original_text="合同里不存在这句话"),
        clauses,
        _authorities(),
    )

    codes = {issue.code for issue in report.issues}
    assert report.passed is False
    assert "unknown_clause" in codes


def test_validation_blocks_high_risk_without_suggestion_and_review_flag():
    clauses = build_clause_index(CONTRACT)
    report = validate_analysis(
        _analysis(suggested_text="", requires_human_review=False),
        clauses,
        _authorities(),
    )

    codes = {issue.code for issue in report.issues}
    assert report.passed is False
    assert "high_risk_without_suggestion" in codes
    assert "high_risk_requires_review" in codes


def test_validation_warns_for_unverified_authority_handle():
    clauses = build_clause_index(CONTRACT)
    report = validate_analysis(_analysis(legal_basis="《民法典》第五百八十五条 [[L9]]"), clauses, _authorities())

    assert report.passed is True
    assert "unknown_authority_handle" in {issue.code for issue in report.issues}


def test_parse_authorities_extracts_law_and_article_from_title_and_content():
    result = {
        "items": [
            {
                "title": "《民法典》第五百八十五条",
                "content": "第五百八十五条 当事人可以约定违约金。",
                "metadata": {},
                "locator": {},
            }
        ]
    }

    authorities = parse_authorities(result)

    assert len(authorities) == 1
    assert authorities[0].handle == "L1"
    assert authorities[0].law_name == "民法典"
    assert authorities[0].article == "第五百八十五条"
    assert authorities[0].verified is True


def test_extract_cited_articles_handles_chinese_zero():
    assert ("民法典", 101) in extract_cited_articles("《民法典》第一百零一条")


def test_parse_authorities_accepts_adapter_results_field():
    result = {
        "results": [
            {
                "title": "《民法典》第五百八十五条",
                "content": "第五百八十五条 当事人可以约定违约金。",
                "metadata": {"law_name": "民法典", "article": "第五百八十五条"},
                "locator": {"article": "第五百八十五条"},
            }
        ]
    }

    authorities = parse_authorities(result)

    assert len(authorities) == 1
    assert authorities[0].law_name == "民法典"
    assert authorities[0].article == "第五百八十五条"


def test_chinese_article_with_zero_is_converted_for_law_source():
    authority = LegalAuthority(
        handle="L2",
        law_name="民法典",
        article="第一百零一条",
        title="《民法典》第一百零一条",
        snippet="示例条文",
        verified=True,
    )

    sources = to_law_sources([authority], "case-1")

    assert sources["L2"].article == 101


def test_report_and_repository_risks_keep_traceability():
    clauses = build_clause_index(CONTRACT)
    authorities = _authorities()
    analysis = _analysis()
    report = validate_analysis(analysis, clauses, authorities)

    body = compose_report(analysis, clauses, authorities, report)
    risks = to_repository_risks(analysis, clauses)

    assert "[[L1]]" in body
    assert "第三条" in body
    assert "## 三、审查依据" in body
    assert risks[0]["clause_id"] == "clause-3"
    assert risks[0]["risk_level"] == "HIGH"
    assert risks[0]["level"] == "高危"
