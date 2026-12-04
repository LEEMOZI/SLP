#!/usr/bin/env python3
"""PoC-B 真实样本轮批量评估器。

与合成样本评估器相同指标体系，但读取真实脱敏样本目录：
  docs/poc/poc-b/real-samples/
    manifest.json   # {"samples":[{"id","file","kind","paragraphs":[...],"reference_text"?,"table":{"rows":[...]}?}]}
    *.pdf

用法：
  python scripts/poc_b/evaluate_real.py --engine builtin
  POCB_DOCLING_ARTIFACTS=~/.cache/docling-artifacts python scripts/poc_b/evaluate_real.py --engine docling

安全要求：样本必须脱敏（无真实客户名称/案号/身份证号/银行账号），
由律师确认后才能放入该目录；本脚本只读，不上传任何内容。
"""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from scripts.poc_b.evaluate import (  # noqa: E402
    builtin_texts,
    docling_texts,
    evaluate_sample,
)

SAMPLES = ROOT / "docs" / "poc" / "poc-b" / "real-samples"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--engine", choices=["builtin", "docling"], default="builtin")
    parser.add_argument("--samples", default=str(SAMPLES))
    args = parser.parse_args()

    samples_dir = Path(args.samples)
    manifest_path = samples_dir / "manifest.json"
    if not manifest_path.exists():
        print(
            f"未找到真实样本清单：{manifest_path}\n"
            "请由律师提供脱敏 PDF 并按 docs/poc/poc-b/real-samples/README.md 填写 manifest.json。",
            file=sys.stderr,
        )
        raise SystemExit(2)

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    get_texts = builtin_texts if args.engine == "builtin" else docling_texts
    results = []
    for sample in manifest["samples"]:
        path = samples_dir / sample["file"]
        if not path.exists():
            print(f"跳过（文件不存在）：{path}", file=sys.stderr)
            continue
        row = evaluate_sample(sample, get_texts(path))
        results.append(row)
        print(f"{row['id']}: coverage={row['coverage']} cer={row['cer']} table={row['table_cell_hit']}")

    if not results:
        print("没有可评估样本。", file=sys.stderr)
        raise SystemExit(2)

    total_paragraphs = sum(item["paragraphs"] for item in results)
    total_hits = sum(item["paragraph_hits"] for item in results)
    summary = {
        "engine": args.engine,
        "samples": len(results),
        "coverage": round(total_hits / max(1, total_paragraphs), 3),
        "mean_cer": round(sum(item["cer"] for item in results) / len(results), 3),
        "items": results,
    }
    out_dir = ROOT / "docs" / "poc" / "poc-b"
    (out_dir / f"result-real-{args.engine}.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    lines = [
        f"# PoC-B 真实样本轮结果：{args.engine}",
        "",
        "| 样本 | 类型 | 段落覆盖 | CER | 表格命中 |",
        "|---|---|---|---|---|",
    ]
    for item in results:
        table = "—" if item["table_cell_hit"] is None else f"{item['table_cell_hit']:.3f}"
        lines.append(
            f"| {item['id']} | {item['kind']} | {item['coverage']:.3f} | {item['cer']:.3f} | {table} |"
        )
    lines.append("")
    lines.append(f"**总体**：覆盖 {summary['coverage']:.3f}，平均 CER {summary['mean_cer']:.3f}，样本 {summary['samples']}。")
    (out_dir / f"result-real-{args.engine}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("written:", out_dir / f"result-real-{args.engine}.md")


if __name__ == "__main__":
    main()
