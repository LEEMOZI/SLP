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

    monkeypatch.setattr(module.httpx, "AsyncClient", lambda **_: _Client())

    body = client.post("/api/help/chat", json={"question": "模型怎么配置？", "mode": "local"}).json()
    assert "模型配置" in body["answer"]
    assert body["mode"] == "本地模型"
    assert captured["model"]


def test_history_model_and_attachments_forwarded(client, monkeypatch):
    captured = {}

    class _Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None, timeout=None):
            captured["payload"] = json
            return _FakeResponse({"choices": [{"message": {"content": "收到"}}]})

    monkeypatch.setattr(module.httpx, "AsyncClient", lambda **_: _Client())

    body = client.post(
        "/api/help/chat",
        json={
            "question": "继续说明",
            "mode": "local",
            "model": "custom-model",
            "history": [
                {"role": "user", "content": "上一问"},
                {"role": "assistant", "content": "上一答"},
            ],
            "attachments": [{"name": "note.txt", "text": "附件正文"}],
        },
    ).json()

    assert body["model"] == "custom-model"
    messages = captured["payload"]["messages"]
    assert [item["role"] for item in messages] == ["system", "user", "assistant", "user"]
    assert "上一问" in messages[1]["content"]
    assert "上一答" in messages[2]["content"]
    assert "附件正文" in messages[3]["content"]


def test_agent_system_prompt_and_context_forwarded(client, monkeypatch):
    captured = {}

    class _Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None, timeout=None):
            captured["payload"] = json
            return _FakeResponse({"choices": [{"message": {"content": "收到"}}]})

    monkeypatch.setattr(module.httpx, "AsyncClient", lambda **_: _Client())

    body = client.post(
        "/api/help/chat",
        json={
            "question": "执行法规检索",
            "mode": "local",
            "system_prompt": "你是法规检索 Agent。",
            "context": "关联案件：测试案件",
        },
    ).json()

    assert body["answer"] == "收到"
    system_message = captured["payload"]["messages"][0]["content"]
    assert "法规检索 Agent" in system_message
    assert "测试案件" in system_message


def test_attachment_upload_extracts_text(client):
    response = client.post(
        "/api/help/attachments",
        files={"file": ("note.txt", b"hello attachment", "text/plain")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "note.txt"
    assert body["text"] == "hello attachment"


def test_attachment_upload_reports_unreadable_docx(client):
    response = client.post(
        "/api/help/attachments",
        files={
            "file": (
                "broken.docx",
                b"not a zip",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert response.status_code == 400
    assert "DOCX 读取失败" in response.json()["detail"]


def test_attachment_upload_notes_unsupported_type(client):
    response = client.post(
        "/api/help/attachments",
        files={"file": ("photo.png", b"\x89PNG", "image/png")},
    )
    assert response.status_code == 200
    assert "暂不支持" in response.json()["text"]


def test_attachment_upload_extracts_legacy_doc(client, monkeypatch):
    captured = {}

    class _Result:
        returncode = 0
        stdout = "合同正文".encode()
        stderr = b""

    def fake_run(command, **kwargs):
        captured["command"] = command
        captured["input"] = kwargs["input"]
        return _Result()

    monkeypatch.setattr(module.shutil, "which", lambda _name: "/usr/bin/textutil")
    monkeypatch.setattr(module.subprocess, "run", fake_run)

    response = client.post(
        "/api/help/attachments",
        files={"file": ("contract.doc", b"\xd0\xcf\x11\xe0legacy", "application/msword")},
    )
    assert response.status_code == 200
    assert response.json()["text"] == "合同正文"
    assert "-stdin" in captured["command"]
    assert captured["input"] == b"\xd0\xcf\x11\xe0legacy"


def test_model_failure_returns_503(client, monkeypatch):
    class _Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, *args, **kwargs):
            raise module.httpx.ConnectError("boom")

    monkeypatch.setattr(module.httpx, "AsyncClient", lambda **_: _Client())
    response = client.post("/api/help/chat", json={"question": "怎么用"})
    assert response.status_code == 503
    assert "模型不可用" in response.json()["detail"]
