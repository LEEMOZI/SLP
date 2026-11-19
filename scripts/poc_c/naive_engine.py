#!/usr/bin/env python3
"""Negative control for PoC-C: direct text replacement WITHOUT track changes.

Used only to prove the checker catches silent rewrites. It always reports
status "ok" and never creates w:ins/w:del.
"""
from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

from docx import Document


def replace_everywhere(doc, find: str, replace: str) -> int:
    count = 0
    paras = list(doc.paragraphs)
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                paras.extend(cell.paragraphs)
    for p in paras:
        if find in p.text:
            full = p.text.replace(find, replace)
            for r in list(p.runs):
                r.text = ""
            if p.runs:
                p.runs[0].text = full
            else:
                p.add_run(full)
            count += 1
    return count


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

    report_cases = []
    for case in manifest["cases"]:
        src = fixtures / case["file"]
        out = outdir / case["file"]
        shutil.copyfile(src, out)
        doc = Document(str(out))
        for edit in case["edits"]:
            replace_everywhere(doc, edit["find"], edit["replace"])
        doc.save(str(out))
        report_cases.append({"id": case["id"], "status": "ok", "output": str(out), "reason": None})
        print(f"{case['id']}: ok (direct replace, no revisions)")

    report = {"engine": "naive-engine", "author": "naive", "cases": report_cases}
    report_path = Path(args.report) if args.report else outdir / "engine-report.json"
    report_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print("report:", report_path)


if __name__ == "__main__":
    main()
