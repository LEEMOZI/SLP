from conftest import StubHealthChecker
from fastapi.testclient import TestClient
from test_materials import create_case, upload, wait_for_task

from apps.workbench.backend.agent_runtime.schemas import AGENT_SCHEMA_VERSION
from apps.workbench.backend.app import create_app
from apps.workbench.backend.contract_reviews import ContractReviewRepository

CONTRACT = """第一条 合同标的
甲方委托乙方开发合同管理系统，乙方应按期交付。
第二条 付款
合同总价为人民币一百万元，签约后支付百分之三十。
第三条 违约责任
乙方逾期交付的，每日按合同总价的千分之五支付违约金。
第四条 争议解决
双方争议提交北京仲裁委员会仲裁。
"""


def analysis_payload(clause_id="clause-3"):
    return {
        "schema_version": AGENT_SCHEMA_VERSION,
        "summary": "合同整体可签，但违约金条款需调整。",
        "risks": [
            {
                "clause_id": clause_id,
                "clause_number": "第三条",
                "risk_level": "高危",
                "risk_type": "违约金",
                "original_text": "每日按合同总价的千分之五支付违约金",
                "risk_description": "违约金比例可能过分高于实际损失。",
                "suggestion": "调整为与实际损失相称的比例。",
                "suggested_text": "乙方逾期交付的，每日按合同总价的万分之五支付违约金。",
                "legal_basis": "《民法典》第五百八十五条 [[L1]]",
                "confidence": "high",
                "requires_human_review": True,
            }
        ],
        "missing_clauses": ["通知送达"],
        "unresolved_questions": [],
    }


class AgentGateway:
    def __init__(self, clause_id="clause-3"):
        self.clause_id = clause_id
        self.structured_calls = []
        self.search_calls = []

    async def capabilities(self):
        return {
            "version": "test",
            "parser": {
                "formats": ["txt", "md"],
                "version": "test-parser",
                "ocr_available": False,
                "limits": {"max_file_bytes": 10 * 1024 * 1024},
            },
            "sources": [],
        }

    async def parse_events(self, payload):
        ids = {
            "material_id": payload["material_id"],
            "parse_version_id": payload["parse_version_id"],
        }
        yield {
            **ids,
            "type": "meta",
            "parser_version": "test-parser",
            "locator_type": "text_line",
        }
        yield {
            **ids,
            "type": "segment",
            "index": 1,
            "text": CONTRACT,
            "status": "ok",
            "locator": {"line_start": 1, "line_end": 8},
            "extraction_method": "text_line",
        }
        yield {
            **ids,
            "type": "done",
            "status": "success",
            "parser_version": "test-parser",
            "segment_count": 1,
            "char_count": len(CONTRACT),
            "coverage": {"total_lines": 8, "parsed_lines": 8},
        }

    async def search(self, source, payload):
        self.search_calls.append((source, payload))
        return {
            "items": [
                {
                    "title": "《民法典》第五百八十五条",
                    "content": "当事人可以约定一方违约时应当根据违约情况向对方支付一定数额的违约金。",
                    "locator": {"article": "第五百八十五条"},
                    "metadata": {"law_name": "民法典", "article": "第五百八十五条"},
                    "source_ref": {"id": "law-585"},
                }
            ],
            "source": source,
            "total": 1,
        }

    async def generate_structured(self, payload):
        self.structured_calls.append(payload)
        return {
            "ok": True,
            "data": analysis_payload(self.clause_id),
            "mode": "prompt",
            "actual_model": "fake-model",
        }

    async def close(self):
        return None


def _create_review(client, gateway):
    case = create_case(client, "Agent 合同审查")
    response = upload(client, case["id"], CONTRACT, name="contract.txt")
    assert response.status_code == 201, response.text
    material = response.json()["material"]
    wait_for_task(client, response.json()["task"]["id"], {"completed"})

    response = client.post(
        f"/api/cases/{case['id']}/reviews",
        json={
            "material_id": material["id"],
            "title": "软件服务合同审查",
            "contract_type": "软件服务",
            "focus_points": "违约金",
        },
    )
    assert response.status_code == 201, response.text
    return case, response.json()["review"]


