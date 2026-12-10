"""B2 案内助手：引用校验与无来源保护"""

from __future__ import annotations

import pytest

from apps.capability_adapter.assistant import (
    AssistantError,
    AssistantGenerator,
    AssistantRequest,
    build_prompt,
)
from apps.capability_adapter.summarizer import SummarySettings


def make_generator() -> AssistantGenerator:
    return AssistantGenerator(
        SummarySettings(
            openai_base_url="http://127.0.0.1:1234/v1",
            openai_model="stub",
            openai_api_key="stub",
        )
    )


class TestAssistantGenerator:
    @pytest.mark.anyio
    async def test_maps_citations_and_drops_unknown(self, monkeypatch):
        generator = make_generator()

        async def fake_call(prompt: str, *, quality: bool) -> str:
            return '{"answer": "付款节点明确。", "citations": ["S1", "S9"]}'

        monkeypatch.setattr(generator, "_call_llm", fake_call)

        result = await generator.generate(
            AssistantRequest(
                question="付款节点是否明确？",
                sources=[
                    {"source_id": "src-1", "title": "采购合同", "text": "验收后30日内付款。"},
                ],
            )
        )
        # S9 不存在，必须被剔除
        assert result["citations"] == ["src-1"]
        assert result["answer"] == "付款节点明确。"
        assert result["warning"] == ""

    @pytest.mark.anyio
    async def test_no_sources_skips_model(self, monkeypatch):
        generator = make_generator()
        called = False

        async def fake_call(prompt: str, *, quality: bool) -> str:
            nonlocal called
            called = True
            return "{}"

        monkeypatch.setattr(generator, "_call_llm", fake_call)

        result = await generator.generate(AssistantRequest(question="有依据吗？", sources=[]))
        assert called is False
        assert result["answer"] == ""
        assert result["citations"] == []
        assert "无依据" in result["warning"] or "来源" in result["warning"]

    @pytest.mark.anyio
    async def test_answer_without_citations_warns(self, monkeypatch):
        generator = make_generator()

        async def fake_call(prompt: str, *, quality: bool) -> str:
            return '{"answer": "根据经验……", "citations": []}'

        monkeypatch.setattr(generator, "_call_llm", fake_call)
        result = await generator.generate(
            AssistantRequest(
                question="结论？",
                sources=[{"source_id": "src-1", "title": "材料", "text": "内容"}],
            )
        )
        assert "引用" in result["warning"]

    @pytest.mark.anyio
    async def test_unparseable_output_raises(self, monkeypatch):
        generator = make_generator()

        async def fake_call(prompt: str, *, quality: bool) -> str:
            return "我认为付款条款没有问题。"

        monkeypatch.setattr(generator, "_call_llm", fake_call)
        with pytest.raises(AssistantError):
            await generator.generate(
                AssistantRequest(
                    question="结论？",
                    sources=[{"source_id": "src-1", "title": "材料", "text": "内容"}],
                )
            )

    def test_prompt_contains_numbered_sources(self):
        prompt = build_prompt(
            AssistantRequest(
                question="问题",
                sources=[
                    {"source_id": "a", "title": "甲", "text": "甲内容", "source_label": "材料甲"},
                    {"source_id": "b", "title": "乙", "text": "乙内容", "source_label": "材料乙"},
                ],
            )
        )
        assert "S1｜材料甲｜甲内容" in prompt
        assert "S2｜材料乙｜乙内容" in prompt


class TestAssistantEndpoint:
    def test_empty_question_rejected(self, client):
        case_id = client.post("/api/cases", json={"name": "助手校验"}).json()["id"]
        response = client.post(f"/api/cases/{case_id}/assistant", json={"question": "  "})
        assert response.status_code == 422

    def test_no_sources_returns_warning_without_model(self, client):
        case_id = client.post("/api/cases", json={"name": "助手空来源"}).json()["id"]
        response = client.post(f"/api/cases/{case_id}/assistant", json={"question": "有依据吗？"})
        assert response.status_code == 200
        body = response.json()
        assert body["answer"] == ""
        assert body["citations"] == []
        assert "来源" in body["warning"]
