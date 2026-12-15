"""七个助手 Agent 的结构化任务执行器测试。"""

import asyncio
import time

from conftest import StubHealthChecker
from fastapi.testclient import TestClient

from apps.workbench.backend.agent_runtime.model_client import AgentModelClient
from apps.workbench.backend.agent_runtime.store import AgentRunStore
from apps.workbench.backend.app import create_app
from apps.workbench.backend.workspace_agent import (
    WorkspaceAgentExecutor,
    WorkspaceAgentRunRequest,
)


def structured_payload():
    return {
        "schema_version": "2026-12-15.1",
        "title": "违法解除劳动合同赔偿标准检索报告",
        "summary": "依据检索到的法律依据形成结构化结论。",
        "conclusions": ["违法解除劳动合同应支付二倍赔偿金 [S1]"],
        "sections": [
            {
                "heading": "核心结论",
                "content": "用人单位违法解除劳动合同的，应支付赔偿金。",
                "points": ["赔偿金按经济补偿标准的二倍计算 [S1]"],
            }
        ],
        "tables": [
            {
                "title": "赔偿标准对比",
                "columns": ["情形", "赔偿倍数"],
                "rows": [["违法解除", "2 倍"]],
            }
        ],
        "timeline": [{"date": "2024-01-01", "title": "解除劳动合同", "description": "公司通知解除"}],
        "used_sources": ["S1"],
        "next_actions": ["如需 Word 文件，请在文书起草模块生成"],
        "unresolved_questions": [],
        "confidence": "medium",
    }


class WorkspaceGateway:
    def __init__(self, structured_data=None):
        self.search_calls = []
        self.structured_calls = []
        self.structured_data = structured_data

    async def search(self, source, payload):
        self.search_calls.append((source, payload))
        if source == "law":
            return {
                "items": [
                    {
                        "title": "《劳动合同法》第八十七条",
                        "content": "用人单位违反本法规定解除或者终止劳动合同的，应当依照本法第四十七条规定的经济补偿标准的二倍向劳动者支付赔偿金。",
                        "locator": {"article": "第八十七条"},
                        "metadata": {"law_name": "劳动合同法", "article": "第八十七条"},
                        "source_ref": {"id": "law-87"},
                    }
                ],
                "source": source,
                "total": 1,
            }
        return {
            "source": "judgments",
            "status": "success",
            "results": [
                {
                    "title": "某公司与张某劳动争议案",
                    "excerpt": "法院认为用人单位违法解除应支付赔偿金。",
                    "source_label": "北京市第一中级人民法院 · 2024",
                    "locator": {"year": 2024, "rowid": 12},
                    "source_ref": {"year": 2024, "rowid": 12},
                }
            ],
            "error": None,
        }

    async def generate_structured(self, payload):
        self.structured_calls.append(payload)
        return {
            "ok": True,
            "data": self.structured_data or structured_payload(),
            "mode": payload.get("mode", "prompt"),
            "actual_model": payload.get("model") or "fake-model",
        }

    async def close(self):
        return None


class StubKnowledge:
    def __init__(self):
        self.queries = []

    def search(self, query, limit=20):
        self.queries.append(query)
        return [
            {
                "kind": "material_segment",
                "source_id": "seg-1",
                "case_id": "case-1",
                "case_name": "张三劳动争议案",
                "title": "解除通知书.pdf",
                "snippet": "公司于当日通知解除劳动合同。",
                "locator": {"page": 1},
            },
            {
                "kind": "material_segment",
                "source_id": "seg-2",
                "case_id": "case-2",
                "case_name": "其他案件",
                "title": "无关材料.pdf",
                "snippet": "其他案件内容",
                "locator": {},
            },
        ]


def _executor(tmp_path, gateway):
    store = AgentRunStore(tmp_path / "agent_runtime.db")
    store.initialize()
    return WorkspaceAgentExecutor(
        store=store,
        gateway=gateway,
        model=AgentModelClient(gateway),
        knowledge=StubKnowledge(),
    )


