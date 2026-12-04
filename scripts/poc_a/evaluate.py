#!/usr/bin/env python3
"""PoC-A 引用核验评估器：对比主检索声明与第二校验器输出。

输入（JSONL）：
- labeled：每行 {id, citation:{law_name,article}, context, expected: valid|invalid|amended|unknown,
  label_status: labeled|todo, note}
- verifier：每行 {id, status: valid|invalid|amended|unknown, evidence?}

输出：docs/poc/poc-a/result.md + result.json
判定（来自 DEVELOPMENT_PLAN R3）：precision ≥ 0.99、关键有效性错误 = 0、未覆盖返回 unknown。
"""

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def load_jsonl(path: Path):
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip():
            rows.append(json.loads(line))
    return rows


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--labeled", required=True)
    parser.add_argument("--verifier", required=True)
    parser.add_argument("--out", default=str(ROOT / "docs" / "poc" / "poc-a"))
    args = parser.parse_args()

    labeled = {row["id"]: row for row in load_jsonl(Path(args.labeled))}
    verifier = {row["id"]: row for row in load_jsonl(Path(args.verifier))}

    labeled_ids = [
        item_id
        for item_id, row in labeled.items()
        if row.get("label_status", "labeled") == "labeled" and row.get("expected")
    ]
    predicted_valid = []
    critical_errors = []
    unknown = 0
    covered = 0
    invalid_total = 0
    invalid_hit = 0

    for item_id in labeled_ids:
        truth = labeled[item_id]["expected"]
        result = verifier.get(item_id)
        status = (result or {}).get("status", "unknown")
        if status == "unknown":
            unknown += 1
            continue
        covered += 1
        if truth in {"invalid", "amended"}:
            invalid_total += 1
            if status in {"invalid", "amended"}:
                invalid_hit += 1
        if status == "valid":
            predicted_valid.append((item_id, truth))
            if truth in {"invalid", "amended"}:
                critical_errors.append(item_id)

    valid_correct = sum(1 for _, truth in predicted_valid if truth == "valid")
    precision = valid_correct / len(predicted_valid) if predicted_valid else 1.0
    recall_invalid = invalid_hit / invalid_total if invalid_total else 1.0

    report = {
        "labeled_total": len(labeled_ids),
        "unlabeled_total": len(labeled) - len(labeled_ids),
        "verifier_unknown": unknown,
        "coverage": round(covered / len(labeled_ids), 4) if labeled_ids else 0.0,
        "precision_valid": round(precision, 4),
        "critical_errors": critical_errors,
        "invalid_recall": round(recall_invalid, 4),
        "thresholds": {"precision_valid": 0.99, "critical_errors": 0},
    }
    report["pass"] = (
        bool(labeled_ids)
        and precision >= 0.99
        and not critical_errors
    )

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "result.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    lines = [
        "# PoC-A 引用核验评估结果",
        "",
        f"- 已标注样本：{report['labeled_total']}（未标注 {report['unlabeled_total']}）",
        f"- 校验器 unknown：{report['verifier_unknown']}，覆盖率 {report['coverage']}",
        f"- precision(valid) = {report['precision_valid']}（阈值 ≥0.99）",
        f"- 关键有效性错误：{len(critical_errors)}（阈值 0）",
        f"- invalid/amended 召回：{report['invalid_recall']}",
        f"- **判定：{'PASS' if report['pass'] else 'FAIL'}**",
    ]
    if not labeled_ids:
        lines.append("\n> 尚无已标注样本；先用律师标注的真实引用（≥200 条）填充 labeled 数据集。")
    (out_dir / "result.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("written:", out_dir / "result.md")
    if not report["pass"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
