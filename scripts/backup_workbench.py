#!/usr/bin/env python3
"""workbench.db 每日备份：VACUUM INTO 一致性快照 + 保留 7 份 + 可选远程副本。

VACUUM INTO 在应用运行时安全执行（生成一致性快照，不锁库）。
备份文件名：workbench-YYYY-MM-DD.db（同日重跑覆盖）。

默认路径会读取 ~/.slp-workbench/storage.json（设置 → 数据与备份）：
数据目录、本地备份目录、远程备份开关与目录。未保存过设置时沿用旧路径。

用法：
    python3 scripts/backup_workbench.py                    # 默认路径备份
    python3 scripts/backup_workbench.py --db <path>        # 指定源库
    python3 scripts/backup_workbench.py --no-nas           # 跳过远程副本
    python3 scripts/backup_workbench.py --keep 14          # 保留 14 份

launchd 每日 04:30 自动执行（com.slp.workbench-backup.plist）。
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sqlite3
import sys
from datetime import date
from pathlib import Path

DEFAULT_DB = Path.home() / ".slp-workbench" / "dev" / "workbench.db"
DEFAULT_BACKUP_DIR = Path.home() / ".slp-workbench" / "backups"
STORAGE_CONFIG = Path(os.getenv("SLP_STORAGE_CONFIG_FILE", "~/.slp-workbench/storage.json")).expanduser()
# NAS 副本目录（可通过环境变量覆盖；NAS 未挂载时自动跳过）
NAS_BACKUP_DIR = Path(os.getenv("SLP_BACKUP_NAS_DIR", "/Volumes/sata11-138XXXX2122/Simon/Backup/00-备份/slp-workbench"))
DEFAULT_KEEP = 7


def load_storage_config() -> dict:
    try:
        data = json.loads(STORAGE_CONFIG.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def resolve_defaults() -> tuple[Path, Path, Path | None]:
    storage = load_storage_config()
    backup = storage.get("backup") if isinstance(storage.get("backup"), dict) else {}
    data_dir = Path(storage.get("data_dir") or DEFAULT_DB.parent).expanduser()
    backup_dir = Path(backup.get("local_dir") or DEFAULT_BACKUP_DIR).expanduser()

    env_nas = os.getenv("SLP_BACKUP_NAS_DIR")
    if env_nas:
        nas_dir: Path | None = Path(env_nas)
    elif backup.get("remote_enabled") and backup.get("remote_dir"):
        nas_dir = Path(backup["remote_dir"]).expanduser()
    elif STORAGE_CONFIG.exists():
        nas_dir = None
    else:
        nas_dir = NAS_BACKUP_DIR
    return data_dir / "workbench.db", backup_dir, nas_dir


def create_backup(db_path: Path, backup_dir: Path, *, verify: bool = True) -> Path:
    """用 VACUUM INTO 生成当日备份，返回备份文件路径。

    同日重跑会覆盖已有备份。verify=True 时对备份做 integrity_check。
    """
    db_path = Path(db_path)
    backup_dir = Path(backup_dir)
    if not db_path.exists():
        raise FileNotFoundError(f"数据库不存在：{db_path}")

    backup_dir.mkdir(parents=True, exist_ok=True)
    target = backup_dir / f"workbench-{date.today().isoformat()}.db"
    if target.exists():
        target.unlink()

    # 只读连接执行 VACUUM INTO：生成一致性快照，不影响运行中的应用
    source = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    try:
        source.execute("VACUUM INTO ?", (str(target),))
    finally:
        source.close()

    if verify:
        check = sqlite3.connect(f"file:{target}?mode=ro", uri=True)
        try:
            result = check.execute("PRAGMA integrity_check").fetchone()
            if result[0] != "ok":
                target.unlink()
                raise RuntimeError(f"备份完整性校验失败：{result[0]}")
        finally:
            check.close()

    return target


def prune_old_backups(backup_dir: Path, keep: int = DEFAULT_KEEP) -> list[Path]:
    """保留最近 keep 份备份，删除更早的。返回被删除的文件列表。"""
    backups = sorted(Path(backup_dir).glob("workbench-*.db"), key=lambda p: p.name, reverse=True)
    removed = []
    for old in backups[keep:]:
        old.unlink()
        removed.append(old)
    return removed


def copy_to_nas(backup_file: Path, nas_dir: Path) -> bool:
    """复制备份到 NAS。NAS 未挂载或不可写时返回 False（不抛异常）。"""
    nas_dir = Path(nas_dir)
    if not nas_dir.exists():
        return False
    try:
        shutil.copy2(backup_file, nas_dir / backup_file.name)
        return True
    except OSError:
        return False


def main() -> int:
    default_db, default_backup_dir, default_nas_dir = resolve_defaults()
    parser = argparse.ArgumentParser(description="workbench.db 每日备份")
    parser.add_argument("--db", type=Path, default=default_db, help="源数据库路径")
    parser.add_argument("--backup-dir", type=Path, default=default_backup_dir, help="备份目录")
    parser.add_argument("--nas-dir", type=Path, default=default_nas_dir, help="远程副本目录")
    parser.add_argument("--keep", type=int, default=DEFAULT_KEEP, help="保留份数（默认 7）")
    parser.add_argument("--no-nas", action="store_true", help="跳过远程副本")
    parser.add_argument("--no-verify", action="store_true", help="跳过备份完整性校验")
    args = parser.parse_args()

    try:
        backup_file = create_backup(args.db, args.backup_dir, verify=not args.no_verify)
    except (FileNotFoundError, RuntimeError, sqlite3.Error) as error:
        print(f"备份失败：{error}", file=sys.stderr)
        return 1

    size_mb = backup_file.stat().st_size / 1024 / 1024
    print(f"备份完成：{backup_file}（{size_mb:.1f} MB）")

    removed = prune_old_backups(args.backup_dir, keep=args.keep)
    if removed:
        print(f"清理旧备份 {len(removed)} 份：{', '.join(p.name for p in removed)}")

    if not args.no_nas:
        if not args.nas_dir:
            print("未启用远程备份，跳过副本")
        elif copy_to_nas(backup_file, args.nas_dir):
            print(f"远程副本：{args.nas_dir / backup_file.name}")
        else:
            print(f"远程目录未挂载或不可写，跳过副本（{args.nas_dir}）")

    return 0


if __name__ == "__main__":
    sys.exit(main())
