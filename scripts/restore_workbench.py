#!/usr/bin/env python3
"""workbench.db 恢复与恢复演练。

演练模式（--drill）：把最新备份恢复到临时目录，做完整性 + 外键校验，
验证"备份可用"，不触碰生产库。这是路线图 1.3 的验收手段。

恢复模式：把指定备份恢复到目标路径。目标已存在时必须 --force 才覆盖。

用法：
    python3 scripts/restore_workbench.py --drill                     # 恢复演练
    python3 scripts/restore_workbench.py --from <backup> --to <dir>  # 恢复到目录
    python3 scripts/restore_workbench.py --drill --backup <file>     # 演练指定备份
"""

from __future__ import annotations

import argparse
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

DEFAULT_BACKUP_DIR = Path.home() / ".slp-workbench" / "backups"
DEFAULT_LIVE_DB = Path.home() / ".slp-workbench" / "dev" / "workbench.db"


def latest_backup(backup_dir: Path) -> Path | None:
    """返回备份目录中最新的备份文件（按文件名日期排序）。"""
    backups = sorted(Path(backup_dir).glob("workbench-*.db"), key=lambda p: p.name, reverse=True)
    return backups[0] if backups else None


def verify_backup(backup_path: Path) -> tuple[bool, str]:
    """对备份做完整性 + 外键校验。返回 (是否通过, 详情)。"""
    try:
        conn = sqlite3.connect(f"file:{backup_path}?mode=ro", uri=True)
    except sqlite3.Error as error:
        return False, f"无法打开备份：{error}"
    try:
        integrity = conn.execute("PRAGMA integrity_check").fetchone()[0]
        if integrity != "ok":
            return False, f"integrity_check 失败：{integrity}"
        fk_violations = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_violations:
            return False, f"foreign_key_check 发现 {len(fk_violations)} 处违规"
        # 报告表数量，作为"备份可用"的直观证据
        tables = conn.execute("SELECT count(*) FROM sqlite_master WHERE type='table'").fetchone()[0]
        return True, f"integrity ok · foreign_key ok · {tables} 张表"
    except sqlite3.Error as error:
        return False, f"校验失败（文件可能已损坏）：{error}"
    finally:
        conn.close()


def run_drill(backup_path: Path) -> int:
    """恢复演练：复制到临时目录 → 校验 → 报告 → 清理。"""
    print(f"恢复演练：{backup_path}")
    ok, detail = verify_backup(backup_path)
    if not ok:
        print(f"  ❌ 校验失败：{detail}", file=sys.stderr)
        return 1

    # 复制到临时目录，模拟"恢复到一个新位置"
    with tempfile.TemporaryDirectory(prefix="slp-restore-drill-") as tmp:
        restored = Path(tmp) / "workbench-restored.db"
        shutil.copy2(backup_path, restored)
        # 对恢复出来的文件再校验一次（确认复制过程没有损坏）
        ok, detail = verify_backup(restored)
        if not ok:
            print(f"  ❌ 恢复后校验失败：{detail}", file=sys.stderr)
            return 1
        print(f"  ✅ 演练通过：{detail}")

    return 0


def restore(backup_path: Path, target: Path, *, force: bool = False) -> int:
    """把备份恢复到目标路径。目标已存在且未 --force 时拒绝。"""
    backup_path = Path(backup_path)
    target = Path(target)
    if not backup_path.exists():
        print(f"备份不存在：{backup_path}", file=sys.stderr)
        return 1

    ok, detail = verify_backup(backup_path)
    if not ok:
        print(f"备份校验失败，拒绝恢复：{detail}", file=sys.stderr)
        return 1

    if target.exists() and not force:
        print(f"目标已存在：{target}（用 --force 覆盖）", file=sys.stderr)
        return 1

    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(backup_path, target)
    print(f"已恢复：{backup_path} → {target}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="workbench.db 恢复与演练")
    parser.add_argument("--drill", action="store_true", help="恢复演练（不触碰生产库）")
    parser.add_argument("--backup", type=Path, help="指定备份文件（默认取最新）")
    parser.add_argument("--backup-dir", type=Path, default=DEFAULT_BACKUP_DIR, help="备份目录")
    parser.add_argument("--from", dest="backup_file", type=Path, help="恢复模式：源备份文件")
    parser.add_argument("--to", dest="target", type=Path, help="恢复模式：目标路径")
    parser.add_argument("--force", action="store_true", help="恢复模式：允许覆盖已存在的目标")
    args = parser.parse_args()

    if args.drill:
        backup_path = args.backup or args.backup_file or latest_backup(args.backup_dir)
        if backup_path is None:
            print(f"备份目录中没有备份：{args.backup_dir}", file=sys.stderr)
            return 1
        return run_drill(backup_path)

    # 恢复模式
    if args.backup_file is None or args.target is None:
        print("恢复模式需要 --from 和 --to（或用 --drill 做演练）", file=sys.stderr)
        return 2
    return restore(args.backup_file, args.target, force=args.force)


if __name__ == "__main__":
    sys.exit(main())
