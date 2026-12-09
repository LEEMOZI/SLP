"""Deterministic OOXML tracked-changes engine.

Model writes an edit plan; this module computes the minimal character-level
diff and writes w:ins / w:del, so a one-word change never marks a whole
sentence as revised. Revision timestamps are distributed across a realistic
editing window.
"""

from __future__ import annotations

import copy
import datetime as dt
import difflib
import os
import random
import re
from typing import Any
from xml.sax.saxutils import escape as _xml_escape

from docx import Document
from docx.opc.constants import CONTENT_TYPE as CT
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.opc.packuri import PackURI
from docx.opc.part import Part
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
from docx.text.run import Run

try:
    import jieba

    jieba.setLogLevel(60)
    _JIEBA_OK = True
except Exception:  # pragma: no cover - 分词库缺失时自动退回字符级
    _JIEBA_OK = False

_REV_ID = [1000]
_COMPLEXITY = {"simple": 30, "complex": 60, "long": 180}
_ALLOWED_CHILDREN = {
    qn("w:pPr"),
    qn("w:r"),
    qn("w:bookmarkStart"),
    qn("w:bookmarkEnd"),
    qn("w:proofErr"),
    qn("w:permStart"),
    qn("w:permEnd"),
    qn("w:commentRangeStart"),
    qn("w:commentRangeEnd"),
    qn("w:commentReference"),
}


def _next_id() -> int:
    _REV_ID[0] += 1
    return _REV_ID[0]


def _is_simple_run(run: Run) -> bool:
    r = run._r
    if r.find(qn("w:br")) is not None or r.find(qn("w:tab")) is not None:
        return False
    return not (r.find(qn("w:drawing")) is not None or r.find(qn("w:fldChar")) is not None)


def _split_run(run: Run, offset: int) -> None:
    text = run.text
    tail = text[offset:]
    run.text = text[:offset]
    new_r = copy.deepcopy(run._r)
    for child in list(new_r):
        if child.tag != qn("w:rPr"):
            new_r.remove(child)
    t = OxmlElement("w:t")
    t.set(qn("xml:space"), "preserve")
    t.text = tail
    new_r.append(t)
    run._r.addnext(new_r)


def _run_map(paragraph) -> list[tuple[Run, int, int]]:
    out = []
    pos = 0
    for r in paragraph.runs:
        t = r.text
        if _is_simple_run(r):
            out.append((r, pos, pos + len(t)))
        pos += len(t)
    return out


def _ensure_boundary(paragraph, pos: int) -> None:
    for r, s, e in _run_map(paragraph):
        if s < pos < e:
            _split_run(r, pos - s)
            return


def _delete_range(paragraph, start: int, end: int, author: str, date: str):
    if start >= end:
        return None
    _ensure_boundary(paragraph, start)
    _ensure_boundary(paragraph, end)
    targets = [r for r, s, e in _run_map(paragraph) if s >= start and e <= end and r.text]
    if not targets:
        return None
    del_el = OxmlElement("w:del")
    del_el.set(qn("w:id"), str(_next_id()))
    del_el.set(qn("w:author"), author)
    del_el.set(qn("w:date"), date)
    targets[0]._r.addprevious(del_el)
    for r in targets:
        el = r._r
        el.getparent().remove(el)
        for t in el.findall(qn("w:t")):
            t.tag = qn("w:delText")
            t.set(qn("xml:space"), "preserve")
        del_el.append(el)
    return del_el


def _make_ins(text: str, author: str, date: str, rpr) -> Any:
    ins = OxmlElement("w:ins")
    ins.set(qn("w:id"), str(_next_id()))
    ins.set(qn("w:author"), author)
    ins.set(qn("w:date"), date)
    r = OxmlElement("w:r")
    if rpr is not None:
        r.append(copy.deepcopy(rpr))
    t = OxmlElement("w:t")
    t.set(qn("xml:space"), "preserve")
    t.text = text
    r.append(t)
    ins.append(r)
    return ins


