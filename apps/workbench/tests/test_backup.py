"""阶段 1.3 备份/恢复：VACUUM INTO 快照、保留份数、恢复演练、恢复覆盖保护。"""

import sqlite3
import sys
from pathlib import Path

import pytest

# scripts/ 不是包，测试里直接按路径导入
SCRIPTS_DIR = Path(__file__).resolve().parents[3] / "scripts"
sys.path.insert(0, str(SCRIPTS_DIR))

import backup_workbench  # noqa: E402
import restore_workbench  # noqa: E402


def _make_db(path: Path, rows: int = 3) -> None:
    """创建一个带数据的测试库（含 WAL，贴近生产形态）。"""
    conn = sqlite3.connect(str(path))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("CREATE TABLE cases (id TEXT PRIMARY KEY, name TEXT NOT NULL)")
    for i in range(rows):
        conn.execute("INSERT INTO cases VALUES (?, ?)", (f"c{i}", f"案件{i}"))
    conn.commit()
    conn.close()


def _count_rows(db_path: Path, table: str = "cases") -> int:
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    try:
        return conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
    finally:
        conn.close()


def test_backup_creates_valid_snapshot(tmp_path):
    db = tmp_path / "workbench.db"
    _make_db(db, rows=5)
    backup_dir = tmp_path / "backups"

    backup_file = backup_workbench.create_backup(db, backup_dir)

    assert backup_file.exists()
    assert backup_file.name.startswith("workbench-")
    # 备份是独立完整文件，数据与源一致
    assert _count_rows(backup_file) == 5


def test_backup_same_day_overwrites(tmp_path):
    db = tmp_path / "workbench.db"
    _make_db(db, rows=2)
    backup_dir = tmp_path / "backups"

    first = backup_workbench.create_backup(db, backup_dir)
    # 源库追加数据后重跑同日备份，应覆盖
    conn = sqlite3.connect(str(db))
    conn.execute("INSERT INTO cases VALUES ('c99', '新增')")
    conn.commit()
    conn.close()
    second = backup_workbench.create_backup(db, backup_dir)

    assert first == second  # 同一路径
    assert _count_rows(second) == 3  # 覆盖后包含新数据


def test_backup_prunes_old(tmp_path):
    db = tmp_path / "workbench.db"
    _make_db(db)
    backup_dir = tmp_path / "backups"
    backup_dir.mkdir()

    # 手工造 10 份历史备份
    for i in range(10):
        (backup_dir / f"workbench-2026-12-{i:02d}.db").write_bytes(b"x")

    removed = backup_workbench.prune_old_backups(backup_dir, keep=7)

    assert len(removed) == 3
    remaining = sorted(p.name for p in backup_dir.glob("workbench-*.db"))
    assert len(remaining) == 7
    # 保留的是最新的 7 份（日期最大的）
    assert remaining == [f"workbench-2026-12-{i:02d}.db" for i in range(3, 10)]


def test_backup_missing_db_raises(tmp_path):
    with pytest.raises(FileNotFoundError):
        backup_workbench.create_backup(tmp_path / "nope.db", tmp_path / "backups")


def test_restore_drill_passes(tmp_path):
    db = tmp_path / "workbench.db"
    _make_db(db, rows=4)
    backup_dir = tmp_path / "backups"
    backup_file = backup_workbench.create_backup(db, backup_dir)

    # 演练应通过（不触碰生产库）
    assert restore_workbench.run_drill(backup_file) == 0


def test_restore_drill_fails_on_corrupt(tmp_path):
    backup_dir = tmp_path / "backups"
    backup_dir.mkdir()
    corrupt = backup_dir / "workbench-2026-12-09.db"
    corrupt.write_bytes(b"not a real database")

    assert restore_workbench.run_drill(corrupt) == 1


def test_restore_roundtrip(tmp_path):
    db = tmp_path / "workbench.db"
    _make_db(db, rows=3)
    backup_dir = tmp_path / "backups"
    backup_file = backup_workbench.create_backup(db, backup_dir)

    # 源库继续写入（备份之后）
    conn = sqlite3.connect(str(db))
    conn.execute("INSERT INTO cases VALUES ('c-later', '备份后新增')")
    conn.commit()
    conn.close()
    assert _count_rows(db) == 4

    # 恢复到新位置，应回到备份时点（3 行）
    restored = tmp_path / "restored.db"
    assert restore_workbench.restore(backup_file, restored) == 0
    assert _count_rows(restored) == 3


def test_restore_refuses_existing_target(tmp_path):
    db = tmp_path / "workbench.db"
    _make_db(db)
    backup_dir = tmp_path / "backups"
    backup_file = backup_workbench.create_backup(db, backup_dir)

    target = tmp_path / "existing.db"
    _make_db(target, rows=99)

    # 无 --force 时拒绝覆盖
    assert restore_workbench.restore(backup_file, target) == 1
    assert _count_rows(target) == 99  # 未被改动

    # 有 --force 时覆盖（备份是 3 行，覆盖后目标应为 3 行）
    assert restore_workbench.restore(backup_file, target, force=True) == 0
    assert _count_rows(target) == 3


def test_restore_rejects_corrupt_backup(tmp_path):
    backup_dir = tmp_path / "backups"
    backup_dir.mkdir()
    corrupt = backup_dir / "workbench-2026-12-09.db"
    corrupt.write_bytes(b"garbage")

    target = tmp_path / "target.db"
    assert restore_workbench.restore(corrupt, target) == 1
    assert not target.exists()
