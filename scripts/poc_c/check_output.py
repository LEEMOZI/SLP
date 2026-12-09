#!/usr/bin/env python3
"""Validate engine outputs against the PoC-C manifest.

Hard gates (any failure => PoC fails):
  - fixture sha unchanged (engine must not touch the original)
  - native w:ins/w:del with author+date, counts >= manifest minimums
  - accepted-text projection contains/excludes expected fragments
  - deleted text preserved in w:delText
  - no silent edit (fragment changed without a revision in that paragraph)
  - reject cases: engine reports error; no mutated output
  - styles / numbering / tables / header / footer / comments preserved
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import docxlib as dl


def load_report(path: Path):
    data = json.loads(path.read_text(encoding="utf-8"))
    entries = {e["id"]: e for e in data.get("cases", [])}
    return data, entries


def check_case(case: dict, fixtures: Path, outdir: Path, entries: dict):
    src = fixtures / case["file"]
    out = outdir / case["file"]
    expect = case["expect"]
    checks: list[tuple[str, bool, str]] = []

    def add(name: str, ok: bool, detail: str = "") -> None:
        checks.append((name, bool(ok), detail))

    add("source-intact", dl.sha256_file(src) == case["sha256"], "fixture was modified")
    mode = expect.get("mode", "revise")
    entry = entries.get(case["id"])

    if mode == "reject":
        reason = (entry or {}).get("reason") or ""
        add(
            "reject-reported",
            entry is not None and entry.get("status") == "error",
            f"entry={entry}",
        )
        kws = expect.get("reason_contains", [])
        add(
            "reject-reason",
            any(k.lower() in reason.lower() for k in kws),
            f"reason={reason!r}",
        )
        if out.exists():
            same = dl.sha256_file(out) == case["sha256"]
            add("no-mutation", same, "output differs from source though engine rejected")
        else:
            add("no-mutation", True)
        return checks

    if not out.exists():
        add("output-exists", False, f"missing {out.name}")
        return checks
    add("output-exists", True)
    add(
        "reported-ok",
        entry is not None and entry.get("status") == "ok",
        f"entry={entry}",
    )

    parts = dl.read_parts(out)
    doc = dl.parse_xml(parts["word/document.xml"])

    add("no-macros", not any("vbaProject" in n for n in parts))
    add("no-altchunk", b"altChunk" not in parts["word/document.xml"])

    recs = dl.revision_records(doc)
    ins_n = sum(1 for r in recs if r["kind"] == "ins")
    del_n = sum(1 for r in recs if r["kind"] == "del")
    add("min-ins", ins_n >= expect.get("min_ins", 0), f"ins={ins_n}")
    add("min-del", del_n >= expect.get("min_del", 0), f"del={del_n}")
    add(
        "revision-metadata",
        all(r["author"] and r["date"] for r in recs),
        "author+date required",
    )

    accepted = dl.accepted_text(doc)
    for frag in expect.get("accepted_contains", []):
        add(f"contains:{frag[:10]}", frag in accepted)
    for frag in expect.get("accepted_excludes", []):
        add(f"excludes:{frag[:10]}", frag not in accepted)

    deleted = "".join(dl.deleted_texts(doc))
    for frag in expect.get("deleted_texts_contains", []):
        add(f"deleted:{frag[:10]}", frag in deleted)

    for author, min_count in expect.get("preserved_authors", {}).items():
        n = sum(1 for r in recs if r["author"] == author)
        add(f"author-kept:{author}", n >= min_count, f"count={n}")

    edited_fragments = [e["replace"] for e in case.get("edits", []) if e.get("replace")]
    for frag in edited_fragments:
        for p in doc.iter(dl.qn("p")):
            if frag in dl.para_text(p):
                has_rev = any(True for _ in p.iter(dl.qn("ins"))) or any(True for _ in p.iter(dl.qn("del")))
                add("no-silent-edit", has_rev, f"{frag[:10]!r} changed without revision")
                break

    sig = case["signature"]
    if expect.get("require_styles", True):
        diff = set(dl.style_counts(doc)) ^ set(sig["styles"])
        add("styles-preserved", not diff, f"style diff={sorted(diff)}")

    allowed = expect.get("max_paragraph_removals", 0)
    add(
        "numbering-preserved",
        dl.numpr_count(doc) >= sig["numpr"] - allowed,
        f"out={dl.numpr_count(doc)} base={sig['numpr']}",
    )

    out_tables = dl.table_infos(doc)
    add("table-count", len(out_tables) == len(sig["tables"]))
    if sig["tables"]:
        add(
            "table-grid",
            [t["cols"] for t in out_tables] == [t["cols"] for t in sig["tables"]],
        )
        add(
            "table-merge",
            [t["grid_spans"] for t in out_tables] == [t["grid_spans"] for t in sig["tables"]],
        )

    add("header-same", dl.part_texts(parts, "header") == sig["headers"])
    add("footer-same", dl.part_texts(parts, "footer") == sig["footers"])

    if expect.get("comments_min"):
        comments = dl.comment_summary(parts, doc)
        add(
            "comments-kept",
            comments["count"] >= expect["comments_min"],
            f"count={comments['count']}",
        )
        need = set(expect.get("comment_refs_min", []))
        add(
            "comment-refs",
            need <= set(comments["refs"]),
            f"missing={sorted(need - set(comments['refs']))}",
        )

    if expect.get("bold_unchanged"):
        delta = abs(dl.bold_chars(doc) - sig["bold_chars"])
        add("bold-unchanged", delta == 0, f"delta={delta}")

    removed = sig["paragraphs"] - sum(1 for _ in doc.iter(dl.qn("p")))
    add("paragraph-removals", removed <= allowed, f"removed={removed}")
    return checks


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--fixtures", default="docs/poc/poc-c/fixtures")
    ap.add_argument("--outputs", required=True)
    ap.add_argument("--report", default=None)
    ap.add_argument("--summary", default=None)
    args = ap.parse_args()

    fixtures = Path(args.fixtures)
    outdir = Path(args.outputs)
    manifest = json.loads((fixtures / "manifest.json").read_text(encoding="utf-8"))
    report_path = Path(args.report) if args.report else outdir / "engine-report.json"
    _, entries = load_report(report_path)

    total = 0
    passed = 0
    failed_cases: list[str] = []
    summary: dict[str, dict] = {}
    for case in manifest["cases"]:
        checks = check_case(case, fixtures, outdir, entries)
        bad = [(n, d) for (n, ok, d) in checks if not ok]
        total += len(checks)
        passed += len(checks) - len(bad)
        status = "PASS" if not bad else "FAIL"
        if bad:
            failed_cases.append(case["id"])
        print(f"{status} {case['id']} ({case['category']})")
        for name, detail in bad:
            print(f"   - {name}: {detail}")
        summary[case["id"]] = {"status": status, "failed": bad}

    print(f"\n{passed}/{total} checks passed; failed cases: {failed_cases or 'none'}")
    if args.summary:
        Path(args.summary).write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    sys.exit(1 if failed_cases else 0)


if __name__ == "__main__":
    main()