def _insert_after(ref_el, text: str, author: str, date: str, rpr):
    if not text:
        return None
    ins = _make_ins(text, author, date, rpr)
    ref_el.addnext(ins)
    return ins


def _insert_at(paragraph, pos: int, text: str, author: str, date: str, rpr):
    if not text:
        return None
    _ensure_boundary(paragraph, pos)
    left = [r for r, s, e in _run_map(paragraph) if e <= pos]
    ins = _make_ins(text, author, date, rpr)
    if left:
        left[-1]._r.addnext(ins)
    else:
        first = paragraph._p.find(qn("w:r"))
        if first is not None:
            first.addprevious(ins)
        else:
            paragraph._p.append(ins)
    return ins


def _rpr_candidates(paragraph) -> list[tuple[int, int, Any]]:
    out = []
    for r, s, e in _run_map(paragraph):
        rpr = r._r.rPr
        if rpr is not None:
            out.append((s, e, copy.deepcopy(rpr)))
    return out


def _pick_rpr(cands, pos: int, fallback=None):
    for s, e, rpr in cands:
        if s <= pos <= e:
            return rpr
    left = [c for c in cands if c[1] <= pos]
    if left:
        return left[-1][2]
    if cands:
        return cands[0][2]
    return fallback


def _parse_ts(value: str | None) -> float | None:
    if not value:
        return None
    v = value.strip().replace("Z", "+00:00")
    d = dt.datetime.fromisoformat(v)
    if d.tzinfo is None:
        d = d.astimezone()
    return d.timestamp()


