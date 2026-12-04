"""R3 模板生成链路（确定性导出，不依赖模型）。

四类模板按数据结构直接生成 DOCX：
- material-inventory：材料清单（materials 表）
- evidence-catalog：证据目录（evidence_items，证明目的留空由律师填写）
- fact-timeline：事实时间线（需先确认结构化事实表）
- consultation-summary：咨询摘要（案件关联的咨询记录）
"""

import io
import json
from typing import List, Tuple

from docx import Document

from .case_facts import FactSheetRepository
from .consultations import ConsultationRepository
from .materials import MaterialRepository


def _docx_bytes(build) -> bytes:
    document = Document()
    build(document)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def _autosize(table) -> None:
    table.autofit = True


def build_material_inventory(
    case_name: str, materials: List
) -> Tuple[str, bytes]:
    title = f"材料清单 — {case_name}"

    def build(document):
        document.add_heading(title, 0)
        document.add_paragraph(f"共 {len(materials)} 份材料。生成后请人工核对。")
        table = document.add_table(rows=1, cols=6)
        headers = ["序号", "材料名称", "格式", "大小", "解析状态", "上传时间"]
        for index, cell in enumerate(table.rows[0].cells):
            cell.text = headers[index]
        for number, material in enumerate(materials, start=1):
            row = table.add_row().cells
            row[0].text = str(number)
            row[1].text = material.original_name
            row[2].text = material.format
            row[3].text = f"{material.size_bytes / 1024:.1f} KB"
            row[4].text = material.status
            row[5].text = material.created_at
        _autosize(table)

    return title, _docx_bytes(build)


def build_evidence_catalog(case_name: str, rows: List[dict]) -> Tuple[str, bytes]:
    title = f"证据目录 — {case_name}"

    def build(document):
        document.add_heading(title, 0)
        document.add_paragraph(
            "按证据分组生成；“证明目的”列留空，由律师填写确认后使用。"
        )
        table = document.add_table(rows=1, cols=6)
        headers = ["序号", "分组", "证据名称", "来源", "摘要", "证明目的（待填）"]
        for index, cell in enumerate(table.rows[0].cells):
            cell.text = headers[index]
        for number, item in enumerate(rows, start=1):
            row = table.add_row().cells
            row[0].text = str(number)
            row[1].text = str(item.get("group_name") or "")
            row[2].text = str(item.get("title") or "")
            row[3].text = str(item.get("source_label") or "")
            row[4].text = str(item.get("excerpt") or "")[:300]
            row[5].text = ""
        _autosize(table)

    return title, _docx_bytes(build)


def build_fact_timeline(case_name: str, facts) -> Tuple[str, bytes]:
    title = f"事实时间线 — {case_name}"

    def build(document):
        document.add_heading(title, 0)
        document.add_paragraph("依据已确认的结构化事实表生成；日期不明项照录。")
        table = document.add_table(rows=1, cols=3)
        headers = ["日期", "事件", "备注"]
        for index, cell in enumerate(table.rows[0].cells):
            cell.text = headers[index]
        for event in facts.timeline:
            row = table.add_row().cells
            row[0].text = event.date or "日期不明"
            row[1].text = event.event
            row[2].text = ""
        _autosize(table)

        if facts.issues:
            document.add_heading("争议焦点", level=2)
            for issue in facts.issues:
                document.add_paragraph(issue, style="List Bullet")
        if facts.notes:
            document.add_heading("备注", level=2)
            document.add_paragraph(facts.notes)

    return title, _docx_bytes(build)


def build_consultation_summary(case_name: str, rows: List[dict]) -> Tuple[str, bytes]:
    title = f"咨询摘要 — {case_name}"

    def build(document):
        document.add_heading(title, 0)
        if not rows:
            document.add_paragraph("（无关联咨询记录）")
        for row in rows:
            document.add_heading(str(row.get("title") or "咨询"), level=2)
            document.add_paragraph(f"状态：{row.get('status') or '未知'}")
            document.add_paragraph(f"登记时间：{row.get('created_at') or ''}")
            summary = (row.get("summary") or "").strip()
            document.add_paragraph(summary or "（未填写咨询摘要）")

    return title, _docx_bytes(build)


def build_export(
    template_id: str,
    case_name: str,
    *,
    case_id: str,
    material_repository: MaterialRepository,
    fact_sheet_repository: FactSheetRepository,
    consultation_repository: ConsultationRepository,
) -> Tuple[str, bytes]:
    """按模板 id 生成 (标题, docx bytes)；不适用时抛 ValueError（由 API 转 422）。"""
    if template_id == "material-inventory":
        materials = material_repository.list(case_id)
        return build_material_inventory(case_name, materials)

    if template_id == "evidence-catalog":
        with material_repository.connect() as connection:
            rows = connection.execute(
                """
                SELECT DISTINCT group_name, title, source_label, excerpt
                FROM evidence_items
                WHERE case_id = ?
                ORDER BY group_name, source_label, title
                """,
                (case_id,),
            ).fetchall()
        if not rows:
            raise ValueError("该案件尚无证据项，无法生成证据目录")
        return build_evidence_catalog(case_name, [dict(row) for row in rows])

    if template_id == "fact-timeline":
        sheet = fact_sheet_repository.latest(case_id)
        if sheet is None or sheet.status != "confirmed":
            raise ValueError("请先建立并确认结构化事实表，再生成事实时间线")
        if not sheet.facts.timeline:
            raise ValueError("事实表未填写时间线事件")
        return build_fact_timeline(case_name, sheet.facts)

    if template_id == "consultation-summary":
        with consultation_repository.connect() as connection:
            rows = connection.execute(
                """
                SELECT title, summary, status, created_at
                FROM consultations WHERE case_id = ?
                ORDER BY created_at
                """,
                (case_id,),
            ).fetchall()
        if not rows:
            raise ValueError("该案件没有关联的咨询记录")
        return build_consultation_summary(case_name, [dict(row) for row in rows])

    raise ValueError("未知的导出模板")
