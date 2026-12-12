from conftest import StubHealthChecker
from fastapi.testclient import TestClient
from test_materials import create_case, wait_for_task

from apps.workbench.backend.agent_runtime.schemas import AGENT_SCHEMA_VERSION
from apps.workbench.backend.app import create_app

DRAFT = {
    "schema_version": AGENT_SCHEMA_VERSION,
    "title": "民事起诉状",
    "parties": "原告：张三，男，1990年出生，住北京市朝阳区。\n被告：李四，男，1988年出生，住北京市海淀区。",
    "claims": ["判令被告支付合同款人民币100,000元", "判令被告承担本案诉讼费用"],
    "facts_summary": "2026年1月，原告与被告签订服务合同，原告已按约履行，被告未支付尾款。",
    "sections": [
        {
            "heading": "争议焦点分析",
            "content": "本案争议焦点为被告是否构成违约。依据《民法典》第五百七十七条 [[L1]]，被告应承担违约责任。",
            "legal_basis": "《民法典》第五百七十七条 [[L1]]",
        }
    ],
    "evidence": [
        {"name": "服务合同", "source": "原告留存", "purpose": "证明合同关系及付款约定"},
        {"name": "微信聊天记录", "source": "原告手机", "purpose": "证明催款事实"},
    ],
    "authorities": ["L1"],
    "unresolved_questions": [],
}


class LitigationGateway:
    def __init__(self, draft=None):
        self.draft = draft or DRAFT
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

    async def search(self, source, payload):
        self.search_calls.append((source, payload))
        return {
            "results": [
                {
                    "title": "《民法典》第五百七十七条",
                    "content": "第五百七十七条 当事人一方不履行合同义务或者履行合同义务不符合约定的，应当承担继续履行、采取补救措施或者赔偿损失等违约责任。",
                    "locator": {"article": "第五百七十七条"},
                    "metadata": {"law_name": "民法典", "article": "第五百七十七条"},
                    "source_ref": {"id": "law-577"},
                }
            ],
            "source": source,
            "total": 1,
        }

    async def generate_structured(self, payload):
        self.structured_calls.append(payload)
        return {
            "ok": True,
            "data": self.draft,
            "mode": "prompt",
            "actual_model": "fake-litigation-model",
        }

    async def close(self):
        return None


def _create_doc(client, case_id):
    response = client.post(
        f"/api/cases/{case_id}/litigation-docs",
        json={
            "doc_type": "complaint",
            "title": "民事起诉状",
            "parties": "原告：张三\n被告：李四",
            "claims": "判令被告支付合同款人民币100,000元",
            "facts": "2026年1月，原告与被告签订服务合同，原告已按约履行，被告未支付尾款。",
            "focus_points": "违约责任",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["document"]


def test_agent_litigation_draft_runs_and_requires_approval(repository, monkeypatch):
    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "1")
    monkeypatch.setenv("SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS", "1")
    gateway = LitigationGateway()
    with TestClient(
        create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)
    ) as client:
        case = create_case(client, "Agent 法律文书")
        document = _create_doc(client, case["id"])

        response = client.post(f"/api/litigation-docs/{document['id']}/agent-generate")
        assert response.status_code == 201, response.text
        task = response.json()
        finished = wait_for_task(client, task["id"], {"partial", "failed"}, timeout=10)
        assert finished["status"] == "partial", finished
        result = finished["result"]
        assert result["waiting_approval"] is True
        assert result["authority_count"] == 1

        latest = client.get(f"/api/litigation-docs/{document['id']}/agent-run").json()
        assert latest["run"]["status"] == "waiting_approval"
        assert latest["run"]["workflow"] == "litigation_draft"
        event_types = {event["type"] for event in latest["events"]}
        assert "draft_generated" in event_types
        assert "litigation_version_persisted" in event_types
        assert "approval_requested" in event_types

        inbox = client.get("/api/inbox/items?kind=agent").json()
        assert len(inbox["items"]) == 1
        assert inbox["items"][0]["ref_id"] == result["run_id"]

        detail = client.get(f"/api/litigation-docs/{document['id']}").json()
        assert detail["current_version"]["status"] == "draft"
        body = detail["current_version"]["body"]
        assert "民事起诉状" in body
        assert "诉讼请求" in body
        assert "争议焦点分析" in body
        assert "证据清单" in body
        assert "[[L1]]" in body

        duplicate = client.post(f"/api/litigation-docs/{document['id']}/agent-generate")
        assert duplicate.status_code == 409

        approved = client.post(
            f"/api/agent-runs/{result['run_id']}/resume",
            json={"decision": "approve", "comment": "同意采用"},
        )
        assert approved.status_code == 200, approved.text
        assert approved.json()["run"]["status"] == "approved"

        inbox_after = client.get("/api/inbox/items?kind=agent").json()
        assert inbox_after["items"][0]["status"] == "done"
        assert inbox_after["items"][0]["read"] is True

        confirmed = client.get(f"/api/litigation-docs/{document['id']}").json()
        assert confirmed["current_version"]["status"] == "confirmed"

        task_detail = client.get(f"/api/tasks/{task['id']}").json()
        assert task_detail["current_stage"] == "Agent 起草已通过"
        assert task_detail["result"]["approval"]["decision"] == "approve"


def test_agent_litigation_draft_can_be_rejected(repository, monkeypatch):
    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "1")
    monkeypatch.setenv("SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS", "1")
    gateway = LitigationGateway()
    with TestClient(
        create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)
    ) as client:
        case = create_case(client, "Agent 法律文书驳回")
        document = _create_doc(client, case["id"])

        response = client.post(f"/api/litigation-docs/{document['id']}/agent-generate")
        assert response.status_code == 201, response.text
        task = response.json()
        finished = wait_for_task(client, task["id"], {"partial", "failed"}, timeout=10)
        assert finished["status"] == "partial"

        rejected = client.post(
            f"/api/agent-runs/{finished['result']['run_id']}/resume",
            json={"decision": "reject", "comment": "事实部分需补充"},
        )
        assert rejected.status_code == 200, rejected.text
        assert rejected.json()["run"]["status"] == "rejected"

        detail = client.get(f"/api/litigation-docs/{document['id']}").json()
        assert detail["current_version"]["status"] == "draft"


def test_confirming_litigation_document_marks_waiting_run_approved(repository, monkeypatch):
    monkeypatch.setenv("SLP_AGENT_REQUIRE_APPROVAL", "1")
    monkeypatch.setenv("SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS", "1")
    gateway = LitigationGateway()
    with TestClient(
        create_app(repository=repository, health_checker=StubHealthChecker(), capability_gateway=gateway)
    ) as client:
        case = create_case(client, "Agent 法律文书确认联动")
        document = _create_doc(client, case["id"])

        response = client.post(f"/api/litigation-docs/{document['id']}/agent-generate")
        assert response.status_code == 201, response.text
        task = response.json()
        finished = wait_for_task(client, task["id"], {"partial", "failed"}, timeout=10)
        assert finished["status"] == "partial"

        confirmed = client.post(f"/api/litigation-docs/{document['id']}/confirm")
        assert confirmed.status_code == 200, confirmed.text
        assert confirmed.json()["current_version"]["status"] == "confirmed"

        run = client.app.state.agent_store.find_by_task(task["id"])
        assert run is not None
        assert run.status == "approved"
        task_detail = client.get(f"/api/tasks/{task['id']}").json()
        assert task_detail["current_stage"] == "Agent 起草已通过"
