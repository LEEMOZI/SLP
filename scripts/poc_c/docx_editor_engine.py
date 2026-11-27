#!/usr/bin/env python3
"""PoC-C candidate engine adapter: docx-editor (pablospe, MIT).

Wraps the docx-editor library to the same CLI contract as mock_engine.py
(--fixtures/--out/--report) so check_output.py can grade it unchanged.

Mapping from manifest cases to library calls:
- Document.open(..., author=...) → DocumentProtectedError on protected docs
  (mapped to the same reason mock_engine uses for case09).
- find_all() per edit: 0 hits → unmatched error; >1 hits → ambiguous error
  (the library would raise AmbiguousTextError on replace, we fail fast).
- replace_with empty → doc.delete(hit); otherwise doc.replace(hit, replace_with).
- save(out) writes the redlined copy; the fixture file is never touched.
"""
from __future__ import annotations

import argparse
import json
import sys
from importlib.metadata import version as pkg_version
from pathlib import Path

from docx_editor import (
    Document,
    DocumentProtectedError,
    DocxEditError,
)


class EngineRejected(Exception):
    """Adapter-level refusal (unmatched/ambiguous), mirrors mock_engine semantics."""

ENGINE = f"docx-editor {pkg_version('docx-editor')}"
AUTHOR = "SLP PoC Engine"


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
        entry = {"id": case["id"], "status": "ok", "output": None, "reason": None}
        try:
            with Document.open(src, author=AUTHOR) as doc:
                for edit in case["edits"]:
                    hits = doc.find_all(edit["find"])
                    if not hits:
                        raise EngineRejected("目标文本未找到（unmatched），拒绝修改")
                    if len(hits) > 1:
                        raise EngineRejected("目标文本出现多处（ambiguous），拒绝静默修改")
                    if edit["replace"]:
                        doc.replace(hits[0], edit["replace"])
                    else:
                        doc.delete(hits[0])
                saved = doc.save(out)
            entry["output"] = str(saved)
        except DocumentProtectedError:
            entry["status"] = "error"
            entry["reason"] = "文档受保护（readOnly enforcement），引擎拒绝自动修改"
        except EngineRejected as exc:
            entry["status"] = "error"
            entry["reason"] = str(exc)
        except DocxEditError as exc:
            entry["status"] = "error"
            entry["reason"] = f"engine error: {type(exc).__name__}: {exc}"
        if entry["status"] == "error" and out.exists():
            out.unlink()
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
    sys.exit(main())
