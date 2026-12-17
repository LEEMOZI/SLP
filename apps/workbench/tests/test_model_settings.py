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


def test_multiple_profiles_can_be_saved_switched_and_deleted(client, tmp_path):
    profiles = [
        {
            "id": "local-default",
            "name": "本地 A",
            "kind": "local",
            "base_url": "http://127.0.0.1:1235/v1",
            "model": "qwen-local",
            "quality_model": "",
            "timeout_s": 180,
        },
        {
            "id": "local-2",
            "name": "本地 B",
            "kind": "local",
            "base_url": "http://127.0.0.1:11434/v1",
            "model": "ollama-local",
            "quality_model": "",
            "timeout_s": 180,
        },
        {
            "id": "cloud-deepseek",
            "name": "DeepSeek",
            "kind": "cloud",
            "base_url": "https://api.deepseek.com/v1",
            "model": "deepseek-chat",
            "quality_model": "deepseek-reasoner",
            "timeout_s": 120,
            "api_key": "sk-deepseek-secret",
        },
    ]
    updated = client.put(
        "/api/settings/model",
        json={"profiles": profiles, "active_id": "cloud-deepseek"},
    ).json()
    assert updated["active_id"] == "cloud-deepseek"
    assert updated["mode"] == "cloud"
    assert [item["name"] for item in updated["profiles"]] == ["本地 A", "本地 B", "DeepSeek"]
    assert updated["cloud"]["api_key_set"] is True
    assert "api_key" not in updated["cloud"]
    shared = json.loads((tmp_path / "model_config.json").read_text(encoding="utf-8"))
    assert shared["mode"] == "cloud"
    assert shared["cloud"]["base_url"] == "https://api.deepseek.com/v1"

    # 更新名称时不提交 api_key，原密钥应保留
    renamed = [{key: value for key, value in item.items() if key != "api_key"} for item in profiles]
    renamed[2]["name"] = "DeepSeek 生产"
    kept = client.put("/api/settings/model", json={"profiles": renamed}).json()
    assert kept["active_id"] == "cloud-deepseek"
    assert kept["cloud"]["name"] == "DeepSeek 生产"
    assert kept["cloud"]["api_key_set"] is True

    removed = client.put(
        "/api/settings/model",
        json={"profiles": renamed[:2], "active_id": "local-2"},
    ).json()
    assert len(removed["profiles"]) == 2
    assert removed["active_id"] == "local-2"
    assert removed["mode"] == "local"
    assert removed["local"]["model"] == "ollama-local"


def test_connection_uses_profile_id_and_preserves_saved_key(client, monkeypatch):
    profiles = [
        {
            "id": "cloud-deepseek",
            "name": "DeepSeek",
            "kind": "cloud",
            "base_url": "https://api.deepseek.com/v1",
            "model": "deepseek-chat",
            "quality_model": "deepseek-reasoner",
            "api_key": "sk-deepseek-secret",
        }
    ]
    client.put("/api/settings/model", json={"profiles": profiles, "active_id": "cloud-deepseek"})
    seen: dict = {}

    def fake_get(url, headers=None, timeout=None):
        seen["url"] = url
        seen["headers"] = headers
        return _FakeResponse({"data": [{"id": "deepseek-chat"}, {"id": "deepseek-reasoner"}]})

    monkeypatch.setattr(model_settings.httpx, "get", fake_get)
    body = client.post(
        "/api/settings/model/test",
        json={"profile_id": "cloud-deepseek", "profile": {"model": "deepseek-chat"}},
    ).json()
    assert body["ok"] is True
    assert seen["url"] == "https://api.deepseek.com/v1/models"
    assert seen["headers"]["Authorization"] == "Bearer sk-deepseek-secret"


def test_config_write_failure_rolls_back(client, monkeypatch):
    before = client.get("/api/settings/model").json()

    def fail(*args):
        raise OSError("synthetic")

    monkeypatch.setattr(model_settings.os, "replace", fail)
    assert client.put("/api/settings/model", json={"mode": "cloud"}).status_code == 503
    assert client.get("/api/settings/model").json() == before
