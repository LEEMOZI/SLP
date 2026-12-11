"""本地模型配置：读取默认、保存、密钥遮蔽与连接测试"""

from __future__ import annotations

import httpx

from apps.workbench.backend import model_settings


def test_defaults(client):
    body = client.get("/api/settings/model").json()
    assert body["base_url"] == "http://127.0.0.1:1235/v1"
    assert body["model"] == "qwen4-35b-a3b"
    assert body["quality_model"] == "qwen/qwen3.8-27b"
    assert body["api_key_set"] is True
    # 不能回传明文
    assert "api_key" not in body
    assert body["api_key_hint"].endswith("odel")


def test_save_persists_and_masks(client):
    updated = client.put(
        "/api/settings/model",
        json={
            "base_url": "http://127.0.0.1:9999/v1",
            "model": "custom-model",
            "quality_model": "custom-quality",
            "api_key": "secret-key-1234",
        },
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["base_url"] == "http://127.0.0.1:9999/v1"
    assert body["model"] == "custom-model"
    assert body["api_key_hint"].endswith("1234")
    assert "api_key" not in body

    again = client.get("/api/settings/model").json()
    assert again["model"] == "custom-model"


def test_save_ignores_blank_fields(client):
    client.put(
        "/api/settings/model",
        json={"base_url": "http://127.0.0.1:7777/v1", "model": "m1", "quality_model": "q1"},
    )
    body = client.put("/api/settings/model", json={"model": "   "}).json()
    # 空白字段不应覆盖既有值
    assert body["base_url"] == "http://127.0.0.1:7777/v1"
    assert body["model"] == "m1"


class _FakeResponse:
    def __init__(self, payload):
        self._payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self._payload


def test_connection_ok(client, monkeypatch):
    def fake_get(url, headers=None, timeout=None):
        assert url.endswith("/models")
        return _FakeResponse({"data": [{"id": "qwen4-35b-a3b"}, {"id": "qwen/qwen3.8-27b"}]})

    monkeypatch.setattr(model_settings.httpx, "get", fake_get)
    body = client.post(
        "/api/settings/model/test",
        json={"base_url": "http://127.0.0.1:1235/v1", "model": "qwen4-35b-a3b", "quality_model": "qwen/qwen3.8-27b"},
    ).json()
    assert body["ok"] is True
    assert len(body["models"]) == 2


def test_connection_reports_missing_model(client, monkeypatch):
    def fake_get(url, headers=None, timeout=None):
        return _FakeResponse({"data": [{"id": "only-one"}]})

    monkeypatch.setattr(model_settings.httpx, "get", fake_get)
    body = client.post(
        "/api/settings/model/test",
        json={"base_url": "http://127.0.0.1:1235/v1", "model": "wanted", "quality_model": "only-one"},
    ).json()
    assert body["ok"] is False
    assert "wanted" in body["missing"]


def test_connection_failure_is_reported(client, monkeypatch):
    def fake_get(url, headers=None, timeout=None):
        raise httpx.ConnectError("boom")

    monkeypatch.setattr(model_settings.httpx, "get", fake_get)
    body = client.post(
        "/api/settings/model/test",
        json={"base_url": "http://127.0.0.1:1235/v1", "model": "m", "quality_model": "q"},
    ).json()
    assert body["ok"] is False
    assert "连接失败" in body["message"]
