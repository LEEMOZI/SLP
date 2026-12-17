"""存储设置：数据目录切换与本地/远程备份配置。"""

from __future__ import annotations

import json
import sqlite3
from datetime import date

import pytest

from apps.workbench.backend import storage_settings


def _create_sqlite_db(path):
    connection = sqlite3.connect(path)
    try:
        connection.execute("CREATE TABLE items (id INTEGER PRIMARY KEY)")
        connection.execute("INSERT INTO items DEFAULT VALUES")
        connection.commit()
    finally:
        connection.close()


@pytest.fixture(autouse=True)
def _isolate_config(tmp_path, monkeypatch):
    monkeypatch.setenv("SLP_STORAGE_CONFIG_FILE", str(tmp_path / "storage.json"))
    monkeypatch.delenv("SLP_WORKBENCH_DATA_DIR", raising=False)


def test_get_returns_runtime_dir_and_defaults(client, tmp_path):
    body = client.get("/api/settings/storage").json()
    assert body["data_dir"] == str(tmp_path)
    assert body["data_dir_next"] == str(storage_settings.DEFAULT_DATA_DIR)
    assert body["env_override"] is False
    assert body["backup"]["local_dir"] == str(storage_settings.DEFAULT_BACKUP_DIR)
    assert body["backup"]["remote_enabled"] is False


def test_update_backup_persists(client, tmp_path):
    local = tmp_path / "backups"
    remote = tmp_path / "nas"
    response = client.put(
        "/api/settings/storage/backup",
        json={
            "local_dir": str(local),
            "auto_enabled": True,
            "remote_enabled": True,
            "remote_kind": "nas",
            "remote_dir": str(remote),
        },
    )
    assert response.status_code == 200
    backup = response.json()["backup"]
    assert backup["local_dir"] == str(local)
    assert backup["auto_enabled"] is True
    assert backup["remote_enabled"] is True
    assert backup["remote_kind"] == "nas"
    assert backup["remote_dir"] == str(remote)

    body = client.get("/api/settings/storage").json()
    assert body["backup"] == backup
    stored = json.loads((tmp_path / "storage.json").read_text(encoding="utf-8"))
    assert stored["backup"]["remote_dir"] == str(remote)


def test_manual_backup_creates_snapshot(client, tmp_path):
    local = tmp_path / "backups"
    client.put(
        "/api/settings/storage/backup",
        json={"local_dir": str(local), "auto_enabled": False, "remote_enabled": False},
    )
    response = client.post("/api/settings/storage/backup-now")
    assert response.status_code == 200
    body = response.json()
    assert body["name"].startswith("workbench-")
    assert (local / body["name"]).exists()
    assert body["size_bytes"] > 0

    connection = sqlite3.connect(local / body["name"])
    try:
        assert connection.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    finally:
        connection.close()


def test_manual_backup_includes_agent_databases(client, tmp_path):
    _create_sqlite_db(tmp_path / "agent_runtime.db")
    _create_sqlite_db(tmp_path / "agent_checkpoints.db")
    local = tmp_path / "backups"
    client.put(
        "/api/settings/storage/backup",
        json={"local_dir": str(local), "auto_enabled": False, "remote_enabled": False},
    )
    response = client.post("/api/settings/storage/backup-now")
    assert response.status_code == 200
    body = response.json()
    today = date.today().isoformat()
    assert [item["kind"] for item in body["files"]] == [
        "workbench",
        "agent_runtime",
        "agent_checkpoints",
    ]
    for item in body["files"]:
        assert item["name"] == f"{item['kind']}-{today}.db"
        backup_file = local / item["name"]
        assert backup_file.exists()
        assert item["size_bytes"] == backup_file.stat().st_size
        connection = sqlite3.connect(backup_file)
        try:
            assert connection.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        finally:
            connection.close()
    assert body["name"] == f"workbench-{today}.db"
    assert body["size_bytes"] == body["files"][0]["size_bytes"]


def test_backup_failure_keeps_previous_same_day_backup(client, tmp_path, monkeypatch):
    local = tmp_path / "backups"
    local.mkdir()
    client.put(
        "/api/settings/storage/backup",
        json={"local_dir": str(local), "auto_enabled": False, "remote_enabled": False},
    )
    target = local / f"workbench-{date.today().isoformat()}.db"
    target.write_bytes(b"previous-backup")

    def fail_snapshot(source, destination):
        raise RuntimeError("disk full")

    monkeypatch.setattr(storage_settings, "_snapshot_database", fail_snapshot)
    with pytest.raises(RuntimeError):
        storage_settings.create_backup_now(tmp_path)

    assert target.read_bytes() == b"previous-backup"
    assert not list(local.glob("*.tmp"))


def test_auto_backup_runs_once_per_day(client, tmp_path):
    local = tmp_path / "backups"
    client.put(
        "/api/settings/storage/backup",
        json={"local_dir": str(local), "auto_enabled": True, "remote_enabled": False},
    )
    first = storage_settings.auto_backup_if_due(tmp_path)
    assert first is not None
    assert (local / first["name"]).exists()
    assert storage_settings.auto_backup_if_due(tmp_path) is None


def test_auto_backup_skips_when_disabled(client, tmp_path):
    local = tmp_path / "backups"
    client.put(
        "/api/settings/storage/backup",
        json={"local_dir": str(local), "auto_enabled": False, "remote_enabled": False},
    )
    assert storage_settings.auto_backup_if_due(tmp_path) is None


def test_backup_requires_remote_dir_when_enabled(client, tmp_path):
    response = client.put(
        "/api/settings/storage/backup",
        json={
            "local_dir": str(tmp_path / "backups"),
            "remote_enabled": True,
            "remote_kind": "cloud",
            "remote_dir": "",
        },
    )
    assert response.status_code == 400

    response = client.put(
        "/api/settings/storage/backup",
        json={"local_dir": "relative/backups"},
    )
    assert response.status_code == 400