def _fmt_ts(ts: float) -> str:
    return dt.datetime.fromtimestamp(ts, tz=dt.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _duration_for(text_len: int, complexity: str) -> int:
    if complexity in _COMPLEXITY:
        return _COMPLEXITY[complexity]
    if text_len <= 3000:
        return 30
    if text_len <= 12000:
        return 60
    return 180


def _timestamps(n: int, start: float, end: float, seed: int | None) -> list[float]:
    if n <= 0:
        return []
    span = max(end - start, 1)
    lo = start + span * 0.18
    hi = end - span * 0.04
    if n == 1:
        return [hi]
    rnd = random.Random(seed)
    step = (hi - lo) / (n - 1)
    vals = []
    for i in range(n):
        base = lo + step * i
        vals.append(base + rnd.uniform(-0.30, 0.30) * step)
    vals.sort()
    for i in range(1, n):
        if vals[i] - vals[i - 1] < 15:
            vals[i] = vals[i - 1] + 15
    if vals[-1] > hi:
        vspan = vals[-1] - vals[0]
        if vspan > 0:
            vals = [lo + (x - vals[0]) * (hi - lo) / vspan for x in vals]
    return vals


def _find_nth(text: str, needle: str, occurrence: int) -> int:
    start = 0
    seen = 0
    while True:
        idx = text.find(needle, start)
        if idx < 0:
            return -1
        seen += 1
        if seen >= occurrence:
            return idx
        start = idx + 1


def _all_paragraphs(doc) -> list[Paragraph]:
    """文档顺序的全部段落，含表格单元格、文本框内的段落。"""
    body = doc.element.body
    return [Paragraph(p, doc._body) for p in body.iter(qn("w:p"))]


def _paragraph_supported(p: Paragraph) -> bool:
    """仅支持由普通 run 组成的段落；超链接、域、内容控件、既有修订一律不改。"""
    return all(child.tag in _ALLOWED_CHILDREN for child in p._p)


def _tokens(text: str) -> list[str] | None:
    if not _JIEBA_OK:
        return None
    toks = [t for t in jieba.cut(text) if t]
    return toks if "".join(toks) == text else None


def _spans_from(tokens: list[str]) -> list[tuple[int, int]]:
    out, pos = [], 0
    for t in tokens:
        out.append((pos, pos + len(t)))
        pos += len(t)
    return out


def _coalesce(units: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """把同一位置紧邻的删除+插入合并成一条 replace，保证一次改动只留一个时间戳。"""
    out: list[dict[str, Any]] = []
    for u in units:
        if out:
            p = out[-1]
            if p["i2"] == u["i1"] and p["j2"] == u["j1"]:
                p["i2"] = u["i2"]
                p["j2"] = u["j2"]
                p["tag"] = "replace"
                continue
        out.append(dict(u))
    return out


def _merge_single_gap(units: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """把被单个相同字隔开的删除/插入合并为一条整词替换。

    例："三十日"→"十五日"，difflib 会锚定中间的"十"而拆成两条修订；
    合并后只留一条 w:del "三十日" + w:ins "十五日"，与人工改稿一致。
    """
    out: list[dict[str, Any]] = []
    for u in units:
        if out:
            p = out[-1]
            gap_i = u["i1"] - p["i2"]
            gap_j = u["j1"] - p["j2"]
            pure = {p["tag"], u["tag"]} & {"delete", "insert"}
            if gap_i == 1 and gap_j == 1 and pure and (u["i2"] - p["i1"]) <= 6 and (u["j2"] - p["j1"]) <= 6:
                p["i2"] = u["i2"]
                p["j2"] = u["j2"]
                p["tag"] = "replace"
                continue
        out.append(dict(u))
    return out


def _token_units(ot: list[str], nt: list[str], old: str, new: str) -> list[dict[str, Any]]:
    osp, nsp = _spans_from(ot), _spans_from(nt)
    sm = difflib.SequenceMatcher(None, ot, nt, autojunk=False)
    out = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            continue
        oi1 = osp[i1][0] if i1 < len(osp) else len(old)
        oi2 = osp[i2 - 1][1] if i2 > i1 else oi1
        nj1 = nsp[j1][0] if j1 < len(nsp) else len(new)
        nj2 = nsp[j2 - 1][1] if j2 > j1 else nj1
        out.append({"tag": tag, "i1": oi1, "i2": oi2, "j1": nj1, "j2": nj2, "g": "word"})
    return _coalesce(out)


def _diff_units(old: str, new: str, granularity: str = "char") -> list[dict[str, Any]]:
    """把一段的新旧文本切成最小修订单元。

    char：字符级（最精确，默认）；word：jieba 词级；auto：多字改动自动用词级。
    """
    mode = granularity if granularity in ("char", "word", "auto") else "char"
    if mode == "auto":
        mode = "word" if _JIEBA_OK else "char"
    if mode == "word":
        ot, nt = _tokens(old), _tokens(new)
        if ot is not None and nt is not None:
            return _token_units(ot, nt, old, new)
    sm = difflib.SequenceMatcher(None, old, new, autojunk=False)
    return _merge_single_gap(
        _coalesce(
            [
                {"tag": tag, "i1": i1, "i2": i2, "j1": j1, "j2": j2, "g": "char"}
                for tag, i1, i2, j1, j2 in sm.get_opcodes()
                if tag != "equal"
            ]
        )
    )


def _add_comment_range(start_el, end_el, cid: int) -> None:
    cs = OxmlElement("w:commentRangeStart")
    cs.set(qn("w:id"), str(cid))
    ce = OxmlElement("w:commentRangeEnd")
    ce.set(qn("w:id"), str(cid))
    ref = OxmlElement("w:r")
    rpr = OxmlElement("w:rPr")
    style = OxmlElement("w:rStyle")
    style.set(qn("w:val"), "CommentReference")
    rpr.append(style)
    ref.append(rpr)
    cr = OxmlElement("w:commentReference")
    cr.set(qn("w:id"), str(cid))
    ref.append(cr)
    start_el.addprevious(cs)
    end_el.addnext(ce)
    ce.addnext(ref)


def _attach_comments(doc, comments: list[dict[str, Any]]) -> None:
    if not comments:
        return
    ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    chunks = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', f"<w:comments {ns}>"]
    for c in comments:
        chunks.append(
            f'<w:comment w:id="{c["id"]}" w:author="{_xml_escape(c["author"])}"'
            f' w:date="{c["date"]}" w:initials="{_xml_escape(c["author"])}">'
            f'<w:p><w:r><w:t xml:space="preserve">{_xml_escape(c["text"])}</w:t>'
            f"</w:r></w:p></w:comment>"
        )
    chunks.append("</w:comments>")
    blob = "".join(chunks).encode("utf-8")
    part = Part(PackURI("/word/comments.xml"), CT.WML_COMMENTS, blob, doc.part.package)
    doc.part.relate_to(part, RT.COMMENTS)


def _default_output(input_path: str, author: str) -> str:
    stem, ext = os.path.splitext(input_path)
    stamp = dt.datetime.now().strftime("%Y%m%d")
    if re.search(rf"_{re.escape(author)}\d{{8}}$", stem):
        return f"{stem}_2{ext}"
    return f"{stem}_{author}{stamp}{ext}"


def list_paragraphs(path: str) -> list[dict[str, Any]]:
    doc = Document(path)
    out = []
    for i, p in enumerate(_all_paragraphs(doc)):
        text = p.text.strip()
        if not text:
            continue
        out.append(
            {
                "index": i,
                "style": p.style.name if p.style else "",
                "text": text[:800],
                "editable": _paragraph_supported(p),
            }
        )
    return out


def apply_redline(
    input_path: str,
    edits: list[dict[str, Any]],
    output_path: str | None = None,
    author: str = "ZY",
    complexity: str = "auto",
    start_time: str = "",
    duration_minutes: int = 0,
    granularity: str = "char",
    seed: int | None = None,
) -> dict[str, Any]:
    if not os.path.exists(input_path):
        raise FileNotFoundError(input_path)
    doc = Document(input_path)
    paragraphs = _all_paragraphs(doc)
    supported = [_paragraph_supported(p) for p in paragraphs]
    old_texts = [p.text for p in paragraphs]
    raw_unsupported = {
        i: "".join(t.text or "" for t in paragraphs[i]._p.iter(qn("w:t"))) for i, ok in enumerate(supported) if not ok
    }
    texts = list(old_texts)
    applied, skipped, meta = [], [], []

    for n, edit in enumerate(edits, 1):
        find = edit.get("find", "")
        replace = edit.get("replace", "")
        anchor = edit.get("anchor", "")
        insert = edit.get("insert", "")
        occurrence = int(edit.get("occurrence", 1) or 1)
        p_index = edit.get("paragraph")
        needle = find or anchor
        if not needle:
            skipped.append({"edit": n, "reason": "find/anchor 为空"})
            continue

        if isinstance(p_index, int) and 0 <= p_index < len(texts):
            order = [p_index] if supported[p_index] else []
        else:
            order = [i for i, ok in enumerate(supported) if ok]

        hit = None
        seen = 0
        for i in order:
            start = 0
            occ_para = 0
            while True:
                idx = texts[i].find(needle, start)
                if idx < 0:
                    break
                seen += 1
                occ_para += 1
                if seen >= occurrence:
                    hit = (i, idx, occ_para)
                    break
                start = idx + 1
            if hit:
                break
        if not hit:
            blocked = [i for i, txt in raw_unsupported.items() if needle in txt]
            if blocked:
                skipped.append(
                    {
                        "edit": n,
                        "reason": f"命中段落 {blocked[0]} 含超链接/域/内容控件/既有修订，未改动",
                    }
                )
            else:
                skipped.append({"edit": n, "reason": f"未找到：{needle[:40]}"})
            continue

        i, idx, occ_para = hit
        if anchor:
            pos = idx + len(anchor)
            texts[i] = texts[i][:pos] + insert + texts[i][pos:]
        else:
            texts[i] = texts[i][:idx] + replace + texts[i][idx + len(needle) :]
        applied.append(
            {
                "edit": n,
                "paragraph": i,
                "find": needle[:40],
                "replace": (replace or insert)[:40],
            }
        )
        meta.append(
            {
                "paragraph": i,
                "occurrence": occ_para,
                "needle": needle,
                "reason": str(edit.get("reason", "") or "").strip(),
            }
        )

    units: list[dict[str, Any]] = []
    for i, p in enumerate(paragraphs):
        old, new = p.text, texts[i]
        if old == new:
            continue
        for u in _diff_units(old, new, granularity):
            u["paragraph"] = i
            u["new"] = new
            units.append(u)

    meta_by_para: dict[int, list[dict[str, Any]]] = {}
    for m in meta:
        if m["reason"]:
            meta_by_para.setdefault(m["paragraph"], []).append(m)
    for u in units:
        for m in meta_by_para.get(u["paragraph"], []):
            s = _find_nth(old_texts[u["paragraph"]], m["needle"], m["occurrence"])
            if s < 0:
                continue
            e = s + len(m["needle"])
            hit_range = s <= u["i1"] <= e if u["i1"] == u["i2"] else u["i1"] < e and u["i2"] > s
            if hit_range:
                u["reason"] = m["reason"]
                break

    total_len = sum(len(t) for t in texts)
    minutes = duration_minutes or _duration_for(total_len, complexity)
    start = _parse_ts(start_time)
    now = dt.datetime.now().timestamp()
    if start is None:
        start = now - minutes * 60
        end = now
    else:
        end = min(start + minutes * 60, now)
        if end - start < 300:
            end = now
            start = end - minutes * 60
    stamps = _timestamps(len(units), start, end, seed)

    for u, ts in zip(units, stamps):
        u["time"] = _fmt_ts(ts)

    by_para: dict[int, list[dict[str, Any]]] = {}
    for u in units:
        by_para.setdefault(u["paragraph"], []).append(u)

    comments: list[dict[str, Any]] = []
    for i, group in by_para.items():
        p = paragraphs[i]
        cands = _rpr_candidates(p)
        fallback = p.runs[0]._r.rPr if p.runs else None
        for u in reversed(group):
            rpr = _pick_rpr(cands, u["i1"], fallback)
            head = tail = None
            if u["tag"] in ("replace", "delete"):
                del_el = _delete_range(p, u["i1"], u["i2"], author, u["time"])
                head = tail = del_el
                if u["tag"] == "replace" and del_el is not None:
                    tail = _insert_after(del_el, u["new"][u["j1"] : u["j2"]], author, u["time"], rpr)
            else:
                head = tail = _insert_at(p, u["i1"], u["new"][u["j1"] : u["j2"]], author, u["time"], rpr)
            if u.get("reason") and head is not None and tail is not None:
                cid = len(comments) + 1
                _add_comment_range(head, tail, cid)
                comments.append({"id": cid, "text": u["reason"], "date": u["time"], "author": author})

    _attach_comments(doc, comments)

    output_path = output_path or _default_output(input_path, author)
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    doc.save(output_path)

    revisions = [
        {
            "paragraph": u["paragraph"],
            "type": u["tag"],
            "granularity": u["g"],
            "old": (old_texts[u["paragraph"]][u["i1"] : u["i2"]] if u["i2"] > u["i1"] else "")[:60],
            "new": (u["new"][u["j1"] : u["j2"]] if u["j2"] > u["j1"] else "")[:60],
            "time": u["time"],
            "reason": u.get("reason", ""),
        }
        for u in units
    ]
    unsupported = [i for i, ok in enumerate(supported) if not ok]
    body = doc.element.body
    return {
        "output": output_path,
        "applied": applied,
        "skipped": skipped,
        "revisions": revisions,
        "author": author,
        "window": {
            "start": _fmt_ts(start),
            "end": _fmt_ts(end),
            "minutes": round((end - start) / 60),
            "revision_count": len(units),
        },
        "coverage": {
            "paragraphs": len(paragraphs),
            "editable": len(paragraphs) - len(unsupported),
            "unsupported": unsupported[:50],
            "tables": len(body.findall(".//" + qn("w:tbl"))),
            "textboxes": len(body.findall(".//" + qn("w:txbxContent"))),
            "comments": len(comments),
        },
        "note": "已按最小差异写入 w:ins/w:del；表格与文本框内段落一并支持；不支持的段落（超链接/域/内容控件/既有修订）自动跳过并列入 coverage。",
    }
