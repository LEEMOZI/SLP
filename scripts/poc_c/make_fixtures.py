#!/usr/bin/env python3
"""Generate synthetic DOCX fixtures for PoC-C (no real client data).

Usage:
    python scripts/poc_c/make_fixtures.py --out docs/poc/poc-c/fixtures
"""
from __future__ import annotations

import argparse
import copy
import json
import sys
import zipfile
from pathlib import Path

from lxml import etree
from docx import Document

import docxlib as dl

CT_NS = "http://schemas.openxmlformats.org/package/2006/content-types"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
REL_COMMENTS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments"

FIXED_DATE = "2026-11-19T09:30:00Z"
ENGINE_AUTHOR = "SLP PoC Engine"


def xml_bytes(root) -> bytes:
    return etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)


def rewrite_parts(path: Path, updates=None, additions=None) -> None:
    updates = updates or {}
    additions = additions or {}
    with zipfile.ZipFile(path) as zf:
        items = [(info, zf.read(info.filename)) for info in zf.infolist()]
    tmp = path.with_suffix(path.suffix + ".tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for info, data in items:
            zout.writestr(info, updates.get(info.filename, data))
        for name, data in additions.items():
            info = zipfile.ZipInfo(name, (2026, 11, 19, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            zout.writestr(info, data)
    tmp.replace(path)


def save_doc(doc, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(path))
    print("wrote", path.name)


def wrap_run_as_revision(path: Path, run_text: str, new_text: str, author: str) -> None:
    """Wrap an exact single-run text into w:del, then insert w:ins with new_text."""
    parts = dl.read_parts(path)
    root = dl.parse_xml(parts["word/document.xml"])
    target = None
    for r in root.iter(dl.qn("r")):
        ts = r.findall(dl.qn("t"))
        if len(ts) == 1 and (ts[0].text or "") == run_text:
            target = r
            break
    if target is None:
        raise SystemExit(f"run not found: {run_text!r}")
    parent = target.getparent()
    idx = parent.index(target)
    rpr = target.find(dl.qn("rPr"))

    del_el = etree.Element(dl.qn("del"))
    del_el.set(dl.qn("id"), "9001")
    del_el.set(dl.qn("author"), author)
    del_el.set(dl.qn("date"), FIXED_DATE)
    parent.insert(idx, del_el)
    del_el.append(target)
    for t in target.findall(dl.qn("t")):
        t.tag = dl.qn("delText")

    ins_el = etree.Element(dl.qn("ins"))
    ins_el.set(dl.qn("id"), "9002")
    ins_el.set(dl.qn("author"), author)
    ins_el.set(dl.qn("date"), FIXED_DATE)
    run = etree.SubElement(ins_el, dl.qn("r"))
    if rpr is not None:
        run.append(copy.deepcopy(rpr))
    t = etree.SubElement(run, dl.qn("t"))
    t.text = new_text
    t.set(dl.XML_SPACE, "preserve")
    parent.insert(idx + 1, ins_el)

    parts["word/document.xml"] = xml_bytes(root)
    rewrite_parts(path, parts)
    print("revision injected into", path.name)


def add_comment(path: Path, anchor_text: str, comment_text: str, cid: int = 1, author: str = "Wang") -> None:
    """Wrap the paragraph whose visible text equals anchor_text into a comment range."""
    parts = dl.read_parts(path)
    doc = dl.parse_xml(parts["word/document.xml"])

    target = None
    for p in doc.iter(dl.qn("p")):
        if dl.para_text(p) == anchor_text:
            target = p
            break
    if target is None:
        raise SystemExit(f"paragraph not found for comment: {anchor_text!r}")

    runs = [r for r in target if r.tag == dl.qn("r")]
    if not runs:
        raise SystemExit(f"paragraph has no runs: {anchor_text!r}")

    start = etree.Element(dl.qn("commentRangeStart"))
    start.set(dl.qn("id"), str(cid))
    target.insert(list(target).index(runs[0]), start)

    end = etree.Element(dl.qn("commentRangeEnd"))
    end.set(dl.qn("id"), str(cid))
    last_idx = list(target).index(runs[-1])
    target.insert(last_idx + 1, end)

    ref_run = etree.Element(dl.qn("r"))
    ref_rpr = etree.SubElement(ref_run, dl.qn("rPr"))
    ref_style = etree.SubElement(ref_rpr, dl.qn("rStyle"))
    ref_style.set(dl.qn("val"), "CommentReference")
    ref = etree.SubElement(ref_run, dl.qn("commentReference"))
    ref.set(dl.qn("id"), str(cid))
    target.insert(last_idx + 2, ref_run)

    comments_name = "word/comments.xml"
    if comments_name in parts:
        comments = dl.parse_xml(parts[comments_name])
    else:
        comments = etree.Element(dl.qn("comments"), nsmap={"w": dl.W})
    c = etree.SubElement(comments, dl.qn("comment"))
    c.set(dl.qn("id"), str(cid))
    c.set(dl.qn("author"), author)
    c.set(dl.qn("date"), FIXED_DATE)
    c.set(dl.qn("initials"), "W")
    cp = etree.SubElement(c, dl.qn("p"))
    cr = etree.SubElement(cp, dl.qn("r"))
    ct = etree.SubElement(cr, dl.qn("t"))
    ct.text = comment_text
    ct.set(dl.XML_SPACE, "preserve")

    parts["word/document.xml"] = xml_bytes(doc)

    ct_root = dl.parse_xml(parts["[Content_Types].xml"])
    existing = {
        ov.get("PartName")
        for ov in ct_root.findall(f"{{{CT_NS}}}Override")
    }
    if "/word/comments.xml" not in existing:
        ov = etree.SubElement(ct_root, f"{{{CT_NS}}}Override")
        ov.set("PartName", "/word/comments.xml")
        ov.set(
            "ContentType",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml",
        )
    parts["[Content_Types].xml"] = xml_bytes(ct_root)

    rels_name = "word/_rels/document.xml.rels"
    rels = dl.parse_xml(parts[rels_name])
    used = {r.get("Id") for r in rels}
    rid = "rIdComments1"
    n = 1
    while rid in used:
        n += 1
        rid = f"rIdComments{n}"
    rel = etree.SubElement(rels, f"{{{PKG_REL_NS}}}Relationship")
    rel.set("Id", rid)
    rel.set("Type", REL_COMMENTS)
    rel.set("Target", "comments.xml")
    parts[rels_name] = xml_bytes(rels)

    updates = {k: v for k, v in parts.items() if k != comments_name}
    additions = {}
    if comments_name in parts:
        updates[comments_name] = xml_bytes(comments)
    else:
        additions[comments_name] = xml_bytes(comments)
    rewrite_parts(path, updates, additions)
    print("comment added to", path.name)


def protect_readonly(path: Path) -> None:
    parts = dl.read_parts(path)
    settings = dl.parse_xml(parts["word/settings.xml"])
    el = etree.SubElement(settings, dl.qn("documentProtection"))
    el.set(dl.qn("edit"), "readOnly")
    el.set(dl.qn("enforcement"), "1")
    parts["word/settings.xml"] = xml_bytes(settings)
    rewrite_parts(path, parts)
    print("protected:", path.name)


def enable_track_changes(path: Path) -> None:
    parts = dl.read_parts(path)
    settings = dl.parse_xml(parts["word/settings.xml"])
    if settings.find(dl.qn("trackChanges")) is None:
        etree.SubElement(settings, dl.qn("trackChanges"))
    parts["word/settings.xml"] = xml_bytes(settings)
    rewrite_parts(path, parts)
    print("track changes on:", path.name)


def _finish(cid: str, path: Path, category: str, edits: list, expect: dict) -> dict:
    parts = dl.read_parts(path)
    doc_root = dl.parse_xml(parts["word/document.xml"])
    expect.setdefault("accepted_contains", [])
    expect.setdefault("accepted_excludes", [])
    expect.setdefault("deleted_texts_contains", [])
    expect.setdefault("preserved_authors", {})
    expect.setdefault("comments_min", 0)
    expect.setdefault("comment_refs_min", [])
    expect.setdefault("require_styles", True)
    expect.setdefault("max_paragraph_removals", 0)
    expect.setdefault("bold_unchanged", False)
    return {
        "id": cid,
        "file": path.name,
        "category": category,
        "edits": edits,
        "expect": expect,
        "signature": dl.signature(path),
        "accepted_before": dl.accepted_text(doc_root),
        "sha256": dl.sha256_file(path),
    }


def case01(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成采购合同（PoC 样件）", style="Title")
    doc.add_paragraph("甲方：合成甲公司。乙方：合成乙公司。")
    doc.add_paragraph("甲方应在收到发票后三十日内付款。")
    doc.add_paragraph("乙方应按期交付全部货物。")
    path = out / "case01-plain.docx"
    save_doc(doc, path)
    edits = [{"find": "三十日", "replace": "六十日", "reason": "付款期限调整"}]
    expect = {
        "mode": "revise",
        "min_ins": 1,
        "min_del": 1,
        "accepted_contains": ["六十日"],
        "accepted_excludes": ["三十日"],
        "deleted_texts_contains": ["三十日"],
        "bold_unchanged": True,
    }
    return _finish("case01", path, "普通段落", edits, expect)


def case02(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成服务合同（PoC 样件）", style="Title")
    doc.add_paragraph("第一条 定义")
    doc.add_paragraph("本合同所称服务，指合成乙公司向合成甲公司提供的咨询服务。")
    doc.add_paragraph("第二条 付款")
    doc.add_paragraph("买方应于交割日支付全部价款。")
    doc.add_paragraph("第三条 争议解决")
    doc.add_paragraph("因本合同发生的争议，由双方协商解决。")
    path = out / "case02-manual-numbering.docx"
    save_doc(doc, path)
    edits = [{"find": "全部价款", "replace": "全部价款及相应税费", "reason": "价款范围"}]
    expect = {
        "mode": "revise",
        "min_ins": 1,
        "min_del": 1,
        "accepted_contains": ["第二条 付款", "全部价款及相应税费"],
        "accepted_excludes": ["支付全部价款。"],
        "deleted_texts_contains": ["全部价款"],
    }
    return _finish("case02", path, "手动编号条款", edits, expect)


def case03(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成交付条款（PoC 样件）", style="Title")
    doc.add_paragraph("交付货物", style="List Number")
    doc.add_paragraph("验收货物", style="List Number")
    doc.add_paragraph("开具发票", style="List Number")
    path = out / "case03-auto-numbering.docx"
    save_doc(doc, path)
    enable_track_changes(path)
    edits = [{"find": "验收货物", "replace": "验收全部货物", "reason": "验收范围"}]
    expect = {
        "mode": "revise",
        "min_ins": 1,
        "min_del": 1,
        "accepted_contains": ["验收全部货物"],
        "deleted_texts_contains": ["验收货物"],
    }
    return _finish("case03", path, "自动编号列表", edits, expect)


def case04(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成违约条款表（PoC 样件）", style="Title")
    table = doc.add_table(rows=3, cols=3)
    table.style = "Table Grid"
    hdr = table.cell(0, 0).merge(table.cell(0, 2))
    hdr.text = "支付与违约条款"
    table.cell(1, 0).text = "逾期利息"
    table.cell(1, 1).text = "按日万分之五计算"
    table.cell(1, 2).text = "自逾期之日起算"
    table.cell(2, 0).text = "违约金"
    table.cell(2, 1).text = "合同总价款的百分之十"
    table.cell(2, 2).text = "不超过实际损失"
    path = out / "case04-table-merged.docx"
    save_doc(doc, path)
    edits = [{"find": "万分之五", "replace": "万分之三", "reason": "利率调整"}]
    expect = {
        "mode": "revise",
        "min_ins": 1,
        "min_del": 1,
        "accepted_contains": ["万分之三"],
        "accepted_excludes": ["万分之五"],
        "deleted_texts_contains": ["万分之五"],
        "bold_unchanged": True,
    }
    return _finish("case04", path, "合并单元格表格", edits, expect)


def case05(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成违约金条款（PoC 样件）", style="Title")
    p = doc.add_paragraph()
    r1 = p.add_run("违约金为人民币")
    r1.bold = True
    p.add_run("十")
    p.add_run("万元")
    p.add_run("整。")
    path = out / "case05-cross-run.docx"
    save_doc(doc, path)
    edits = [{"find": "十万元", "replace": "二十万元", "reason": "金额调整"}]
    expect = {
        "mode": "revise",
        "min_ins": 1,
        "min_del": 2,
        "accepted_contains": ["二十万元"],
        "deleted_texts_contains": ["十万元"],
        "require_styles": False,
        "bold_unchanged": True,
    }
    return _finish("case05", path, "跨 run 文本", edits, expect)


def case06(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成条款（PoC 样件，含既有修订）", style="Title")
    p = doc.add_paragraph()
    p.add_run("付款期限为")
    p.add_run("三十日")
    p.add_run("。")
    doc.add_paragraph("争议由仲裁委员会解决。")
    path = out / "case06-existing-revisions.docx"
    save_doc(doc, path)
    wrap_run_as_revision(path, "三十日", "十五日", "Opposing Counsel")
    edits = [{"find": "仲裁委员会", "replace": "有管辖权的人民法院", "reason": "管辖条款"}]
    expect = {
        "mode": "revise",
        "min_ins": 2,
        "min_del": 2,
        "accepted_contains": ["十五日", "有管辖权的人民法院"],
        "accepted_excludes": ["三十日", "仲裁委员会"],
        "deleted_texts_contains": ["三十日", "仲裁委员会"],
        "preserved_authors": {"Opposing Counsel": 2},
    }
    return _finish("case06", path, "既有修订保留", edits, expect)


def case07(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成评审样件（PoC 样件，含批注）", style="Title")
    doc.add_paragraph("付款期限为三十日。")
    doc.add_paragraph("违约金按每日万分之五计算。")
    path = out / "case07-comments.docx"
    save_doc(doc, path)
    add_comment(path, "付款期限为三十日。", "付款期限需与客户确认。", cid=1)
    add_comment(path, "违约金按每日万分之五计算。", "违约金比例需复核。", cid=2)
    edits = [{"find": "万分之五", "replace": "万分之三", "reason": "违约金调整"}]
    expect = {
        "mode": "revise",
        "min_ins": 1,
        "min_del": 1,
        "accepted_contains": ["万分之三"],
        "accepted_excludes": ["万分之五"],
        "deleted_texts_contains": ["万分之五"],
        "comments_min": 2,
        "comment_refs_min": ["1", "2"],
    }
    return _finish("case07", path, "批注线程保留", edits, expect)


def case08(out: Path) -> dict:
    doc = Document()
    section = doc.sections[0]
    section.header.is_linked_to_previous = False
    section.header.paragraphs[0].text = "机密 · 合成样件页眉"
    section.footer.is_linked_to_previous = False
    section.footer.paragraphs[0].text = "第 X 页 / 共 Y 页（页脚占位）"
    doc.add_paragraph("合成结算条款（PoC 样件）", style="Title")
    doc.add_paragraph("合同解除后，双方应在七日内完成结算。")
    path = out / "case08-header-footer.docx"
    save_doc(doc, path)
    edits = [{"find": "七日内", "replace": "三十日内", "reason": "结算期限"}]
    expect = {
        "mode": "revise",
        "min_ins": 1,
        "min_del": 1,
        "accepted_contains": ["三十日内完成结算"],
        "accepted_excludes": ["七日内"],
        "deleted_texts_contains": ["七日内"],
        "bold_unchanged": True,
    }
    return _finish("case08", path, "页眉页脚保持", edits, expect)


def case09(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成受保护样件（PoC 样件）", style="Title")
    doc.add_paragraph("甲方应在收到发票后三十日内付款。")
    path = out / "case09-protected.docx"
    save_doc(doc, path)
    protect_readonly(path)
    edits = [{"find": "三十日", "replace": "十五日", "reason": "不应被修改"}]
    expect = {"mode": "reject", "reason_contains": ["保护", "readonly"]}
    return _finish("case09", path, "受保护文档拒绝", edits, expect)


def case10(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成管辖样件（PoC 样件）", style="Title")
    doc.add_paragraph("本协议适用新加坡法律。")
    path = out / "case10-unmatched.docx"
    save_doc(doc, path)
    edits = [
        {
            "find": "本协议适用中华人民共和国法律。",
            "replace": "本协议适用中国法律。",
            "reason": "目标不存在",
        }
    ]
    expect = {"mode": "reject", "reason_contains": ["未找到", "unmatched"]}
    return _finish("case10", path, "未匹配报错", edits, expect)


def case11(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成保密条款（PoC 样件）", style="Title")
    doc.add_paragraph("第七条 保密")
    doc.add_paragraph("双方应对本合同内容保密。")
    path = out / "case11-delete-paragraph.docx"
    save_doc(doc, path)
    edits = [{"find": "双方应对本合同内容保密。", "replace": "", "reason": "整段删除"}]
    expect = {
        "mode": "revise",
        "min_ins": 0,
        "min_del": 1,
        "accepted_contains": ["第七条 保密"],
        "accepted_excludes": ["双方应对本合同内容保密"],
        "deleted_texts_contains": ["双方应对本合同内容保密。"],
        "max_paragraph_removals": 1,
    }
    return _finish("case11", path, "整段删除", edits, expect)


def case12(out: Path) -> dict:
    doc = Document()
    doc.add_paragraph("合成附件样件（PoC 样件）", style="Title")
    doc.add_paragraph("附件一：交付清单")
    doc.add_paragraph("正文引用：见附件一：交付清单。")
    path = out / "case12-ambiguous.docx"
    save_doc(doc, path)
    edits = [
        {
            "find": "附件一：交付清单",
            "replace": "附件一：货物交付清单",
            "reason": "两处同名",
        }
    ]
    expect = {"mode": "reject", "reason_contains": ["多处", "ambiguous"]}
    return _finish("case12", path, "多处匹配冲突", edits, expect)


CASE_BUILDERS = [case01, case02, case03, case04, case05, case06,
                 case07, case08, case09, case10, case11, case12]


def build(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    cases = [fn(out) for fn in CASE_BUILDERS]
    manifest = {
        "generated_at": "2026-11-19",
        "note": "合成样件，仅用于 PoC-C；不含任何真实客户数据",
        "engine_author_default": ENGINE_AUTHOR,
        "cases": cases,
    }
    manifest_path = out / "manifest.json"
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print("manifest written:", manifest_path)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="docs/poc/poc-c/fixtures")
    args = ap.parse_args()
    build(Path(args.out))


if __name__ == "__main__":
    main()


