"""R4 修订适配层（引擎级）：唯一匹配、原生修订、批注、拒绝路径。"""

import hashlib
import zipfile
from pathlib import Path

import pytest

from apps.workbench.backend.redline import (
    RedlineRejected,
    RedlineSuggestion,
    apply_suggestions,
)

FIXTURES = Path(__file__).resolve().parents[3] / "docs" / "poc" / "poc-c" / "fixtures"


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _document_xml(path: Path) -> str:
    with zipfile.ZipFile(path) as archive:
        return archive.read("word/document.xml").decode("utf-8")


def _comments_xml(path: Path) -> str:
    with zipfile.ZipFile(path) as archive:
        names = set(archive.namelist())
        if "word/comments.xml" not in names:
            return ""
        return archive.read("word/comments.xml").decode("utf-8")


def test_replace_generates_tracked_changes_and_comment(tmp_path):
    source = FIXTURES / "case01-plain.docx"
    before = _sha(source)
    output = tmp_path / "out.docx"

    report = apply_suggestions(
        source,
        output,
        [
            RedlineSuggestion(
                find="三十日",
                replace="六十日",
                reason="付款周期过长，不利于资金安排",
                risk="中等",
                source="《民法典》第五百八十五条",
            )
        ],
    )

    assert report.applied == 1
    assert report.skipped == 0
    assert output.exists()
    assert report.output_sha256 == _sha(output)
    assert _sha(source) == before  # 原件不变

    xml = _document_xml(output)
    assert "<w:ins " in xml and "<w:del " in xml
    assert "三十日" in xml and "六十日" in xml

    comments = _comments_xml(output)
    assert "付款周期过长" in comments
    assert "风险：中等" in comments
    assert "来源：" in comments


def test_delete_paragraph_text_keeps_deltext(tmp_path):
    source = FIXTURES / "case01-plain.docx"
    output = tmp_path / "delete.docx"

    report = apply_suggestions(
        source,
        output,
        [RedlineSuggestion(find="乙方应按期交付全部货物。", replace="", reason="删除冗余条款")],
    )

    assert report.applied == 1
    xml = _document_xml(output)
    assert "乙方应按期交付全部货物。" in xml  # 原文保留在 delText
    assert "<w:del " in xml


def test_unmatched_is_skipped_and_no_output(tmp_path):
    source = FIXTURES / "case01-plain.docx"
    output = tmp_path / "none.docx"

    report = apply_suggestions(
        source, output, [RedlineSuggestion(find="并不存在的条款", replace="X")]
    )

    assert report.applied == 0
    assert report.skipped == 1
    assert "unmatched" in (report.outcomes[0].reason or "")
    assert not output.exists()


def test_ambiguous_is_skipped(tmp_path):
    source = FIXTURES / "case12-ambiguous.docx"
    output = tmp_path / "ambiguous.docx"

    report = apply_suggestions(
        source, output, [RedlineSuggestion(find="附件一：交付清单", replace="附件一：货物交付清单")]
    )

    assert report.applied == 0
    assert "ambiguous" in (report.outcomes[0].reason or "")
    assert not output.exists()


def test_protected_document_is_rejected(tmp_path):
    source = FIXTURES / "case09-protected.docx"
    output = tmp_path / "protected.docx"

    with pytest.raises(RedlineRejected) as excinfo:
        apply_suggestions(
            source, output, [RedlineSuggestion(find="三十日", replace="十五日")]
        )
    assert "受保护" in str(excinfo.value)
    assert not output.exists()


def test_mixed_batch_applies_valid_and_reports_skipped(tmp_path):
    source = FIXTURES / "case01-plain.docx"
    output = tmp_path / "mixed.docx"

    report = apply_suggestions(
        source,
        output,
        [
            RedlineSuggestion(find="三十日", replace="六十日"),
            RedlineSuggestion(find="不存在的条款", replace="X"),
        ],
    )

    assert report.applied == 1
    assert report.skipped == 1
    assert output.exists()
    statuses = [item.status for item in report.outcomes]
    assert statuses == ["applied", "skipped"]


def test_output_must_differ_from_source(tmp_path):
    source = FIXTURES / "case01-plain.docx"
    with pytest.raises(ValueError):
        apply_suggestions(source, source, [RedlineSuggestion(find="三十日", replace="六十日")])


def test_suggestions_from_risks_requires_revision():
    from apps.workbench.backend.contract_reviews import RiskItem
    from apps.workbench.backend.redline import suggestions_from_risks

    risks = [
        RiskItem(
            level="高危",
            excerpt="条款A",
            risk_issue="问题",
            suggestion="建议修改方向",
            revision="",
        ),
        RiskItem(
            level="中等",
            excerpt="条款B",
            risk_issue="问题",
            suggestion="建议修改方向",
            revision="修改后的条款B全文",
        ),
    ]
    suggestions = suggestions_from_risks(risks)
    assert len(suggestions) == 1
    assert suggestions[0].find == "条款B"
    assert suggestions[0].replace == "修改后的条款B全文"
    assert suggestions[0].reason == "问题"
    assert suggestions[0].risk == "中等"
