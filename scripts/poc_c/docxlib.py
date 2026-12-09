"""PoC-C 共享工具：读取 DOCX 的修订痕迹、投影"接受修订"后的文本、输出结构签名。

只使用标准库 + lxml，不依赖候选修订引擎，避免"用被测引擎验证被测引擎"。
"""

from __future__ import annotations

import hashlib
import zipfile
from collections import Counter
from pathlib import Path

from lxml import etree

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
XML_SPACE = "{http://www.w3.org/XML/1998/namespace}space"


def qn(local: str) -> str:
    """w: 命名空间限定名，如 qn('ins')。"""
    return f"{{{W}}}{local}"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def read_parts(path: Path) -> dict[str, bytes]:
    with zipfile.ZipFile(path) as zf:
        return {name: zf.read(name) for name in zf.namelist()}


def parse_xml(data: bytes) -> etree._Element:
    return etree.fromstring(data)


def is_inside(el: etree._Element, local: str) -> bool:
    node = el.getparent()
    while node is not None:
        if node.tag == qn(local):
            return True
        node = node.getparent()
    return False


def para_text(p: etree._Element) -> str:
    """段落当前可见文本（排除被删除的 delText）。"""
    chunks: list[str] = []
    for t in p.iter(qn("t")):
        if is_inside(t, "del"):
            continue
        chunks.append(t.text or "")
    return "".join(chunks)


def accepted_text(root: etree._Element) -> str:
    """接受全部修订后的文本投影。"""
    return "\n".join(para_text(p) for p in root.iter(qn("p")))


def revision_records(root: etree._Element) -> list[dict[str, str]]:
    records: list[dict[str, str]] = []
    for kind in ("ins", "del"):
        for el in root.iter(qn(kind)):
            records.append(
                {
                    "kind": kind,
                    "id": el.get(qn("id")) or "",
                    "author": el.get(qn("author")) or "",
                    "date": el.get(qn("date")) or "",
                }
            )
    return records


def deleted_texts(root: etree._Element) -> list[str]:
    texts: list[str] = []
    for el in root.iter(qn("del")):
        text = "".join(t.text or "" for t in el.iter(qn("delText")))
        if text:
            texts.append(text)
    return texts


def inserted_texts(root: etree._Element) -> list[str]:
    texts: list[str] = []
    for el in root.iter(qn("ins")):
        text = "".join(t.text or "" for t in el.iter(qn("t")) if not is_inside(t, "del"))
        if text:
            texts.append(text)
    return texts


def style_counts(root: etree._Element) -> dict[str, int]:
    counts: Counter[str] = Counter()
    for p in root.iter(qn("p")):
        ppr = p.find(qn("pPr"))
        if ppr is None:
            continue
        style = ppr.find(qn("pStyle"))
        if style is not None:
            counts[style.get(qn("val"))] += 1
    return dict(counts)


def numpr_count(root: etree._Element) -> int:
    return sum(1 for _ in root.iter(qn("numPr")))


def table_infos(root: etree._Element) -> list[dict[str, int]]:
    infos: list[dict[str, int]] = []
    for tbl in root.iter(qn("tbl")):
        grid = tbl.find(qn("tblGrid"))
        cols = len(grid.findall(qn("gridCol"))) if grid is not None else 0
        rows = len(tbl.findall(qn("tr")))
        spans = 0
        for tc in tbl.iter(qn("tc")):
            tcpr = tc.find(qn("tcPr"))
            if tcpr is not None and tcpr.find(qn("gridSpan")) is not None:
                spans += 1
        infos.append({"cols": cols, "rows": rows, "grid_spans": spans})
    return infos


def bold_chars(root: etree._Element) -> int:
    total = 0
    for r in root.iter(qn("r")):
        rpr = r.find(qn("rPr"))
        if rpr is None:
            continue
        b = rpr.find(qn("b"))
        if b is None:
            continue
        val = (b.get(qn("val")) or "").lower()
        if val in {"0", "false", "off"}:
            continue
        for t in r.findall(qn("t")):
            total += len(t.text or "")
    return total


def part_texts(parts: dict[str, bytes], prefix: str) -> list[str]:
    texts: list[str] = []
    for name in sorted(parts):
        base = Path(name).name
        if base.startswith(prefix) and name.endswith(".xml"):
            texts.append(accepted_text(parse_xml(parts[name])).strip())
    return texts


def comment_summary(parts: dict[str, bytes], doc_root: etree._Element) -> dict[str, object]:
    count = 0
    if "word/comments.xml" in parts:
        count = len(list(parse_xml(parts["word/comments.xml"]).iter(qn("comment"))))
    refs = [el.get(qn("id")) or "" for el in doc_root.iter(qn("commentReference"))]
    return {"count": count, "refs": refs}


def signature(path: Path) -> dict[str, object]:
    """结构化签名，用于"格式未被破坏"的回归比较。"""
    parts = read_parts(path)
    doc = parse_xml(parts["word/document.xml"])
    comments = comment_summary(parts, doc)
    return {
        "paragraphs": sum(1 for _ in doc.iter(qn("p"))),
        "styles": style_counts(doc),
        "numpr": numpr_count(doc),
        "tables": table_infos(doc),
        "headers": part_texts(parts, "header"),
        "footers": part_texts(parts, "footer"),
        "comments": comments["count"],
        "comment_refs": comments["refs"],
        "bold_chars": bold_chars(doc),
    }
