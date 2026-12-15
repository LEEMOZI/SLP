import json

import httpx
from fastapi.testclient import TestClient

from apps.capability_adapter.app import create_app
from apps.capability_adapter.structured import StructuredGenerator
from apps.capability_adapter.summarizer import SummarySettings

SETTINGS = SummarySettings(
    provider="openai-compatible",
    openai_base_url="https://model.example/v1",
    openai_model="configured-model",
    openai_api_key="secret-key",
)

PAYLOAD = {
    "task": "contract_review.analyze",
    "messages": [
        {"role": "system", "content": "你是合同审查律师。"},
        {"role": "user", "content": "请审查合同。"},
    ],
    "json_schema": {"type": "object", "properties": {"summary": {"type": "string"}}},
    "mode": "prompt",
    "model_role": "default",
    "max_tokens": 2000,
    "temperature": 0.1,
}


def _client(handler):
    generator = StructuredGenerator(SETTINGS, transport=httpx.MockTransport(handler))
    return TestClient(create_app(structured_generator=generator))


def test_prompt_mode_injects_schema_and_extracts_fenced_json():
    calls = []

    def handler(request):
        calls.append(json.loads(request.content))
        return httpx.Response(
            200,
            json={
                "model": "actual-model",
                "choices": [{"message": {"content": '```json\n{"summary": "ok"}\n```'}}],
            },
        )

    response = _client(handler).post("/v1/agent/structured", json=PAYLOAD)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["data"] == {"summary": "ok"}
    assert body["mode"] == "prompt"
    assert body["actual_model"] == "actual-model"
    assert "JSON Schema" in calls[0]["messages"][0]["content"]
    assert "response_format" not in calls[0]


def test_json_schema_mode_sends_response_format():
    calls = []

    def handler(request):
        calls.append(json.loads(request.content))
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": '{"summary": "ok"}'}}]},
        )

    response = _client(handler).post(
        "/v1/agent/structured",
        json={**PAYLOAD, "mode": "json_schema"},
    )

    assert response.status_code == 200, response.text
    assert response.json()["mode"] == "json_schema"
    response_format = calls[0]["response_format"]
    assert response_format["type"] == "json_schema"
    assert response_format["json_schema"]["schema"]["type"] == "object"


def test_invalid_json_returns_structured_error_without_echoing_model_text():
    def handler(_request):
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "这不是 JSON，且包含 secret-key"}}]},
        )

    response = _client(handler).post("/v1/agent/structured", json=PAYLOAD)

    assert response.status_code == 502
    detail = response.json()["detail"]
    assert detail["code"] == "structured_invalid_json"
    assert "secret-key" not in response.text


def test_model_connection_failure_returns_service_unavailable():
    def handler(_request):
        raise httpx.ConnectError("model offline")

    response = _client(handler).post("/v1/agent/structured", json=PAYLOAD)

    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "structured_model_unavailable"


def test_auto_mode_falls_back_when_schema_mode_returns_non_json():
    calls = []

    def handler(_request):
        calls.append(1)
        if len(calls) == 1:
            return httpx.Response(
                200,
                json={"choices": [{"message": {"content": "这不是 JSON"}}]},
            )
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": '{"summary": "fallback"}'}}]},
        )

    response = _client(handler).post("/v1/agent/structured", json={**PAYLOAD, "mode": "auto"})

    assert response.status_code == 200, response.text
    assert response.json()["mode"] == "json_object"
    assert len(calls) == 2


def test_auto_mode_falls_back_when_server_rejects_json_schema():
    calls = []

    def handler(request):
        calls.append(json.loads(request.content))
        if len(calls) == 1:
            return httpx.Response(400, json={"error": "response_format unsupported"})
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": '{"summary": "fallback"}'}}]},
        )

    response = _client(handler).post(
        "/v1/agent/structured",
        json={**PAYLOAD, "mode": "auto"},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["data"] == {"summary": "fallback"}
    assert body["mode"] == "json_object"
    assert len(calls) == 2


def test_local_model_disables_reasoning_for_structured_output():
    calls = []

    def handler(request):
        calls.append(json.loads(request.content))
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": '{"summary": "ok"}'}}]},
        )

    local_settings = SummarySettings(
        provider="openai-compatible",
        openai_base_url="http://127.0.0.1:1235/v1",
        openai_model="qwen4-35b-a3b",
        openai_api_key="lm-studio",
    )
    generator = StructuredGenerator(local_settings, transport=httpx.MockTransport(handler))
    response = TestClient(create_app(structured_generator=generator)).post(
        "/v1/agent/structured",
        json=PAYLOAD,
    )

    assert response.status_code == 200, response.text
    assert calls[0]["reasoning_effort"] == "none"
