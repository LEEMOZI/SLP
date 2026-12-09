"""R4 修订引擎适配层：结构化修改建议 → DOCX 原生修订 + 批注。

确定性规则（与 PoC-C 硬门槛一致）：
- 每条建议的 `find` 必须在文档中**唯一**出现，否则跳过并说明原因，绝不误改；
- 所有修改以 w:ins / w:del 生成（Track Changes），不直改原文；
- `reason` / `risk` / `source` 作为批注锚在修订上（docx-editor 的 note）；
- 原件永不改写；无任何可应用修订时不产出文件；
- 受保护文档（readOnly）整体拒绝。
"""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Literal

from docx_editor import Document, DocumentProtectedError, DocxEditError
from pydantic import BaseModel, Field

from .delivery import DeliveryVersion

AUTHOR = "SLP 修订引擎"


class RedlineSuggestion(BaseModel):
    find: str = Field(min_length=1, max_length=2000, description="待定位的原文（须唯一出现）")
    replace: str = Field(default="", max_length=4000, description="修改后文本；空字符串表示删除")
    reason: str = Field(default="", max_length=2000)
    risk: str = Field(default="", max_length=20)
    source: str = Field(default="", max_length=500)


class SuggestionOutcome(BaseModel):
    index: int
    status: Literal["applied", "skipped"]
    reason: str | None = None


class RedlineReport(BaseModel):
    input_sha256: str
    output_sha256: str | None = None
    applied: int
    skipped: int
    outcomes: list[SuggestionOutcome]


class RedlineRejected(Exception):
    def __init__(self, message: str, report: RedlineReport | None = None) -> None:
        super().__init__(message)
        self.report = report


class RedlineRequest(BaseModel):
    """可选自定义建议；缺省时由审查版本的风险清单映射。"""

    suggestions: list[RedlineSuggestion] | None = None


class RedlineExportResult(BaseModel):
    delivery: DeliveryVersion
    report: RedlineReport


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _note(suggestion: RedlineSuggestion) -> str | None:
    """批注必须是单行（docx-editor 限制），用“；”分隔要素。"""
    parts = []
    if suggestion.reason:
        parts.append(suggestion.reason)
    if suggestion.risk:
        parts.append(f"风险：{suggestion.risk}")
    if suggestion.source:
        parts.append(f"来源：{suggestion.source}")
    return "；".join(parts) if parts else None


def suggestions_from_risks(risks, decisions=None) -> list[RedlineSuggestion]:
    """把合同审查风险 + 逐条决策映射为修订建议。

    - 只有同时具备条款引用（excerpt）与修改后条款（revision）的风险才可生成修订；
    - 传入 decisions 时：reject 跳过；edit 用决策中的 revision 覆盖；accept 用风险自带 revision；
    - `suggestion` 只是修改方向说明，不能当作替换文本。
    """
    decision_map = {decision.risk_index: decision for decision in (decisions or [])}
    suggestions: list[RedlineSuggestion] = []
    for index, risk in enumerate(risks):
        excerpt = (getattr(risk, "excerpt", "") or "").strip()
        revision = (getattr(risk, "revision", "") or "").strip()
        decision = decision_map.get(index)
        if decision is not None:
            if decision.decision == "reject":
                continue
            if decision.decision == "edit":
                revision = (decision.revision or "").strip()
        if not excerpt or not revision:
            continue
        suggestions.append(
            RedlineSuggestion(
                find=excerpt,
                replace=revision,
                reason=getattr(risk, "risk_issue", "") or "",
                risk=getattr(risk, "level", "") or "",
                source=getattr(risk, "legal_basis", "") or "",
            )
        )
    return suggestions


def apply_suggestions(
    source: Path,
    output: Path,
    suggestions: list[RedlineSuggestion],
) -> RedlineReport:
    source = Path(source)
    output = Path(output)
    if source.resolve() == output.resolve():
        raise ValueError("输出路径不能与原件相同")
    input_sha = _sha256(source)
    outcomes: list[SuggestionOutcome] = []
    applied = 0
    skipped = 0
    try:
        with Document.open(source, author=AUTHOR) as doc:
            for index, suggestion in enumerate(suggestions):
                hits = doc.find_all(suggestion.find)
                if not hits:
                    outcomes.append(
                        SuggestionOutcome(
                            index=index,
                            status="skipped",
                            reason="未找到目标文本（unmatched），已跳过",
                        )
                    )
                    skipped += 1
                    continue
                if len(hits) > 1:
                    outcomes.append(
                        SuggestionOutcome(
                            index=index,
                            status="skipped",
                            reason="目标文本出现多处（ambiguous），已跳过",
                        )
                    )
                    skipped += 1
                    continue
                try:
                    note = _note(suggestion)
                    if suggestion.replace:
                        doc.replace(hits[0], suggestion.replace, note=note)
                    else:
                        doc.delete(hits[0], note=note)
                except (DocxEditError, ValueError) as error:
                    outcomes.append(
                        SuggestionOutcome(
                            index=index,
                            status="skipped",
                            reason=f"引擎拒绝：{type(error).__name__}: {error}",
                        )
                    )
                    skipped += 1
                    continue
                outcomes.append(SuggestionOutcome(index=index, status="applied"))
                applied += 1
            if applied:
                output.parent.mkdir(parents=True, exist_ok=True)
                doc.save(output)
    except DocumentProtectedError as error:
        raise RedlineRejected("文档受保护（readOnly enforcement），拒绝生成修订版") from error

    if _sha256(source) != input_sha:
        raise RedlineRejected("原件在生成过程中被修改，已中止（内部错误）")

    if applied == 0:
        if output.exists():
            output.unlink()
        return RedlineReport(
            input_sha256=input_sha,
            output_sha256=None,
            applied=0,
            skipped=skipped,
            outcomes=outcomes,
        )

    return RedlineReport(
        input_sha256=input_sha,
        output_sha256=_sha256(output),
        applied=applied,
        skipped=skipped,
        outcomes=outcomes,
    )