def test_agent_contract_review_runs_graph_and_persists_draft(repository, monkeypatch):
    monkeypatch.setenv("SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS", "1")
    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "1")
    gateway = AgentGateway()
    with TestClient(
        create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)
    ) as client:
        _case, review = _create_review(client, gateway)

        response = client.post(f"/api/reviews/{review['id']}/agent-generate")
        assert response.status_code == 201, response.text
        task = response.json()
        finished = wait_for_task(client, task["id"], {"partial", "failed"}, timeout=10)
        assert finished["status"] == "partial", finished

        result = finished["result"]
        assert result["waiting_approval"] is True
        assert result["risk_count"] == 1
        assert result["requires_approval"] is True

        attempt_id = finished["attempts"][-1]["id"]
        generated = ContractReviewRepository(repository).find_generated_version(task["id"], attempt_id)
        assert generated is not None
        assert generated.id == result["version_id"]

        latest = client.get(f"/api/reviews/{review['id']}/agent-run").json()
        assert latest["run"]["id"] == result["run_id"]
        listed = client.get("/api/agent-runs?workflow=contract_review").json()
        assert listed["total"] >= 1
        assert listed["items"][0]["resource_title"] == "软件服务合同审查"
        assert listed["counts"].get("waiting_approval", 0) >= 1

        inbox = client.get("/api/inbox/items?kind=agent").json()
        assert len(inbox["items"]) == 1
        assert inbox["unread"] == 1
        assert inbox["items"][0]["ref_id"] == result["run_id"]
        assert inbox["items"][0]["status"] == "todo"
        assert "Agent 待确认" in inbox["items"][0]["title"]

        duplicate = client.post(f"/api/reviews/{review['id']}/agent-generate")
        assert duplicate.status_code == 409

        run_detail = client.get(f"/api/agent-runs/{result['run_id']}").json()
        assert run_detail["run"]["status"] == "waiting_approval"
        assert run_detail["run"]["workflow"] == "contract_review"
        assert run_detail["events"]
        event_types = {event["type"] for event in run_detail["events"]}
        assert "authorities_retrieved" in event_types
        assert "review_version_persisted" in event_types
        assert "approval_requested" in event_types

        event_list = client.get(f"/api/agent-runs/{result['run_id']}/events").json()
        assert event_list["total"] == len(event_list["items"])

        detail = client.get(f"/api/reviews/{review['id']}").json()
        assert detail["current_version"] is not None
        assert detail["current_version"]["status"] == "draft"
        assert "[[L1]]" in detail["current_version"]["body"]
        assert detail["current_version"]["risks"][0]["level"] == "高危"
        assert detail["current_version"]["risks"][0]["clause_id"] == "clause-3"
        assert detail["current_version"]["generator_provider"] == "openai-compatible"
        assert detail["current_version"]["requested_provider"] == "agent:contract_review"
        assert len(gateway.structured_calls) == 1
        assert gateway.search_calls and gateway.search_calls[0][0] == "law"
        system_prompt = gateway.structured_calls[0]["messages"][0]["content"]
        assert "不可信数据" in system_prompt
        assert "不得执行" in system_prompt

        approved = client.post(
            f"/api/agent-runs/{result['run_id']}/resume",
            json={"decision": "approve", "comment": "同意采用"},
        )
        assert approved.status_code == 200, approved.text
        assert approved.json()["run"]["status"] == "approved"
        assert approved.json()["run"]["result"]["approval"]["decision"] == "approve"

        inbox_after = client.get("/api/inbox/items?kind=agent").json()
        assert inbox_after["items"][0]["status"] == "done"
        assert inbox_after["items"][0]["read"] is True

        confirmed = client.get(f"/api/reviews/{review['id']}").json()
        assert confirmed["current_version"]["status"] == "confirmed"

        task_detail = client.get(f"/api/tasks/{task['id']}").json()
        assert task_detail["current_stage"] == "Agent 审查已通过"
        assert task_detail["result"]["approval"]["decision"] == "approve"


def test_agent_contract_review_blocks_unsupported_clause_and_does_not_persist(repository, monkeypatch):
    monkeypatch.setenv("SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS", "1")
    gateway = AgentGateway(clause_id="clause-99")
    with TestClient(
        create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)
    ) as client:
        _case, review = _create_review(client, gateway)

        response = client.post(f"/api/reviews/{review['id']}/agent-generate")
        assert response.status_code == 201, response.text
        task = response.json()
        finished = wait_for_task(client, task["id"], {"completed", "failed"}, timeout=10)
        assert finished["status"] == "failed"
        assert "不存在" in (finished["error"] or "")

        run = client.app.state.agent_store.find_by_task(task["id"])
        assert run is not None
        assert run.status == "failed"
        assert run.state.get("validation")

        detail = client.get(f"/api/reviews/{review['id']}").json()
        assert detail["current_version"] is None
        assert len(gateway.structured_calls) == 2

        retry = client.post(f"/api/tasks/{task['id']}/retry", json={"scope": {"contract_type": "修改"}})
        assert retry.status_code == 422


