"""帮助咨询：模型选择、参数校验与错误处理"""

from __future__ import annotations

from apps.workbench.backend import help_assistant as module


class _FakeResponse:
    def __init__(self, payload):
        self._payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self._payload


def test_empty_question_rejected(client):
    assert client.post("/api/help/chat", json={"question": "  "}).status_code == 422


def test_invalid_mode_rejected(client):
    assert client.post("/api/help/chat", json={"question": "怎么用", "mode": "x"}).status_code == 422


def test_answers_with_selected_model(client, monkeypatch):
    captured = {}

    class _Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None, timeout=None):
            captured["url"] = url
            captured["model"] = json["model"]
            return _FakeResponse({"choices": [{"message": {"content": "在设置 → 模型配置里填写地址。"}}]})

    monkeypatch.setattr(module.httpx, "AsyncClient", lambda: _Client())

    body = client.post("/api/help/chat", json={"question": "模型怎么配置？", "mode": "local"}).json()
    assert "模型配置" in body["answer"]
    assert body["mode"] == "本地模型"
    assert captured["model"]


def test_model_failure_returns_503(client, monkeypatch):
    class _Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, *args, **kwargs):
            raise module.httpx.ConnectError("boom")

    monkeypatch.setattr(module.httpx, "AsyncClient", lambda: _Client())
    response = client.post("/api/help/chat", json={"question": "怎么用"})
    assert response.status_code == 503
    assert "模型不可用" in response.json()["detail"]
