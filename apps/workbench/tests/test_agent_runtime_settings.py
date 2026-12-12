from conftest import StubHealthChecker
from fastapi.testclient import TestClient

from apps.workbench.backend.app import create_app


class StubGateway:
    async def close(self):
        return None


def _client(repository):
    return TestClient(
        create_app(
            repository=repository,
            health_checker=StubHealthChecker(),
            capability_gateway=StubGateway(),
        )
    )


def test_agent_runtime_settings_defaults_and_workflows(repository):
    with _client(repository) as client:
        response = client.get("/api/settings/agent-runtime")

    assert response.status_code == 200
    body = response.json()
    assert body["settings"]["structured_mode"] == "prompt"
    assert body["settings"]["require_approval"] is True
    assert body["workflows"] == ["contract_review", "litigation_draft"]
    assert body["storage"]["runtime_db"] == "agent_runtime.db"
    assert body["storage"]["checkpoint_db"] == "agent_checkpoints.db"
    assert body["defaults"]["max_clause_chars"] == 40000


def test_agent_runtime_settings_persist_across_app_instances(repository):
    with _client(repository) as client:
        response = client.put(
            "/api/settings/agent-runtime",
            json={
                "structured_mode": "json_schema",
                "schema_repair_attempts": 0,
                "require_approval": False,
                "law_search_limit": 12,
            },
        )
        assert response.status_code == 200, response.text
        assert response.json()["settings"]["structured_mode"] == "json_schema"
        assert response.json()["settings"]["require_approval"] is False
        logs = client.get("/api/audit-logs?action_type=settings.agent_runtime.update").json()
        assert any(log["target_id"] == "agent_runtime" for log in logs)

    with _client(repository) as client:
        response = client.get("/api/settings/agent-runtime")

    settings = response.json()["settings"]
    assert settings["structured_mode"] == "json_schema"
    assert settings["schema_repair_attempts"] == 0
    assert settings["require_approval"] is False
    assert settings["law_search_limit"] == 12


def test_agent_runtime_settings_validation_and_reset(repository):
    with _client(repository) as client:
        invalid = client.put(
            "/api/settings/agent-runtime",
            json={"schema_repair_attempts": 9},
        )
        assert invalid.status_code == 422
        assert invalid.json()["detail"]["code"] == "agent_runtime_settings_invalid"

        saved = client.put(
            "/api/settings/agent-runtime",
            json={"validation_repair_attempts": 0, "max_facts_chars": 30000},
        )
        assert saved.status_code == 200

        reset = client.post("/api/settings/agent-runtime/reset")
        assert reset.status_code == 200
        assert reset.json()["settings"]["validation_repair_attempts"] == 1
        assert reset.json()["settings"]["max_facts_chars"] == 50000