def test_update_backup_rejects_backup_inside_data_dir(client, tmp_path):
    settings = storage_settings.load_settings()
    settings["data_dir"] = str(tmp_path)
    storage_settings.save_settings(settings)

    for candidate in (tmp_path, tmp_path / "backups", tmp_path / "files" / "backup"):
        response = client.put(
            "/api/settings/storage/backup",
            json={"local_dir": str(candidate), "auto_enabled": False, "remote_enabled": False},
        )
        assert response.status_code == 400
        assert "本地备份目录不能位于数据目录内" in response.json()["detail"]


def test_update_backup_rejects_remote_equal_data_dir(client, tmp_path):
    settings = storage_settings.load_settings()
    settings["data_dir"] = str(tmp_path)
    storage_settings.save_settings(settings)
    local = tmp_path.parent / f"{tmp_path.name}-backups"

    response = client.put(
        "/api/settings/storage/backup",
        json={
            "local_dir": str(local),
            "auto_enabled": False,
            "remote_enabled": True,
            "remote_kind": "nas",
            "remote_dir": str(tmp_path),
        },
    )
    assert response.status_code == 400
    assert "远程备份目录不能位于数据目录内" in response.json()["detail"]


def test_change_data_dir_copies_data(client, tmp_path):
    sample = tmp_path / "files" / "cases" / "sample.txt"
    sample.parent.mkdir(parents=True)
    sample.write_text("hello", encoding="utf-8")

    target = tmp_path.parent / f"{tmp_path.name}-new"
    response = client.put(
        "/api/settings/storage/data-dir",
        json={"path": str(target)},
    )
    assert response.status_code == 200
    result = response.json()
    assert result["restart_required"] is True
    assert result["copied"] is True
    assert result["data_dir"] == str(target)

    assert (target / "files" / "cases" / "sample.txt").read_text(encoding="utf-8") == "hello"
    connection = sqlite3.connect(target / "workbench.db")
    try:
        assert connection.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    finally:
        connection.close()

    stored = json.loads((tmp_path / "storage.json").read_text(encoding="utf-8"))
    assert stored["data_dir"] == str(target)

    body = client.get("/api/settings/storage").json()
    assert body["data_dir"] == str(tmp_path)
    assert body["data_dir_next"] == str(target)


def test_change_data_dir_rejects_foreign_non_empty_dir(client, tmp_path):
    target = tmp_path / "foreign"
    target.mkdir()
    (target / "notes.txt").write_text("keep", encoding="utf-8")

    response = client.put(
        "/api/settings/storage/data-dir",
        json={"path": str(target)},
    )
    assert response.status_code == 400


def test_change_data_dir_rejects_subdirectory(client, tmp_path):
    target = tmp_path / "nested"
    response = client.put(
        "/api/settings/storage/data-dir",
        json={"path": str(target)},
    )
    assert response.status_code == 400


def test_env_override_blocks_data_dir_change(client, tmp_path, monkeypatch):
    monkeypatch.setenv("SLP_WORKBENCH_DATA_DIR", str(tmp_path / "from-env"))
    body = client.get("/api/settings/storage").json()
    assert body["env_override"] is True

    response = client.put(
        "/api/settings/storage/data-dir",
        json={"path": str(tmp_path.parent / f"{tmp_path.name}-env-new")},
    )
    assert response.status_code == 400


def test_generation_roundtrip_and_tamper(tmp_path):
    from pathlib import Path

    local = tmp_path / "local"
    remote = tmp_path / "nas"
    remote.mkdir()
    data = tmp_path / "source"
    (data / "files/cases").mkdir(parents=True)
    (data / "files/cases/example").write_bytes(b"sample")
    for _, filename in storage_settings.BACKUP_SOURCES:
        _create_sqlite_db(data / filename)
    config = storage_settings.default_settings()
    config["backup"].update(local_dir=str(local), remote_dir=str(remote), remote_enabled=True)
    result = storage_settings.create_backup_now(data, config)
    folder = remote / Path(result["generation"]).name
    restored = tmp_path / "restored"
    storage_settings.restore_generation(folder, restored)
    assert len(list(restored.glob("*.db"))) == 3
    assert (restored / "files/cases/example").read_bytes() == b"sample"
    with pytest.raises(ValueError):
        storage_settings.restore_generation(folder, restored)
    (folder / "files/cases/example").write_bytes(b"changed")
    with pytest.raises(ValueError):
        storage_settings.restore_generation(folder, tmp_path / "damaged")
    assert not (tmp_path / "damaged").exists()


def test_remote_reconnect_and_corrupt_generation(tmp_path, monkeypatch):
    from pathlib import Path

    data = tmp_path / "source"
    data.mkdir()
    _create_sqlite_db(data / "workbench.db")
    nas = tmp_path / "nas"
    settings = storage_settings.default_settings()
    settings["backup"].update(
        auto_enabled=True, local_dir=str(tmp_path / "local"), remote_enabled=True, remote_dir=str(nas)
    )
    monkeypatch.setattr(storage_settings, "load_settings", lambda: settings)
    first = storage_settings.auto_backup_if_due(data)
    assert first["remote_error"]
    nas.mkdir()
    storage_settings.auto_backup_if_due(data)
    original = nas / Path(first["generation"]).name
    storage_settings.verify_generation(original)
    (original / "workbench.db").write_bytes(b"damaged")
    second = storage_settings.auto_backup_if_due(data)
    assert second["generation"] != first["generation"]
    storage_settings.verify_generation(nas / Path(second["generation"]).name)
    assert (original / "workbench.db").read_bytes() == b"damaged"
