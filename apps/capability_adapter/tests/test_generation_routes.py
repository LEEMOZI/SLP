"""契约测试：/v1/reviews 与 /v1/litigation 必须真正等待模型调用并返回可序列化结果。"""

from fastapi.testclient import TestClient

import apps.capability_adapter.litigation_generator as litigation_module
import apps.capability_adapter.review_generator as review_module
from apps.capability_adapter.app import create_app
from apps.capability_adapter.litigation_generator import LitigationGenerator
from apps.capability_adapter.review_generator import ReviewGenerator
from apps.capability_adapter.summarizer import SummarySettings

EMPTY_RETRIEVAL = {"items": [], "source": "law", "total": 0}


def _settings() -> SummarySettings:
    return SummarySettings(
        provider="openai-compatible",
        openai_base_url="http://127.0.0.1:9/v1",
        openai_model="fake-model",
        openai_api_key="test-key",
        quality_model="",
        timeout_s=5.0,
        fallback_to_extractive=True,
    )


def test_review_and_litigation_generators_return_awaited_results(tmp_path, monkeypatch):
    monkeypatch.setenv("SLP_JUDGMENT_DB_DIR", str(tmp_path))
    monkeypatch.setenv("SLP_JUDGMENT_BLOB_DIR", str(tmp_path))
    monkeypatch.setattr(review_module, "retrieval_search", lambda *_args, **_kwargs: EMPTY_RETRIEVAL)
    monkeypatch.setattr(litigation_module, "retrieval_search", lambda *_args, **_kwargs: EMPTY_RETRIEVAL)

    review_generator = ReviewGenerator(settings=_settings(), retriever=None)

    async def fake_review_llm(*_args, **_kwargs):
        return "经审查，合同存在付款条款风险。"

    monkeypatch.setattr(review_generator, "_call_llm", fake_review_llm)

    litigation_generator = LitigationGenerator(settings=_settings(), retriever=None)

    async def fake_litigation_llm(*_args, **_kwargs):
        return "民事起诉状\n原告：星河科技有限公司"

    monkeypatch.setattr(litigation_generator, "_call_llm", fake_litigation_llm)

    client = TestClient(
        create_app(
            review_generator=review_generator,
            litigation_generator=litigation_generator,
        )
    )

    review = client.post(
        "/v1/reviews",
        json={"material_text": "第一条 付款条款：签约后付款。", "contract_type": "服务合同"},
    )
    assert review.status_code == 200, review.text
    assert review.json()["ok"] is True
    assert review.json()["report"].startswith("经审查")

    litigation = client.post(
        "/v1/litigation",
        json={"doc_type": "complaint", "title": "民事起诉状", "facts": "被告逾期交付合同管理系统。"},
    )
    assert litigation.status_code == 200, litigation.text
    assert litigation.json()["document"].startswith("民事起诉状")


def test_numbered_risks_and_shared_evidence():
    hit = {
        "results": [
            {
                "title": "民法典 第十条",
                "content": "处理民事纠纷",
                "locator": {"article": "第十条", "page": 3},
                "source_ref": {"chunk_id": "abc"},
            }
        ]
    }
    for module in (review_module, litigation_module):
        pack = module.build_evidence_pack(hit)
        assert pack[0]["article"] == 10
        assert pack[0]["source_ref"]["chunk_id"] == "abc"
        assert "[[L1]] 《民法典》第10条" in module.build_evidence_context(hit)
    risks = review_module.parse_risks_from_body(
        "高危\n1. 风险条款：付款无日期\n2. 风险说明：日期缺失\n3. 修改建议：补充日期"
    )
    assert risks[0]["risk_issue"] == "日期缺失"


def test_http_sources_do_not_cross(monkeypatch):
    import asyncio
    import json

    import httpx
    import pytest

    from apps.capability_adapter.http_retriever import HTTPRetriever

    monkeypatch.setenv("SLP_LAW_SEARCH_URL", "http://127.0.0.1:9/")
    engine = HTTPRetriever()
    engine._law_token = "sample"

    async def exercise():
        async def handle(request):
            assert request.url.path == "/search"
            source = json.loads(request.content)["source"]
            return httpx.Response(
                200,
                json={
                    "source": "law" if source == "reference" else source,
                    "status": "success",
                    "results": [{"title": source}],
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:

            async def get_client():
                return client

            monkeypatch.setattr(engine, "_get_client", get_client)
            assert (await engine.search_cases("test"))[0][0]["title"] == "guiding_cases"
            with pytest.raises(RuntimeError):
                await engine.search_reference("test")

    asyncio.run(exercise())


def test_model_requests_hold_their_own_profile(tmp_path, monkeypatch):
    import json

    path = tmp_path / "model.json"
    monkeypatch.setenv("SLP_MODEL_CONFIG_FILE", str(path))
    monkeypatch.delenv("SLP_SUMMARY_OPENAI_BASE_URL", raising=False)
    monkeypatch.delenv("SLP_SUMMARY_OPENAI_MODEL", raising=False)
    instances = []

    async def observe(self, payload):
        instances.append(self)
        return {"profile": self.settings.openai_model}

    monkeypatch.setattr(ReviewGenerator, "generate", observe)

    def select(mode):
        path.write_text(json.dumps({"mode": mode, mode: {"base_url": "http://127.0.0.1:9/v1", "model": mode}}))

    select("cloud")
    with TestClient(create_app()) as client:
        for mode in ["cloud", "local"]:
            select(mode)
            assert client.post("/v1/reviews", json={"material_text": "合成合同"}).json()["profile"] == mode
        assert instances[0].settings.openai_model == "cloud"
        assert instances[1].settings.openai_model == "local"
        path.write_text("{")
        assert client.post("/v1/reviews", json={"material_text": "合成合同"}).status_code == 503
        assert len(instances) == 2