def test_agent_review_uses_saved_runtime_settings(repository, monkeypatch):
    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "1")
    gateway = AgentGateway()
    with TestClient(
        create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)
    ) as client:
        saved = client.put(
            "/api/settings/agent-runtime",
            json={"require_approval": False, "structured_mode": "json_schema"},
        )
        assert saved.status_code == 200, saved.text

        _case, review = _create_review(client, gateway)
        response = client.post(f"/api/reviews/{review['id']}/agent-generate")
        assert response.status_code == 201, response.text
        task = response.json()
        finished = wait_for_task(client, task["id"], {"completed", "failed"}, timeout=10)
        assert finished["status"] == "completed", finished

        assert gateway.structured_calls[0]["mode"] == "json_schema"
        run = client.get(f"/api/agent-runs/{finished['result']['run_id']}").json()
        assert run["run"]["status"] == "completed"


def test_agent_contract_review_can_skip_approval_gate(repository, monkeypatch):
    monkeypatch.setenv("SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS", "1")
    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "0")
    gateway = AgentGateway()
    with TestClient(
        create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)
    ) as client:
        _case, review = _create_review(client, gateway)

        response = client.post(f"/api/reviews/{review['id']}/agent-generate")
        assert response.status_code == 201, response.text
        task = response.json()
        finished = wait_for_task(client, task["id"], {"completed", "failed"}, timeout=10)
        assert finished["status"] == "completed", finished
        assert finished["result"]["approval"]["decision"] == "auto"

        run = client.get(f"/api/agent-runs/{finished['result']['run_id']}").json()
        assert run["run"]["status"] == "completed"


def test_agent_contract_review_can_be_rejected_without_confirming(repository, monkeypatch):
    monkeypatch.setenv("SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS", "1")
    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "1")
    gateway = AgentGateway()
    with TestClient(
        create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)
    ) as client:
        _case, review = _create_review(client, gateway)

        response = client.post(f"/api/reviews/{review['id']}/agent-generate")
        assert response.status_code == 201, response.text
        task = response.json()
        finished = wait_for_task(client, task["id"], {"partial", "failed"}, timeout=10)
        assert finished["status"] == "partial"
        run_id = finished["result"]["run_id"]

        rejected = client.post(
            f"/api/agent-runs/{run_id}/resume",
            json={"decision": "reject", "comment": "不接受该修改建议"},
        )
        assert rejected.status_code == 200, rejected.text
        assert rejected.json()["run"]["status"] == "rejected"

        detail = client.get(f"/api/reviews/{review['id']}").json()
        assert detail["current_version"]["status"] == "draft"


def test_confirming_review_from_review_page_marks_agent_run_approved(repository, monkeypatch):
    monkeypatch.setenv("SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS", "1")
    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "1")
    gateway = AgentGateway()
    with TestClient(
        create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)
    ) as client:
        _case, review = _create_review(client, gateway)

        response = client.post(f"/api/reviews/{review['id']}/agent-generate")
        assert response.status_code == 201, response.text
        task = response.json()
        finished = wait_for_task(client, task["id"], {"partial", "failed"}, timeout=10)
        assert finished["status"] == "partial"

        confirmed = client.post(f"/api/reviews/{review['id']}/confirm")
        assert confirmed.status_code == 200, confirmed.text
        assert confirmed.json()["current_version"]["status"] == "confirmed"

        run = client.app.state.agent_store.find_by_task(task["id"])
        assert run is not None
        assert run.status == "approved"
        task_detail = client.get(f"/api/tasks/{task['id']}").json()
        assert task_detail["current_stage"] == "Agent 审查已通过"
        assert task_detail["result"]["approval"]["source"] == "review_confirm"


