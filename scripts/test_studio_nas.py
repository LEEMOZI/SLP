"""Offline safety checks for the Studio backup job."""

import json
from pathlib import Path

import pytest
import studio_nas as nas


@pytest.fixture
def config(tmp_path, monkeypatch):
    mount = tmp_path / "share"
    repo = mount / "SLP"
    repo.mkdir(parents=True)
    (repo / "config").write_bytes(b"fixture")
    conf = {
        "mount": str(mount),
        "repository": str(repo),
        "share": "@fixture/nas",
        "fingerprint": nas.digest(repo / "config"),
    }
    monkeypatch.setattr(
        nas.subprocess, "check_output", lambda *a, **kw: f"//user@fixture/nas on {mount} (smbfs, nodev)"
    )
    monkeypatch.setattr(nas, "BASE", tmp_path)
    (tmp_path / "config.json").write_text(json.dumps(conf))
    return conf


def test_share_must_be_the_expected_smb_mount(config, monkeypatch):
    nas.mount_check(config)
    monkeypatch.setattr(nas.subprocess, "check_output", lambda *a, **kw: "")
    with pytest.raises(RuntimeError, match="mount absent"):
        nas.mount_check(config)


def test_repository_fingerprint_required(config):
    (Path(config["repository"]) / "config").write_bytes(b"different repository")
    with pytest.raises(RuntimeError, match="mismatch"):
        nas.mount_check(config)


def test_no_local_fallback_via_link(config, tmp_path):
    link = Path(config["mount"]) / "other"
    link.symlink_to(tmp_path)
    with pytest.raises(RuntimeError, match="path"):
        nas.mount_check({**config, "repository": str(link)})


def test_restore_will_not_overwrite_existing_directory(config, tmp_path, monkeypatch):
    monkeypatch.setattr(nas.sys, "argv", ["job", "restore", str(tmp_path)])
    with pytest.raises(FileExistsError):
        nas.main()


def test_failed_backup_retries_then_skips_after_success(config, tmp_path, monkeypatch):
    monkeypatch.setattr(nas.sys, "argv", ["job", "daily"])
    monkeypatch.setattr(nas, "stage", lambda tmp: tmp / "snapshot")
    results = iter([False, True])

    def attempt(*args, **kwargs):
        if not next(results):
            raise RuntimeError("disconnected")

    monkeypatch.setattr(nas, "run_restic", attempt)
    with pytest.raises(RuntimeError, match="disconnected"):
        nas.main()
    assert not (tmp_path / "last-success").exists()
    nas.main()
    nas.main()
    assert (tmp_path / "last-success").exists()
