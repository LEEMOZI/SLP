import asyncio

import httpx
import pytest

from apps.workbench.backend.agent_runtime.errors import AgentStructuredOutputError
from apps.workbench.backend.agent_runtime.model_client import AgentModelClient
from apps.workbench.backend.agent_runtime.schemas import AGENT_SCHEMA_VERSION, ContractReviewAnalysis
from apps.workbench.backend.integrations import CapabilityError, CapabilityGateway


class StubStructuredGateway:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    async def generate_structured(self, payload):
        self.calls.append(payload)
        return self.responses.pop(0)


def valid_data():
    return {
        "schema_version": AGENT_SCHEMA_VERSION,
        "summary": "合同可签。",
        "risks": [],
        "missing_clauses": [],
        "unresolved_questions": [],
    }


def test_agent_model_client_repairs_schema_failure_once():
    gateway = StubStructuredGateway(
        [
            {"data": {"risks": []}, "mode": "prompt", "actual_model": "fake"},
            {"data": valid_data(), "mode": "prompt", "actual_model": "fake"},
        ]
    )
    client = AgentModelClient(gateway, mode="prompt", max_repair_attempts=1)

    result, meta = asyncio.run(
        client.generate(
            task="contract_review.analyze",
            schema=ContractReviewAnalysis,
            messages=[{"role": "user", "content": "审查"}],
        )
    )

    assert result.summary == "合同可签。"
    assert meta["actual_model"] == "fake"
    assert len(gateway.calls) == 2
    assert "未通过" in gateway.calls[1]["messages"][-1]["content"]


def test_agent_model_client_raises_after_repair_budget():
    gateway = StubStructuredGateway(
        [
            {"data": {"risks": []}, "mode": "prompt", "actual_model": "fake"},
            {"data": {"risks": []}, "mode": "prompt", "actual_model": "fake"},
        ]
    )
    client = AgentModelClient(gateway, mode="prompt", max_repair_attempts=1)

    with pytest.raises(AgentStructuredOutputError) as error:
        asyncio.run(
            client.generate(
                task="contract_review.analyze",
                schema=ContractReviewAnalysis,
                messages=[{"role": "user", "content": "审查"}],
            )
        )

    assert "ContractReviewAnalysis" in str(error.value)
    assert len(gateway.calls) == 2


def test_capability_gateway_generate_structured_returns_data():
    def handler(request):
        assert request.url.path == "/v1/agent/structured"
        return httpx.Response(
            200,
            json={"ok": True, "data": {"summary": "来自 adapter"}, "mode": "prompt", "actual_model": "fake"},
        )

    gateway = CapabilityGateway(
        base_url="http://adapter.test",
        token="",
        transport=httpx.MockTransport(handler),
    )
    result = asyncio.run(gateway.generate_structured({"task": "x", "messages": []}))
    asyncio.run(gateway.close())

    assert result["data"] == {"summary": "来自 adapter"}


def test_capability_gateway_generate_structured_surfaces_safe_error():
    def handler(_request):
        return httpx.Response(
            502,
            json={"detail": {"code": "structured_invalid_json", "message": "模型响应不是合法的 JSON 对象"}},
        )

    gateway = CapabilityGateway(
        base_url="http://adapter.test",
        token="",
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(CapabilityError) as error:
        asyncio.run(gateway.generate_structured({"task": "x", "messages": []}))
    asyncio.run(gateway.close())

    assert "JSON" in str(error.value)
