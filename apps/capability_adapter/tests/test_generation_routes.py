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
