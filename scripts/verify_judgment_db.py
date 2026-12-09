#!/usr/bin/env python3
"""judgment 数据库完整性校验。

对 MCP/judgment-search/data/judgments/ 下的 judgments_*.db 逐库做
PRAGMA quick_check（默认）或 integrity_check（--full），报告损坏/缺失。

267 GB 全量校验耗时较长，日常建议：
    verify_judgment_db.py --limit 5     # 冒烟：只查前 5 个年份库
    verify_judgment_db.py --db 2024    # 只查指定年份
    verify_judgment_db.py --full       # 全量 integrity_check（慢但彻底）

退出码：全部通过为 0，任一失败为 1。
"""

from __future__ import annotations

import argparse
import os
import sqlite3
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB_DIR = PROJECT_ROOT / "MCP" / "judgment-search" / "data" / "judgments"


def find_dbs(db_dir: Path) -> list[Path]:
    """返回按年份排序的 judgment 库文件列表。"""
    return sorted(db_dir.glob("judgments_*.db"))


def check_db(db_path: Path, *, full: bool = False) -> tuple[bool, str]:
    """对单个库做完整性校验。返回 (是否通过, 详情)。

    只读打开，不修改库文件。WAL 模式下若无法只读打开则报告错误。
    """
    pragma = "integrity_check" if full else "quick_check"
    try:
        conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=30)
    except sqlite3.Error as error:
        return False, f"无法打开：{error}"
    try:
        result = conn.execute(f"PRAGMA {pragma}").fetchall()
        # quick_check/integrity_check 正常时返回单行 ("ok",)
        if len(result) == 1 and result[0][0] == "ok":
            return True, "ok"
        problems = [row[0] for row in result[:5]]
        return False, f"{pragma} 发现问题：{problems}"
    except sqlite3.Error as error:
        return False, f"{pragma} 执行失败：{error}"
    finally:
        conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="judgment 数据库完整性校验")
    parser.add_argument(
        "--db-dir",
        type=Path,
        default=Path(os.getenv("SLP_JUDGMENT_DB_DIR", DEFAULT_DB_DIR)),
        help="judgment 库目录（默认 MCP/judgment-search/data/judgments）",
    )
    parser.add_argument("--db", type=str, help="只校验指定年份（如 2024）")
    parser.add_argument("--limit", type=int, help="最多校验前 N 个库（冒烟用）")
    parser.add_argument("--full", action="store_true", help="用 integrity_check（慢但彻底）")
    args = parser.parse_args()

    db_dir = Path(args.db_dir)
    if not db_dir.exists():
        print(f"judgment 库目录不存在：{db_dir}", file=sys.stderr)
        return 1

    dbs = find_dbs(db_dir)
    if args.db:
        dbs = [p for p in dbs if p.stem == f"judgments_{args.db}"]
        if not dbs:
            print(f"未找到年份库：judgments_{args.db}.db", file=sys.stderr)
            return 1
    if args.limit:
        dbs = dbs[: args.limit]

    if not dbs:
        print(f"目录中没有 judgment 库：{db_dir}", file=sys.stderr)
        return 1

    mode = "integrity_check" if args.full else "quick_check"
    print(f"校验 {len(dbs)} 个库（{mode}）：{db_dir}")

    passed, failed = 0, 0
    for db_path in dbs:
        ok, detail = check_db(db_path, full=args.full)
        year = db_path.stem.replace("judgments_", "")
        if ok:
            passed += 1
            print(f"  ✅ {year}: {detail}")
        else:
            failed += 1
            print(f"  ❌ {year}: {detail}", file=sys.stderr)

    print(f"\n结果：{passed} 通过，{failed} 失败")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
