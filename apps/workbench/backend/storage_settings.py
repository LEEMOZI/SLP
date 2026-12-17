"""存储设置：数据目录与备份目标。

配置写在 ``~/.slp-workbench/storage.json``（数据目录之外），
这样切换数据目录后仍能在启动时读取到新路径。
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sqlite3
import tempfile
import uuid
from contextlib import closing, ExitStack
from datetime import date
from pathlib import Path

DEFAULT_DATA_DIR = Path.home() / ".slp-workbench" / "dev"
DEFAULT_BACKUP_DIR = Path.home() / ".slp-workbench" / "backups"
REMOTE_KINDS = {"nas", "cloud", "other"}
BACKUP_SOURCES = (
    ("workbench", "workbench.db"),
    ("agent_runtime", "agent_runtime.db"),
    ("agent_checkpoints", "agent_checkpoints.db"),
)


def config_path() -> Path:
    return Path(os.getenv("SLP_STORAGE_CONFIG_FILE", "~/.slp-workbench/storage.json")).expanduser()


def default_settings() -> dict:
    return {
        "data_dir": str(DEFAULT_DATA_DIR),
        "backup": {
            "local_dir": str(DEFAULT_BACKUP_DIR),
            "auto_enabled": False,
            "remote_enabled": False,
            "remote_kind": "nas",
            "remote_dir": "",
        },
    }


def load_settings() -> dict:
    data = default_settings()
    try:
        stored = json.loads(config_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return data
    if not isinstance(stored, dict):
        return data

    data_dir = stored.get("data_dir")
    if isinstance(data_dir, str) and data_dir.strip():
        data["data_dir"] = data_dir

    backup = stored.get("backup")
    if isinstance(backup, dict):
        if isinstance(backup.get("local_dir"), str) and backup["local_dir"].strip():
            data["backup"]["local_dir"] = backup["local_dir"]
        data["backup"]["auto_enabled"] = bool(backup.get("auto_enabled", False))
        data["backup"]["remote_enabled"] = bool(backup.get("remote_enabled", False))
        if backup.get("remote_kind") in REMOTE_KINDS:
            data["backup"]["remote_kind"] = backup["remote_kind"]
        if isinstance(backup.get("remote_dir"), str):
            data["backup"]["remote_dir"] = backup["remote_dir"]
    return data


def save_settings(settings: dict) -> None:
    path = config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        "w",
        dir=path.parent,
        prefix=".storage-",
        suffix=".json",
        delete=False,
        encoding="utf-8",
    ) as handle:
        json.dump(settings, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
        temp_path = Path(handle.name)
    os.replace(temp_path, path)
    os.chmod(path, 0o600)


def resolve_data_dir() -> Path:
    if env := os.getenv("SLP_WORKBENCH_DATA_DIR"):
        return Path(env).expanduser()
    return Path(load_settings()["data_dir"]).expanduser()


def backup_local_dir() -> Path:
    return Path(load_settings()["backup"]["local_dir"]).expanduser()


def _ensure_directory(raw: str, label: str) -> Path:
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError(f"{label}不能为空")
    path = Path(raw).expanduser()
    if not path.is_absolute():
        raise ValueError(f"{label}必须是绝对路径")
    try:
        path.mkdir(parents=True, exist_ok=True)
    except OSError as error:
        raise ValueError(f"无法创建{label}：{error}") from error
    if not os.access(path, os.W_OK):
        raise ValueError(f"{label}不可写：{path}")
    return path.resolve()


def _reject_inside_data_dir(path: Path, data_dir: Path, label: str) -> None:
    resolved = path.expanduser().resolve()
    if resolved == data_dir or resolved.is_relative_to(data_dir):
        raise ValueError(f"{label}不能位于数据目录内")


def update_backup(payload: dict) -> dict:
    settings = load_settings()
    data_dir = resolve_data_dir().resolve()
    current = settings["backup"]

    local_raw = payload.get("local_dir", current["local_dir"])
    local_candidate = Path(str(local_raw)).expanduser()
    if local_candidate.is_absolute():
        _reject_inside_data_dir(local_candidate, data_dir, "本地备份目录")
    local_dir = _ensure_directory(str(local_raw), "本地备份目录")
    auto_enabled = bool(payload.get("auto_enabled", current["auto_enabled"]))

    remote_enabled = bool(payload.get("remote_enabled", current["remote_enabled"]))
    remote_kind = str(payload.get("remote_kind", current["remote_kind"]))
    if remote_kind not in REMOTE_KINDS:
        raise ValueError("远程设备类型无效")

    remote_raw = str(payload.get("remote_dir", current["remote_dir"]) or "").strip()
    if remote_raw:
        remote_candidate = Path(remote_raw).expanduser()
        if remote_candidate.is_absolute():
            _reject_inside_data_dir(remote_candidate, data_dir, "远程备份目录")
    if remote_enabled:
        if not remote_raw:
            raise ValueError("启用远程备份时请选择远程目录")
        remote_raw = str(_ensure_directory(remote_raw, "远程备份目录"))

    settings["backup"] = {
        "local_dir": str(local_dir),
        "auto_enabled": auto_enabled,
        "remote_enabled": remote_enabled,
        "remote_kind": remote_kind,
        "remote_dir": remote_raw,
    }
    save_settings(settings)
    return settings["backup"]


def _snapshot_database(source: Path, target: Path) -> None:
    temp_target = target.with_name(f".{uuid.uuid4().hex}.tmp")
    if temp_target.exists():
        temp_target.unlink()
    try:
        connection = sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)
        try:
            connection.execute("VACUUM INTO ?", (str(temp_target),))
        finally:
            connection.close()
        os.replace(temp_target, target)
    except Exception:
        if temp_target.exists():
            temp_target.unlink()
        raise


def _hashes(root: Path) -> dict[str, str]:
    result = {}
    for entry in root.rglob("*"):
        if entry.is_symlink():
            raise ValueError("备份不允许符号链接")
        if entry.is_file() and entry != root / "manifest.json":
            with entry.open("rb") as stream:
                result[entry.relative_to(root).as_posix()] = hashlib.file_digest(stream, "sha256").hexdigest()
    return result


def verify_generation(root: Path) -> None:
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    files = _hashes(root)
    if (
        not isinstance(manifest, dict)
        or manifest.get("schema") != 1
        or "workbench.db" not in files
        or manifest.get("files") != files
    ):
        raise ValueError("备份清单或文件校验失败")
    for _, filename in BACKUP_SOURCES:
        if filename in files:
            uri = (root / filename).resolve().as_uri() + "?immutable=1"
            with closing(sqlite3.connect(uri, uri=True)) as db:
                if (
                    db.execute("pragma integrity_check").fetchone()[0] != "ok"
                    or db.execute("pragma foreign_key_check").fetchone()
                ):
                    raise ValueError(f"{filename} 数据库完整性校验失败")


def _stage_generation(data: Path, folder: Path, name: str) -> Path:
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        staging = Path(temp) / "snapshot"
        staging.mkdir(mode=0o700)
        with ExitStack() as locks:
            for _, filename in BACKUP_SOURCES:
                source = data / filename
                if source.is_file():
                    db = locks.enter_context(closing(sqlite3.connect(source.resolve().as_uri() + "?mode=rw", uri=True)))
                    db.execute("BEGIN IMMEDIATE")
                    _snapshot_database(source, staging / filename)
            files = data / "files"
            if files.is_symlink():
                raise ValueError("材料目录为符号链接，需独立迁移")
            if files.is_dir():
                shutil.copytree(files, staging / "files", symlinks=True)
        manifest = {"schema": 1, "files": _hashes(staging)}
        (staging / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
        verify_generation(staging)
        staging.rename(folder / name)
    return folder / name


def _copy_generation(source: Path, destination: Path) -> None:
    with tempfile.TemporaryDirectory(dir=destination.parent) as temp:
        staging = Path(temp) / "snapshot"
        shutil.copytree(source, staging, symlinks=True)
        verify_generation(staging)
        if (source / "manifest.json").read_bytes() != (staging / "manifest.json").read_bytes():
            raise ValueError("复制后清单不一致")
        staging.rename(destination)


def restore_generation(source: Path, destination: Path) -> None:
    """只恢复到未使用的同级新目录，调用方检查后再切换。"""
    if destination.exists() or destination.is_symlink() or source.resolve() in destination.resolve().parents:
        raise ValueError("请选择全新的恢复目录")
    verify_generation(source)
    _copy_generation(source, destination)


def _daily_copy(source: Path, target: Path) -> None:
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        staging = Path(temp) / target.name
        shutil.copy2(source, staging)
        os.replace(staging, target)


def create_backup_now(data_dir: str | Path, settings: dict | None = None) -> dict:
    settings = settings or load_settings()
    backup = settings["backup"]
    data_path = Path(data_dir).expanduser()
    database = data_path / "workbench.db"
    if not database.exists():
        raise ValueError("数据库不存在，无法备份")

    local_dir = Path(backup["local_dir"]).expanduser()
    local_dir.mkdir(parents=True, exist_ok=True)
    today = date.today().isoformat()
    generation = _stage_generation(data_path, local_dir, f"slp-{today}-{uuid.uuid4().hex}")
    targets: list[tuple[str, Path]] = []
    files: list[dict] = []
    for kind, filename in BACKUP_SOURCES:
        source = generation / filename
        if kind != "workbench" and not source.exists():
            continue
        target = local_dir / f"{source.stem}-{today}.db"
        _daily_copy(source, target)
        targets.append((kind, target))
        files.append({"kind": kind, "name": target.name, "size_bytes": target.stat().st_size})

    main_target = targets[0][1]
    remote_path = ""
    remote_error = ""
    if backup["remote_enabled"] and backup["remote_dir"]:
        remote_dir = Path(backup["remote_dir"]).expanduser()
        if not remote_dir.is_dir():
            remote_error = "远程目录不存在或未挂载"
        elif not os.access(remote_dir, os.W_OK):
            remote_error = "远程目录不可写"
        else:
            try:
                _copy_generation(generation, remote_dir / generation.name)
                for kind, target in targets:
                    _daily_copy(generation / f"{kind}.db", remote_dir / target.name)
                remote_path = str(remote_dir / main_target.name)
            except (OSError, ValueError, sqlite3.Error) as error:
                remote_error = f"远程复制失败：{error}"

    return {
        "generation": str(generation),
        "name": main_target.name,
        "file": str(main_target),
        "size_bytes": main_target.stat().st_size,
        "remote": remote_path,
        "remote_error": remote_error,
        "files": files,
    }


def auto_backup_if_due(data_dir: str | Path) -> dict | None:
    settings = load_settings()
    backup = settings["backup"]
    if not backup["auto_enabled"]:
        return None
    data_path = Path(data_dir).expanduser()
    local_dir = Path(backup["local_dir"]).expanduser()
    today = date.today().isoformat()
    existing_sources = [data_path / filename for _, filename in BACKUP_SOURCES if (data_path / filename).exists()]
    if existing_sources and all((local_dir / f"{source.stem}-{today}.db").exists() for source in existing_sources):
        candidates = sorted(
            local_dir.glob(f"slp-{today}-*/manifest.json"), key=lambda entry: entry.stat().st_mtime_ns, reverse=True
        )
        if candidates:
            source = candidates[0].parent
            try:
                verify_generation(source)
            except (ValueError, OSError, sqlite3.Error):
                return create_backup_now(data_dir, settings)
            if not backup["remote_enabled"] or not backup["remote_dir"]:
                return None
            remote = Path(backup["remote_dir"]).expanduser()
            if not remote.is_dir():
                return None
            dest = remote / source.name
            if not dest.exists():
                _copy_generation(source, dest)
            else:
                try:
                    verify_generation(dest)
                    if (source / "manifest.json").read_bytes() != (dest / "manifest.json").read_bytes():
                        raise ValueError("远程代次与本地不一致")
                except (ValueError, OSError, sqlite3.Error):
                    return create_backup_now(data_dir, settings)
            return None
    return create_backup_now(data_dir, settings)


def _copy_data_dir(source: Path, target: Path) -> None:
    for entry in source.iterdir():
        if any(entry.name in {name, name + "-wal", name + "-shm", name + "-journal"} for _, name in BACKUP_SOURCES):
            continue
        destination = target / entry.name
        if entry.is_dir():
            shutil.copytree(entry, destination, dirs_exist_ok=True)
        elif entry.is_file():
            shutil.copy2(entry, destination)

    for _, name in BACKUP_SOURCES:
        if (source / name).exists():
            _snapshot_database(source / name, target / name)


def change_data_dir(current_dir: str | Path, raw_path: str | None) -> dict:
    if os.getenv("SLP_WORKBENCH_DATA_DIR"):
        raise ValueError("当前数据目录由 SLP_WORKBENCH_DATA_DIR 环境变量指定，无法在界面更改")
    if not isinstance(raw_path, str) or not raw_path.strip():
        raise ValueError("请选择数据目录")

    current = Path(current_dir).expanduser().resolve()
    target = _ensure_directory(raw_path, "数据目录")
    if target == current:
        return {"data_dir": str(target), "restart_required": False, "copied": False}
    if current in target.parents or target in current.parents:
        raise ValueError("新数据目录不能与当前数据目录互相包含")

    existing = list(target.iterdir())
    if existing and not (target / "workbench.db").exists():
        raise ValueError("目标目录不为空，且不是有效的 SLP 数据目录")

    copied = False
    if not existing:
        _copy_data_dir(current, target)
        copied = True

    settings = load_settings()
    settings["data_dir"] = str(target)
    save_settings(settings)
    return {"data_dir": str(target), "restart_required": True, "copied": copied}
