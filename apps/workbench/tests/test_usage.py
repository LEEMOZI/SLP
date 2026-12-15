"""模型用量日志与 /api/usage 统计接口测试。"""

from __future__ import annotations

from apps.workbench.backend.usage import append_usage_event, load_usage_events, summarize_usage


def test_append_and_summarize_usage(tmp_path, monkeypatch):
    log_path = tmp_path / "model_usage.jsonl"
    monkeypatch.setenv("SLP_USAGE_LOG_FILE", str(log_path))
    append_usage_event(
        task="workspace_agent.revision",
        requested_model="qwen4-35b-a3b",
        usage={
            "prompt_tokens": 100,
            "completion_tokens": 50,
            "total_tokens": 150,
            "prompt_tokens_details": {"cached_tokens": 20},
        },
        profile_id="local-default",
        profile_name="LM Studio 本地",
        profile_kind="local",
        base_url="http://127.0.0.1:1235/v1",
    )
    append_usage_event(
        task="summary",
        requested_model="deepseek-chat",
        actual_model="deepseek-chat-2026",
        usage={"prompt_tokens": 200, "completion_tokens": 80},
        profile_id="cloud-deepseek",
        profile_name="DeepSeek",
        profile_kind="cloud",
        base_url="https://api.deepseek.com/v1",
    )
    # 没有 usage 的响应不写入
    append_usage_event(task="help", requested_model="x", usage=None)

    events = load_usage_events()
    assert len(events) == 2
    result = summarize_usage(events, "30d")
    summary = result["summary"]
    assert summary["requests"] == 2
    assert summary["prompt_tokens"] == 300
    assert summary["completion_tokens"] == 130
    assert summary["total_tokens"] == 430
    assert summary["cached_tokens"] == 20
    assert summary["model_count"] == 2
    assert result["daily"][-1]["total_tokens"] == 430
    assert {item["task"] for item in result["tasks"]} == {"Agent 任务", "研究摘要"}
    assert [item["total_tokens"] for item in result["models"]] == [280, 150]
    assert result["providers"][0]["provider"] == "DeepSeek"


def test_usage_endpoint_returns_aggregated_payload(client, tmp_path, monkeypatch):
    log_path = tmp_path / "usage.jsonl"
    monkeypatch.setenv("SLP_USAGE_LOG_FILE", str(log_path))
    append_usage_event(
        task="structured",
        requested_model="qwen4-35b-a3b",
        usage={"prompt_tokens": 30, "completion_tokens": 20, "total_tokens": 50},
        profile_name="LM Studio 本地",
        profile_kind="local",
        base_url="http://127.0.0.1:1235/v1",
    )
    response = client.get("/api/usage?range=7d")
    assert response.status_code == 200
    body = response.json()
    assert body["range"] == "7d"
    assert body["summary"]["total_tokens"] == 50
    assert body["models"][0]["model"] == "qwen4-35b-a3b"
    assert client.get("/api/usage?range=bad").status_code == 422
