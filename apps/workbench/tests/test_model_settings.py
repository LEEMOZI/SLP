"""模型配置：本地/云端双档案、选项卡模式、密钥遮蔽与连接测试"""

from __future__ import annotations

import json

import httpx
import pytest

from apps.workbench.backend import model_settings


@pytest.fixture(autouse=True)
def _isolate_config_file(tmp_path, monkeypatch):
    """避免测试写入用户真实的 ~/.slp-workbench/model_config.json。"""
    monkeypatch.setenv("SLP_MODEL_CONFIG_FILE", str(tmp_path / "model_config.json"))


def test_models_endpoint_returns_provider_and_configured(client, monkeypatch):
    class _Response:
        def raise_for_status(self):
            return None

        def json(self):
            return {"data": [{"id": "model-a"}, {"id": "model-b"}]}

    monkeypatch.setattr(model_settings.httpx, "get", lambda *args, **kwargs: _Response())
    body = client.get("/api/settings/model/models?mode=local").json()
    assert body["mode"] == "local"
    assert "model-a" in body["models"]
    assert "model-b" in body["models"]
    assert "qwen4-35b-a3b" in body["configured"]
    assert body["ok"] is False  # 配置的默认模型不在 provider 列表中

    remote = client.get("/api/settings/model/models?mode=remote").json()
    assert remote["mode"] == "cloud"


def test_defaults_have_both_profiles(client):
    body = client.get("/api/settings/model").json()
    assert body["mode"] == "local"
    assert body["local"]["base_url"] == "http://127.0.0.1:1235/v1"
    assert body["local"]["model"] == "qwen4-35b-a3b"
    assert body["cloud"]["base_url"].startswith("https://")
    assert body["cloud"]["api_key_set"] is False


def test_keys_are_masked(client):
    body = client.get("/api/settings/model").json()
    assert "api_key" not in body["local"]
    assert body["local"]["api_key_hint"].endswith("udio")


def test_save_local_does_not_touch_cloud(client):
    before = client.get("/api/settings/model").json()
    updated = client.put(
        "/api/settings/model",
        json={
            "local": {
                "base_url": "http://127.0.0.1:9999/v1",
                "model": "local-x",
                "quality_model": "local-q",
                "api_key": "secret-1234",
            }
        },
    ).json()
    assert updated["local"]["model"] == "local-x"
    assert updated["local"]["api_key_hint"].endswith("1234")
    assert updated["cloud"] == before["cloud"]


def test_switch_mode_persists(client):
    client.put(
        "/api/settings/model",
        json={"mode": "cloud", "cloud": {"api_key": "sk-test-cloud"}},
    )
    body = client.get("/api/settings/model").json()
    assert body["mode"] == "cloud"
    assert body["cloud"]["api_key_set"] is True


def test_blank_values_do_not_override(client):
    client.put("/api/settings/model", json={"local": {"model": "keep-me"}})
    body = client.put("/api/settings/model", json={"local": {"model": "   "}}).json()
    assert body["local"]["model"] == "keep-me"


def test_writes_shared_file_with_mode(client, tmp_path):
    client.put("/api/settings/model", json={"mode": "cloud"})
    path = tmp_path / "model_config.json"
    assert path.exists()
    data = json.loads(path.read_text(encoding="utf-8"))
    assert data["mode"] == "cloud"
    assert "local" in data and "cloud" in data


def test_legacy_flat_payload_is_local(client, tmp_path):
    legacy = {
        "base_url": "http://127.0.0.1:4321/v1",
        "model": "legacy-model",
        "quality_model": "legacy-quality",
        "api_key": "legacy",
        "timeout_s": 60,
    }
    (tmp_path / "model_config.json").write_text(json.dumps(legacy), encoding="utf-8")

    body = client.get("/api/settings/model").json()
    assert body["mode"] == "local"
    assert body["local"]["model"] == "legacy-model"


class _FakeResponse:
    def __init__(self, payload):
        self._payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self._payload


def test_connection_ok(client, monkeypatch):
    def fake_get(url, headers=None, timeout=None):
        return _FakeResponse({"data": [{"id": "qwen4-35b-a3b"}, {"id": "qwen/qwen3.8-27b"}]})

    monkeypatch.setattr(model_settings.httpx, "get", fake_get)
    body = client.post(
        "/api/settings/model/test",
        json={
            "mode": "local",
            "profile": {"model": "qwen4-35b-a3b", "quality_model": "qwen/qwen3.8-27b"},
        },
    ).json()
    assert body["ok"] is True


def test_connection_reports_missing_model(client, monkeypatch):
    def fake_get(url, headers=None, timeout=None):
        return _FakeResponse({"data": [{"id": "only-one"}]})

    monkeypatch.setattr(model_settings.httpx, "get", fake_get)
    body = client.post(
        "/api/settings/model/test",
        json={"mode": "cloud", "profile": {"model": "wanted", "quality_model": "only-one"}},
    ).json()
    assert body["ok"] is False
    assert "wanted" in body["missing"]


def test_connection_failure_is_reported(client, monkeypatch):
    def fake_get(url, headers=None, timeout=None):
        raise httpx.ConnectError("boom")

    monkeypatch.setattr(model_settings.httpx, "get", fake_get)
    body = client.post("/api/settings/model/test", json={"mode": "local"}).json()
    assert body["ok"] is False
    assert "连接失败" in body["message"]
