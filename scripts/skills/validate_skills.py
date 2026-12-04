#!/usr/bin/env python3
"""校验 skills/slp 三项 Skill MVP 的结构：schema 可解析、样例 10-20 条、id 唯一。"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKILLS = ROOT / "skills" / "slp"
EXPECTED = ["legal-research-report", "fact-evidence-analysis", "contract-clause-review"]


def main() -> int:
    problems = []
    for name in EXPECTED:
        directory = SKILLS / name
        if not (directory / "SKILL.md").is_file():
            problems.append(f"{name}: 缺少 SKILL.md")
            continue
        schema_path = directory / "schema.json"
        try:
            json.loads(schema_path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as error:
            problems.append(f"{name}: schema.json 无法解析（{error}）")
        examples_path = directory / "examples.jsonl"
        try:
            lines = [line for line in examples_path.read_text(encoding="utf-8").splitlines() if line.strip()]
        except OSError as error:
            problems.append(f"{name}: 缺少 examples.jsonl（{error}）")
            continue
        if not 10 <= len(lines) <= 20:
            problems.append(f"{name}: 样例数 {len(lines)} 不在 10-20 之间")
        ids = []
        for number, line in enumerate(lines, start=1):
            try:
                row = json.loads(line)
            except ValueError as error:
                problems.append(f"{name}: 第 {number} 行不是合法 JSON（{error}）")
                continue
            if not {"id", "input", "expected"} <= set(row):
                problems.append(f"{name}: 第 {number} 行缺少字段（需 id/input/expected）")
            if row.get("expected") not in {"proceed", "ask_missing", "refuse"}:
                problems.append(f"{name}: 第 {number} 行 expected 非法")
            ids.append(row.get("id"))
        if len(ids) != len(set(ids)):
            problems.append(f"{name}: 样例 id 重复")
        print(f"{name}: {len(lines)} 条样例，结构检查完成")

    if problems:
        print("\n问题：", file=sys.stderr)
        for item in problems:
            print(f"- {item}", file=sys.stderr)
        return 1
    print("OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
