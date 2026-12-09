"""ooxml-redline 命令行入口：MCP 不可用时由 Agent 通过 Bash 调用。"""

import argparse
import json
import sys

from redline import apply_redline, list_paragraphs


def main() -> None:
    ap = argparse.ArgumentParser(description="DOCX 最小差异修订 / 段落清单")
    sub = ap.add_subparsers(dest="cmd", required=True)

    lp = sub.add_parser("list", help="列出段落索引与原文")
    lp.add_argument("--input", required=True)

    ap_ = sub.add_parser("apply", help="施加修订痕迹与批注")
    ap_.add_argument("--input", required=True)
    ap_.add_argument("--edits", required=True, help="修订指令 JSON 文件路径，- 表示标准输入")
    ap_.add_argument("--output", default="")
    ap_.add_argument("--author", default="ZY")
    ap_.add_argument("--complexity", default="auto", choices=["auto", "simple", "complex", "long"])
    ap_.add_argument("--start-time", default="")
    ap_.add_argument("--duration-minutes", type=int, default=0)
    ap_.add_argument("--granularity", default="char", choices=["char", "word", "auto"])
    ap_.add_argument("--seed", type=int, default=0)

    a = ap.parse_args()
    if a.cmd == "list":
        print(json.dumps(list_paragraphs(a.input), ensure_ascii=False, indent=2))
        return

    raw = sys.stdin.read() if a.edits == "-" else open(a.edits, encoding="utf-8").read()
    edits = json.loads(raw)
    if isinstance(edits, dict):
        edits = [edits]
    result = apply_redline(
        a.input,
        edits,
        a.output or None,
        author=a.author,
        complexity=a.complexity,
        start_time=a.start_time,
        duration_minutes=a.duration_minutes,
        granularity=a.granularity,
        seed=a.seed or None,
    )
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