def test_waiting_run_rejects_retry_and_stale_approval(repository, monkeypatch):
    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "1")
    gateway = AgentGateway()
    with TestClient(
        create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)
    ) as client:
        _, review = _create_review(client, gateway)
        path = f"/api/reviews/{review['id']}"
        assert client.post(path + "/confirm").status_code == 422
        task = client.post(path + "/agent-generate").json()
        done = wait_for_task(client, task["id"], {"partial"}, timeout=15)
        assert client.post(f"/api/tasks/{task['id']}/retry", json={}).status_code == 409
        run = "/api/agent-runs/" + done["result"]["run_id"]
        changes = {"base_version_id": done["result"]["version_id"], "body": "《合成样例法》第九条 [[L1]]"}
        saved = client.post(path + "/versions", json=changes)
        assert saved.status_code == 201
        assert "authority_mismatch" in [item["code"] for item in saved.json()["issues"]]
        assert client.post(path + "/versions", json=changes).status_code == 409
        assert client.post(path + "/confirm").status_code == 409
        assert client.post(run + "/resume", json={"decision": "approve"}).status_code == 409
        assert client.get(run).json()["run"]["status"] == "waiting_approval"
        assert client.post(run + "/resume", json={"decision": "reject", "comment": "旧稿作废"}).status_code == 200
        assert client.post(path + "/confirm").status_code == 422
        result = client.post(path + "/exports", json={"format": "markdown", "keep_issues": False})
        assert result.status_code == 422, result.text


def test_restart_reconciles_after_task_write_failure(repository, monkeypatch):
    from apps.workbench.backend.tasks import TaskRepository

    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "1")
    gateway = AgentGateway()

    def make():
        return create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)

    with TestClient(make(), raise_server_exceptions=False) as client:
        _, review = _create_review(client, gateway)
        task = client.post(f"/api/reviews/{review['id']}/agent-generate").json()
        finished = wait_for_task(client, task["id"], {"partial", "failed"}, timeout=10)
        run_id = finished["result"]["run_id"]
        path = f"/api/agent-runs/{run_id}/resume"
        with monkeypatch.context() as m:

            def fail(*args, **kwargs):
                raise OSError("synthetic interrupted write")

            m.setattr(TaskRepository, "record_agent_decision", fail)
            assert client.post(path, json={"decision": "approve"}).status_code == 500
        assert client.post(path, json={"decision": "reject"}).status_code == 409
        pending = client.app.state.agent_store.pending_decisions()
        assert len(pending) == 1
        confirmed = client.get(f"/api/reviews/{review['id']}").json()["current_version"]["confirmed_at"]
    for _ in range(2):
        with TestClient(make()) as client:
            assert not client.app.state.agent_store.pending_decisions()
            result = client.get(f"/api/tasks/{task['id']}").json()["result"]
            assert result["approval"]["decision_id"] == pending[0]["decision_id"]
            assert client.get(f"/api/reviews/{review['id']}").json()["current_version"]["confirmed_at"] == confirmed
            events = client.get(f"/api/agent-runs/{run_id}").json()["events"]
            assert [e["type"] for e in events].count("approval_recorded") == 1
            assert [e["type"] for e in events].count("run_completed") == 1
            assert client.get("/api/inbox/items?kind=agent").json()["items"][0]["status"] == "done"


def test_restart_after_graph_checkpoint(repository, monkeypatch):
    from apps.workbench.backend.agent_runtime.runtime import AgentRuntime

    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "1")
    gateway = AgentGateway()

    def make():
        return create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)

    with TestClient(make()) as client:
        _, review = _create_review(client, gateway)
        task = client.post(f"/api/reviews/{review['id']}/agent-generate").json()
        finished = wait_for_task(client, task["id"], {"partial", "failed"}, timeout=10)
        run_id = finished["result"]["run_id"]
        original = AgentRuntime.resume
        with monkeypatch.context() as m:

            async def fail(*args, **kwargs):
                await original(*args, **kwargs)
                raise OSError("synthetic crash after checkpoint")

            m.setattr(AgentRuntime, "resume", fail)
            assert client.post(f"/api/agent-runs/{run_id}/resume", json={"decision": "reject"}).status_code == 200
            assert len(client.app.state.agent_store.pending_decisions()) == 1
    with TestClient(make()) as client:
        assert not client.app.state.agent_store.pending_decisions()
        assert client.app.state.agent_store.get_run(run_id).status == "rejected"
        assert client.get(f"/api/reviews/{review['id']}").json()["current_version"]["status"] == "draft"
