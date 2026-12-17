"""Studio private snapshot service. Never fall back to writing to an unmounted share."""

import datetime
import hashlib
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
from contextlib import closing
from pathlib import Path

from filelock import FileLock

BASE = Path(__file__).resolve().parent
HOME = Path.home()
APP = HOME / ".slp-workbench"
ROOT = HOME / "Documents/1-SLP"
LAW = ROOT / "MCP/law-search"
os.umask(0o077)


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def mount_check(conf):
    mount = Path(conf["mount"])
    paths = subprocess.check_output(["/sbin/mount"], text=True).splitlines()
    if not any(conf["share"] + " on " + str(mount) + " (smbfs," in line for line in paths):
        raise RuntimeError("Expected SMB mount absent")
    repo = Path(conf["repository"])
    if (
        not repo.resolve().is_relative_to(mount.resolve())
        or not repo.is_dir()
        or repo.stat().st_dev != mount.stat().st_dev
    ):
        raise RuntimeError("Unexpected repository path")
    if digest(repo / "config") != conf["fingerprint"]:
        raise RuntimeError("Repository configuration mismatch")


def run_restic(conf, *args, folder=None):
    mount_check(conf)
    env = {
        "HOME": str(HOME),
        "PATH": "/usr/bin:/bin",
        "RESTIC_PASSWORD_FILE": str(BASE / "recovery.key"),
        "RESTIC_REPOSITORY": conf["repository"],
        "GOMAXPROCS": "4",
    }
    subprocess.run([conf["restic"], *args], cwd=folder, env=env, check=True)


def copy(source, dest):
    if source.is_symlink():
        raise ValueError("Refusing to omit linked root")
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["/usr/bin/ditto", source, dest], check=True)


def index_snapshot(target):
    source = LAW / "chroma"
    with (
        FileLock(str(LAW / ".lawsearch_chroma.lock"), timeout=30),
        closing(sqlite3.connect((source / "chroma.sqlite3").as_uri() + "?mode=rw", uri=True, timeout=10)) as db,
    ):
        db.execute("BEGIN IMMEDIATE")
        if db.execute("pragma journal_mode").fetchone()[0] != "delete" or any(source.glob("chroma.sqlite3-*")):
            raise RuntimeError("Index not quiescent")
        subprocess.run(["/bin/cp", "-cR", source, target], check=True)


def stage(tmp):
    import storage_settings as storage

    data = Path(storage.resolve_data_dir())
    out = tmp / "snapshot"
    out.mkdir(mode=0o700)
    storage._stage_generation(data, out, "business")
    for item in APP.glob("*.json"):
        copy(item, out / "settings" / item.name)
    for item in data.glob("*.token"):
        copy(item, out / "credentials" / item.name)
    for name in ("incoming", "model_usage.jsonl"):
        if (data / name).exists():
            copy(data / name, out / "additional" / name)
    copy(HOME / ".slp/tokens", out / "credentials/mcp")
    copy(HOME / "Library/Application Support/SLP Server", out / "server")
    for p in (HOME / "Library/LaunchAgents").glob("*.plist"):
        if p.name.startswith(("com.slp", "com.law", "com.judgment")):
            copy(p, out / "agents" / p.name)
    copy(LAW / "server.py", out / "law/server.py")
    copy(LAW / "core", out / "law/core")
    for item in LAW.glob("*.json"):
        copy(item, out / "law" / item.name)
    index_snapshot(out / "law/chroma")
    for filename in ("studio_nas.py", "storage_settings.py", "config.json"):
        copy(BASE / filename, out / "backup-tools" / filename)
    entries = {str(p.relative_to(out)): digest(p) for p in out.rglob("*") if p.is_file() and not p.is_symlink()}
    (out / "sha256.json").write_text(json.dumps(entries, ensure_ascii=False, sort_keys=True))
    return out


def verify(out):
    import storage_settings as storage

    storage.verify_generation(out / "business")
    expected = json.loads((out / "sha256.json").read_text())
    for name, value in expected.items():
        path = out / name
        if not path.resolve().is_relative_to(out.resolve()) or path.is_symlink() or digest(path) != value:
            raise RuntimeError("Invalid restored file")
    with closing(sqlite3.connect((out / "law/chroma/chroma.sqlite3").as_uri() + "?immutable=1", uri=True)) as db:
        if (
            db.execute("pragma integrity_check").fetchall() != [("ok",)]
            or db.execute("pragma foreign_key_check").fetchone()
        ):
            raise RuntimeError("Restored index failed integrity check")
        for term in ("买卖合同", "违约责任", "民法典"):
            if not db.execute(
                "select rowid from embedding_fulltext_search where embedding_fulltext_search match ? limit 1", (term,)
            ).fetchone():
                raise RuntimeError("Restored full text search failed")
    print("Restore verified", len(expected), "files", flush=True)


def main():
    conf = json.loads((BASE / "config.json").read_text())
    stamp = BASE / "last-success"
    today = datetime.date.today().isoformat()
    with FileLock(str(BASE / "backup.lock"), timeout=1):
        if sys.argv[1] == "restore":
            dest = Path(sys.argv[2]).absolute()
            dest.mkdir(mode=0o700, exist_ok=False)
            run_restic(conf, "restore", "latest", "--tag", "slp-studio", "--target", str(dest), "--verify")
            verify(dest / "snapshot")
            return
        if sys.argv[1] == "check":
            run_restic(conf, "check")
            return
        if sys.argv[1] not in ("backup", "daily"):
            raise ValueError("Invalid mode")
        if sys.argv[1] == "daily" and stamp.exists() and stamp.read_text() == today:
            return
        mount_check(conf)
        with tempfile.TemporaryDirectory(dir=BASE) as folder:
            out = stage(Path(folder))
            run_restic(conf, "backup", "--tag", "slp-studio", "--group-by", "host,tags", out.name, folder=folder)
        stamp.write_text(today)
        print(today, "backup complete", flush=True)


if __name__ == "__main__":
    main()