async def _wait_terminal(store, run_id, timeout=3.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        run = store.get_run(run_id)
        if run.status in {"completed", "failed", "cancelled"}:
            return run
        await asyncio.sleep(0.02)
    raise TimeoutError(run_id)


def test_workspace_agent_runs_tools_and_structured_output(tmp_path):
    async def scenario():
        gateway = WorkspaceGateway()
        executor = _executor(tmp_path, gateway)
        run_id = executor.start(
            WorkspaceAgentRunRequest(
                agent_id="law-search",
                agent_name="法规检索",
                question="请执行「法规检索」Agent 任务。\n检索问题：违法解除劳动合同的赔偿标准",
                params={"keyword": "违法解除劳动合同 赔偿标准"},
                case_id="case-1",
                case_name="张三劳动争议案",
                knowledge="case",
                model="qwen4-35b-a3b",
                context="Agent：法规检索",
            )
        )
        run = await _wait_terminal(executor.store, run_id)
        assert run.status == "completed", run.error
        events = executor.store.list_events(run_id)
        event_types = [event.type for event in events]
        assert event_types[0] == "run_started"
        for expected in (
            "plan",
            "tool_call",
            "tool_result",
            "model_call",
            "model_result",
            "run_completed",
        ):
            assert expected in event_types, event_types
        assert [event.type for event in events].count("tool_call") == 2
        tools = [event.payload.get("tool") for event in events if event.type == "tool_call"]
        assert tools == ["knowledge_search", "law_search"]

        assert gateway.search_calls and gateway.search_calls[0][0] == "law"
        structured_call = gateway.structured_calls[0]
        assert structured_call["task"] == "workspace_agent.law-search"
        assert structured_call["model"] == "qwen4-35b-a3b"
        assert "S1｜material" in structured_call["messages"][-1]["content"]
        assert "S2｜law" in structured_call["messages"][-1]["content"]
        assert "tables" in structured_call["messages"][0]["content"]
        assert "flowchart" not in structured_call["messages"][0]["content"]
        assert "合同审查专用表格与核心结论要求" not in structured_call["messages"][0]["content"]

        result = run.result or {}
        assert result["title"] == "违法解除劳动合同赔偿标准检索报告"
        assert result["conclusions"] == ["违法解除劳动合同应支付二倍赔偿金 [S1]"]
        assert result["sections"][0]["heading"] == "核心结论"
        assert result["tables"][0]["columns"] == ["情形", "赔偿倍数"]
        assert result["tables"][0]["rows"] == [["违法解除", "2 倍"]]
        assert result["timeline"][0]["title"] == "解除劳动合同"
        assert "flowchart" not in result
        assert result["used_sources"] == ["S1"]
        assert len(result["sources"]) == 1
        assert result["sources"][0]["handle"] == "S1"
        assert result["sources"][0]["source_type"] == "material"
        assert result["actual_model"] == "qwen4-35b-a3b"
        assert run.state["section_count"] == 1

    asyncio.run(scenario())


def test_contract_revision_agent_uses_core_conclusions_and_contract_risk_table(tmp_path):
    async def scenario():
        payload = structured_payload()
        payload.update(
            {
                "title": "合同审查报告",
                "summary": "合同存在重大风险条款，建议修订后签署。",
                "conclusions": ["付款条款存在资金安全风险", "违约金约定需调整", "建议补全争议解决条款"],
                "overall_risk": "高危",
                "contract_risks": [
                    {
                        "clause": "第4.1条 付款",
                        "original": "签约后支付100%合同款",
                        "risk_level": "中等",
                        "risk": "预付款比例过高",
                        "suggestion": "改为分期支付",
                        "replacement": "签约后支付30%，验收后支付70%",
                        "basis": "S1",
                    },
                    {
                        "clause": "第8.2条 违约金",
                        "original": "违约金为合同金额的50%",
                        "risk_level": "高风险",
                        "risk": "违约金过高，可能被调减",
                        "suggestion": "降低违约金比例设置上限",
                        "replacement": "违约金累计不超过合同总额的20%",
                        "basis": "待核实",
                    },
                ],
            }
        )
        gateway = WorkspaceGateway(structured_data=payload)
        executor = _executor(tmp_path, gateway)
        run_id = executor.start(
            WorkspaceAgentRunRequest(
                agent_id="revision",
                agent_name="文件修改",
                question="请执行「文件修改」Agent 任务。\n补充要求：审核这份合同并给出修订意见",
                params={"fileType": "合同", "output": "修订稿+修订意见"},
                knowledge="none",
            )
        )
        run = await _wait_terminal(executor.store, run_id)
        assert run.status == "completed", run.error
        system_prompt = gateway.structured_calls[0]["messages"][0]["content"]
        assert "合同审查专用表格与核心结论要求" in system_prompt
        assert "contract_risks" in system_prompt
        assert "overall_risk" in system_prompt

        result = run.result or {}
        assert result["conclusions"] == ["付款条款存在资金安全风险", "违约金约定需调整", "建议补全争议解决条款"]
        assert result["overall_risk"] == "高危"
        assert [item["risk_level"] for item in result["contract_risks"]] == ["高危", "中等"]
        assert result["contract_risks"][0]["clause"] == "第8.2条 违约金"
        assert result["contract_risks"][0]["replacement"] == "违约金累计不超过合同总额的20%"
        assert run.state["contract_risk_count"] == 2
        assert run.state["conclusion_count"] == 3

    asyncio.run(scenario())


def test_all_agent_types_receive_dedicated_structured_output_rules(tmp_path):
    executor = _executor(tmp_path, WorkspaceGateway())
    expected_markers = {
        "smart-search": "【智能检索结构化要求】",
        "law-search": "【法规检索结构化要求】",
        "case-search": "【案例检索结构化要求】",
        "draft": "【文件起草结构化要求】",
        "revision": "【合同审查专用表格与核心结论要求】",
        "analysis": "【材料分析结构化要求】",
        "consult": "【法律咨询结构化要求】",
    }
    for agent_id, marker in expected_markers.items():
        payload = WorkspaceAgentRunRequest(
            agent_id=agent_id,
            agent_name="测试 Agent",
            question="测试问题",
            knowledge="none",
        )
        system_prompt = executor._messages(payload, "测试问题", [])[0]["content"]
        assert marker in system_prompt
        assert "conclusions" in system_prompt
        assert "[S1]" in system_prompt
        assert "flowchart" not in system_prompt
        if agent_id != "revision":
            assert "合同审查专用表格与核心结论要求" not in system_prompt


def test_workspace_case_search_uses_filters(tmp_path):
    async def scenario():
        gateway = WorkspaceGateway()
        executor = _executor(tmp_path, gateway)
        run_id = executor.start(
            WorkspaceAgentRunRequest(
                agent_id="case-search",
                agent_name="案例检索",
                question="请执行「案例检索」Agent 任务。\n检索关键词：违法解除赔偿",
                params={
                    "keyword": "违法解除赔偿",
                    "cause": "劳动争议",
                    "court": "中级人民法院",
                    "year": "2024",
                },
                knowledge="none",
            )
        )
        run = await _wait_terminal(executor.store, run_id)
        assert run.status == "completed", run.error
        assert len(gateway.search_calls) == 1
        source, payload = gateway.search_calls[0]
        assert source == "judgments"
        assert payload["cause"] == "劳动争议"
        assert payload["court"] == "中级人民法院"
        assert payload["year_from"] == 2024
        assert payload["year_to"] == 2024
        assert "S1｜case" in gateway.structured_calls[0]["messages"][-1]["content"]

    asyncio.run(scenario())


def test_workspace_agent_failure_records_run_failed(tmp_path):
    class FailingGateway(WorkspaceGateway):
        async def generate_structured(self, payload):
            raise RuntimeError("模型服务返回异常状态码 400")

    async def scenario():
        gateway = FailingGateway()
        executor = _executor(tmp_path, gateway)
        run_id = executor.start(
            WorkspaceAgentRunRequest(
                agent_id="consult",
                agent_name="法律咨询",
                question="请执行「法律咨询」Agent 任务。\n咨询问题：员工拒签劳动合同",
                params={"question": "员工拒签劳动合同"},
                knowledge="none",
            )
        )
        run = await _wait_terminal(executor.store, run_id)
        assert run.status == "failed"
        assert "400" in (run.error or "")
        events = executor.store.list_events(run_id)
        assert events[-1].type == "run_failed"

    asyncio.run(scenario())


def test_agent_workspace_run_endpoint_creates_tracked_run(repository):
    gateway = WorkspaceGateway()
    with TestClient(
        create_app(
            repository=repository,
            health_checker=StubHealthChecker(),
            capability_gateway=gateway,
        )
    ) as client:
        response = client.post(
            "/api/agent-workspace/run",
            json={
                "agent_id": "law-search",
                "agent_name": "法规检索",
                "question": "请执行「法规检索」Agent 任务。\n检索问题：违法解除赔偿",
                "params": {"keyword": "违法解除赔偿"},
                "knowledge": "none",
            },
        )
        assert response.status_code == 201, response.text
        run_id = response.json()["run_id"]
        detail = None
        for _ in range(100):
            response = client.get(f"/api/agent-runs/{run_id}")
            assert response.status_code == 200, response.text
            detail = response.json()
            if detail["run"]["status"] in {"completed", "failed"}:
                break
            time.sleep(0.03)
        assert detail is not None
        assert detail["run"]["status"] == "completed", detail["run"]["error"]
        assert detail["run"]["workflow"] == "workspace_agent"
        assert any(event["type"] == "tool_call" for event in detail["events"])
        assert detail["run"]["result"]["title"]
