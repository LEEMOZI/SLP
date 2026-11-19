#!/usr/bin/env python3
"""Baseline reference engine for PoC-C self-test.

NOT a product candidate. It exists only to prove the checker works:
it produces native w:ins/w:del revisions with author/date, refuses
protected documents, and reports unmatched/ambiguous targets as errors.
"""
from __future__ import annotations

import argparse
import copy
import json
import zipfile
from pathlib import Path

from lxml import etree

import docxlib as dl

ENGINE = "mock-engine"
AUTHOR = "SLP PoC Engine"
FIXED_DATE = "2026-11-19T10:00:00Z"


class Unsupported(Exception):
    pass


def xml_bytes(root) -> bytes:
    return etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)


def write_output(src: Path, out: Path, updates: dict[str, bytes]) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(src) as zin:
        items = [(info, zin.read(info.filename)) for info in zin.infolist()]
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for info, data in items:
            zout.writestr(info, updates.get(info.filename, data))


def is_protected(parts: dict[str, bytes]) -> bool:
    if "word/settings.xml" not in parts:
        return False
    root = dl.parse_xml(parts["word/settings.xml"])
    for el in root.iter(dl.qn("documentProtection")):
        if (el.get(dl.qn("enforcement")) or "") in {"1", "true", "on"}:
            return True
    return False


def next_rev_id(root) -> int:
    mx = 0
    for kind in ("ins", "del"):
        for el in root.iter(dl.qn(kind)):
            try:
                mx = max(mx, int(el.get(dl.qn("id")) or 0))
            except ValueError:
                continue
    return mx + 1


def make_run(rpr, text: str, tag: str):
    r = etree.Element(dl.qn("r"))
    if rpr is not None:
        r.append(copy.deepcopy(rpr))
    t = etree.SubElement(r, dl.qn(tag))
    t.text = text
    t.set(dl.XML_SPACE, "preserve")
    return r


def apply_edit(root, find: str, replace: str, author: str, date: str, rev_id: int):
    hits = []
    for p in root.iter(dl.qn("p")):
        text = dl.para_text(p)
        start = 0
        while True:
            i = text.find(find, start)
            if i < 0:
                break
            hits.append((p, i))
            start = i + 1
    if not hits:
        return rev_id, "unmatched"
    if len(hits) > 1:
        return rev_id, "ambiguous"

    p, start = hits[0]
    end = start + len(find)

    runs = []
    offset = 0
    for r in p.iter(dl.qn("r")):
        if dl.is_inside(r, "del"):
            continue
        if dl.is_inside(r, "ins"):
            raise Unsupported("target crosses an existing w:ins")
        ts = r.findall(dl.qn("t"))
        txt = "".join((t.text or "") for t in ts)
        runs.append((r, offset, offset + len(txt), txt))
        offset += len(txt)

    first_del = None
    for r, rs, re_, txt in runs:
        if rs >= end or re_ <= start:
            continue
        if r.find(dl.qn("tab")) is not None or r.find(dl.qn("br")) is not None:
            raise Unsupported("run contains tab/br")
        rpr = r.find(dl.qn("rPr"))
        parent = r.getparent()
        idx = parent.index(r)
        ls = max(start, rs) - rs
        le = min(end, re_) - rs
        pre = txt[:ls]
        mid = txt[ls:le]
        post = txt[le:]

        new_nodes = []
        del_el = etree.Element(dl.qn("del"))
        del_el.set(dl.qn("id"), str(rev_id))
        rev_id += 1
        del_el.set(dl.qn("author"), author)
        del_el.set(dl.qn("date"), date)
        del_el.append(make_run(rpr, mid, "delText"))
        if pre:
            new_nodes.append(make_run(rpr, pre, "t"))
        new_nodes.append(del_el)
        if post:
            new_nodes.append(make_run(rpr, post, "t"))
        for node in new_nodes:
            parent.insert(idx, node)
            idx += 1
        parent.remove(r)
        if first_del is None:
            first_del = del_el

    if replace and first_del is not None:
        ins_el = etree.Element(dl.qn("ins"))
        ins_el.set(dl.qn("id"), str(rev_id))
        rev_id += 1
        ins_el.set(dl.qn("author"), author)
        ins_el.set(dl.qn("date"), date)
        rpr0 = first_del.find(f"{dl.qn('r')}/{dl.qn('rPr')}")
        ins_el.append(make_run(rpr0, replace, "t"))
        first_del.addnext(ins_el)

    return rev_id, "ok"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--fixtures", default="docs/poc/poc-c/fixtures")
    ap.add_argument("--out", required=True)
    ap.add_argument("--report", default=None)
    args = ap.parse_args()

    fixtures = Path(args.fixtures)
    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((fixtures / "manifest.json").read_text(encoding="utf-8"))

    reasons = {
        "unmatched": "目标文本未找到（unmatched），拒绝修改",
        "ambiguous": "目标文本出现多处（ambiguous），拒绝静默修改",
    }
    report_cases = []
    for case in manifest["cases"]:
        src = fixtures / case["file"]
        out = outdir / case["file"]
        entry = {"id": case["id"], "status": "ok", "output": None, "reason": None}
        parts = dl.read_parts(src)
        if is_protected(parts):
            entry["status"] = "error"
            entry["reason"] = "文档受保护（readOnly enforcement），引擎拒绝自动修改"
        else:
            root = dl.parse_xml(parts["word/document.xml"])
            rev_id = next_rev_id(root)
            failed = None
            try:
                for edit in case["edits"]:
                    rev_id, status = apply_edit(
                        root, edit["find"], edit["replace"], AUTHOR, FIXED_DATE, rev_id
                    )
                    if status != "ok":
                        failed = reasons[status]
                        break
            except Unsupported as exc:
                failed = f"unsupported: {exc}"
            if failed:
                entry["status"] = "error"
                entry["reason"] = failed
                if out.exists():
                    out.unlink()
            else:
                updates = dict(parts)
                updates["word/document.xml"] = xml_bytes(root)
                write_output(src, out, updates)
                entry["output"] = str(out)
        report_cases.append(entry)
        tail = entry["reason"] or ""
        print(f"{entry['id']}: {entry['status']} {tail}")

    report = {"engine": ENGINE, "author": AUTHOR, "cases": report_cases}
    report_path = Path(args.report) if args.report else outdir / "engine-report.json"
    report_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print("report:", report_path)


if __name__ == "__main__":
    main()
