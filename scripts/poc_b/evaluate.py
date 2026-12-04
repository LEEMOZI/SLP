#!/usr/bin/env python3
"""PoC-B 解析 A/B 评估器（内置解析器 vs Docling）。

用法：
  python scripts/poc_b/make_samples.py
  python scripts/poc_b/evaluate.py --engine builtin
  python scripts/poc_b/evaluate.py --engine docling   # 需先安装 docling

指标：段落覆盖率（归一化子串命中）、字符错误率 CER、表格单元格命中率。
输出：docs/poc/poc-b/result-<engine>.md 与同目录 JSON。
"""

import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

SAMPLES = ROOT / "docs" / "poc" / "poc-b" / "samples"


def normalize(text: str) -> str:
    return "".join(str(text).split())


def levenshtein(left: str, right: str) -> int:
    if left == right:
        return 0
    if not left:
        return len(right)
    if not right:
        return len(left)
    previous = list(range(len(right) + 1))
    for i, char_left in enumerate(left, start=1):
        current = [i]
        for j, char_right in enumerate(right, start=1):
            insert = current[j - 1] + 1
            delete = previous[j] + 1
            replace = previous[j - 1] + (char_left != char_right)
            current.append(min(insert, delete, replace))
        previous = current
    return previous[-1]


def cer(reference: str, hypothesis: str) -> float:
    reference = normalize(reference)
    if not reference:
        return 0.0
    return levenshtein(reference, normalize(hypothesis)) / len(reference)


def builtin_texts(path: Path):
    from apps.capability_adapter.parser import MaterialParser, ParserLimits

    parser = MaterialParser(SAMPLES, ParserLimits())
    sha = hashlib.sha256(path.read_bytes()).hexdigest()
    events = list(parser.parse("poc-b", "v1", str(path), sha))
    return [
        event.get("text", "")
        for event in events
        if event.get("type") == "segment" and event.get("text")
    ]


def docling_texts(path: Path):
    try:
        from docling.document_converter import DocumentConverter, PdfFormatOption
        from docling.datamodel.base_models import InputFormat
        from docling.datamodel.pipeline_options import PdfPipelineOptions
    except ImportError:
        print(
            "Docling 未安装。安装示例：\n"
            "  /Users/simon/Documents/1-SLP/venv/bin/pip install docling\n"
            "（模型权重较大，需网络；安装后再运行本评估器）",
            file=sys.stderr,
        )
        raise SystemExit(3)
    import os

    options = PdfPipelineOptions()
    artifacts = os.getenv("POCB_DOCLING_ARTIFACTS")
    if artifacts:
        options.artifacts_path = Path(artifacts)
    if os.getenv("POCB_DOCLING_TABLE", "1") == "0":
        # 表格结构模型下载受阻时的降级配置；表格文本仍计入命中，结构还原待补齐后复测
        options.do_table_structure = False
    converter = DocumentConverter(
        format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)}
    )
    result = converter.convert(str(path))
    markdown = result.document.export_to_markdown()
    return [line for line in markdown.splitlines() if line.strip()]


def evaluate_sample(sample, texts):
    joined = "\n".join(texts)
    paragraphs = sample.get("paragraphs", [])
    hits = [normalize(paragraph) in normalize(joined) for paragraph in paragraphs]
    reference = sample.get("reference_text") or "\n".join(paragraphs)
    rows = (sample.get("table") or {}).get("rows") or []
    cell_hits = None
    if rows:
        cells = [cell for row in rows for cell in row]
        cell_hits = sum(1 for cell in cells if normalize(cell) in normalize(joined)) / max(1, len(cells))
    return {
        "id": sample["id"],
        "kind": sample["kind"],
        "paragraphs": len(paragraphs),
        "paragraph_hits": sum(hits),
        "coverage": round(sum(hits) / max(1, len(paragraphs)), 3),
        "cer": round(cer(reference, joined), 3),
        "table_cell_hit": None if cell_hits is None else round(cell_hits, 3),
        "segments": len(texts),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--engine", choices=["builtin", "docling"], default="builtin")
    parser.add_argument("--samples", default=str(SAMPLES))
    args = parser.parse_args()

    samples_dir = Path(args.samples)
    manifest = json.loads((samples_dir / "manifest.json").read_text(encoding="utf-8"))
    get_texts = builtin_texts if args.engine == "builtin" else docling_texts

    results = []
    for sample in manifest["samples"]:
        path = samples_dir / sample["file"]
        texts = get_texts(path)
        row = evaluate_sample(sample, texts)
        results.append(row)
        print(f"{row['id']}: coverage={row['coverage']} cer={row['cer']} table={row['table_cell_hit']}")

    total_paragraphs = sum(item["paragraphs"] for item in results)
    total_hits = sum(item["paragraph_hits"] for item in results)
    summary = {
        "engine": args.engine,
        "samples": len(results),
        "coverage": round(total_hits / max(1, total_paragraphs), 3),
        "mean_cer": round(sum(item["cer"] for item in results) / max(1, len(results)), 3),
        "tables": [item for item in results if item["table_cell_hit"] is not None],
        "items": results,
    }

    result_dir = ROOT / "docs" / "poc" / "poc-b"
    result_dir.mkdir(parents=True, exist_ok=True)
    (result_dir / f"result-{args.engine}.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    lines = [
        f"# PoC-B 评估结果：{args.engine}（合成样本）",
        "",
        f"> 生成器：scripts/poc_b/make_samples.py；评估器：scripts/poc_b/evaluate.py --engine {args.engine}",
        "",
        "| 样本 | 类型 | 段落覆盖 | CER | 表格单元格命中 |",
        "|---|---|---|---|---|",
    ]
    for item in results:
        table = "—" if item["table_cell_hit"] is None else f"{item['table_cell_hit']:.3f}"
        lines.append(
            f"| {item['id']} | {item['kind']} | {item['coverage']:.3f} | {item['cer']:.3f} | {table} |"
        )
    lines.append("")
    lines.append(
        f"**总体**：段落覆盖率 {summary['coverage']:.3f}，平均 CER {summary['mean_cer']:.3f}，"
        f"样本 {summary['samples']} 个。"
    )
    lines.append("")
    lines.append(
        "> 说明：合成样本只用于验证评估链路与相对差异；最终 PoC-B 判定须用脱敏真实扫描件/表格样本复核。"
    )
    (result_dir / f"result-{args.engine}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("written:", result_dir / f"result-{args.engine}.md")


if __name__ == "__main__":
    main()
