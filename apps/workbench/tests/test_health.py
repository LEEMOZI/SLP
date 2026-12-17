import asyncio

import httpx
from conftest import StubHealthChecker
from fastapi.testclient import TestClient

from apps.workbench.backend.app import create_app
from apps.workbench.backend.health import HealthChecker, ServiceTarget


def test_meta_reports_version_and_device(client):
    body = client.get("/api/meta").json()
    assert body["version"]
    assert body["name"] == "SLP"
    assert body["device"]
    assert body["released_at"]
    assert body["workspace_id"] and body["workspace_id"] == client.get("/api/meta").json()["workspace_id"]


def test_readiness_degradation_does_not_block_case_management(client, repository):
    with TestClient(create_app(repository=repository, health_checker=StubHealthChecker("degraded"))) as degraded_client:
        response = degraded_client.get("/api/readiness")
        assert response.status_code == 200
        assert response.json()["status"] == "degraded"
        assert response.json()["can_manage_cases"] is True
        assert degraded_client.post("/api/cases", json={"name": "降级模式案件"}).status_code == 201


def test_health_checker_reports_partial_failure():
    def handler(request):
        if request.url.host == "healthy":
            return httpx.Response(200, json={"status": "ok"})
        raise httpx.ConnectError("connection refused", request=request)

    checker = HealthChecker(
        targets=[
            ServiceTarget("healthy", "正常服务", "http://healthy/health"),
            ServiceTarget("down", "离线服务", "http://down/health"),
        ],
        transport=httpx.MockTransport(handler),
    )
    report = asyncio.run(checker.check())
    assert report.status == "degraded"
    assert report.available_count == 1
    assert report.total_count == 2
    assert report.can_manage_cases is True
    assert [service.status for service in report.services] == ["healthy", "unavailable"]
    assert "连接失败" in report.services[1].detail


def test_health_checker_reports_loaded_model():
    def handler(_):
        return httpx.Response(
            200,
            json={
                "data": [
                    {
                        "id": "qwen/qwen3.6-35b-a3b",
                        "loaded_instances": [{"id": "loaded"}],
                    }
                ]
            },
        )

    checker = HealthChecker(
        targets=[ServiceTarget("lm-studio", "本地模型", "http://model/api/v0/models")],
        transport=httpx.MockTransport(handler),
    )
    report = asyncio.run(checker.check())
    assert report.status == "ready"
    assert report.services[0].detail == "已加载：qwen/qwen3.6-35b-a3b"


# ---------------------------------------------------------------------------
# R1 安全项 10：健康四状态（服务可达 / 数据库可用 / 模型可用 / 数据新鲜度）
# ---------------------------------------------------------------------------

import sqlite3  # noqa: E402
from datetime import datetime, timedelta, UTC  # noqa: E402

from apps.workbench.backend.app import (  # noqa: E402
    startup_selfcheck,
    StartupCheckError,
)


def _freshness_iso(days_ago: int) -> str:
    stamp = datetime.now(UTC) - timedelta(days=days_ago)
    return stamp.isoformat(timespec="seconds").replace("+00:00", "Z")


def _four_state_checker(tmp_path, law_data=None, docs_total=None, freshness_days=30):
    def handler(request):
        if request.url.host == "law":
            payload = {"ok": True, "service": "law-search-mcp"}
            if law_data is not None:
                payload["data"] = law_data
            return httpx.Response(200, json=payload)
        if request.url.host == "judgment":
            payload = {"service": "judgment-search", "status": "ok"}
            if docs_total is not None:
                payload.update({"years": 37, "docs_total": docs_total})
            return httpx.Response(200, json=payload)
        if request.url.host == "model":
            return httpx.Response(
                200,
                json={"data": [{"id": "qwen3.6-35b-a3b", "loaded_instances": [{}]}]},
            )
        raise httpx.ConnectError("connection refused", request=request)

    db_path = tmp_path / "workbench.db"
    connection = sqlite3.connect(db_path)
    connection.execute("SELECT 1")
    connection.close()
    return HealthChecker(
        targets=[
            ServiceTarget("law-search", "法规检索", "http://law/health"),
            ServiceTarget("judgment-search", "类案检索", "http://judgment/health"),
            ServiceTarget("session-storage", "会话存储", "http://down/health"),
            ServiceTarget("lm-studio", "本地模型", "http://model/api/v0/models"),
        ],
        transport=httpx.MockTransport(handler),
        db_path=db_path,
        freshness_days=freshness_days,
    )


def test_four_state_dimensions_all_ok(tmp_path):
    checker = _four_state_checker(
        tmp_path,
        law_data={"vector_store_modified_at": _freshness_iso(2)},
        docs_total=68_627_941,
    )
    report = asyncio.run(checker.check())
    by_name = {d.name: d for d in report.dimensions}
    assert set(by_name) == {"database", "model", "data_freshness"}
    assert by_name["database"].status == "ok"
    assert by_name["model"].status == "ok"
    assert "已加载" in by_name["model"].detail
    assert by_name["data_freshness"].status == "ok"
    assert "2 天前" in by_name["data_freshness"].detail
    assert "68,627,941" in by_name["data_freshness"].detail


def test_data_freshness_degrades_on_stale_vector_store(tmp_path):
    checker = _four_state_checker(
        tmp_path,
        law_data={"vector_store_modified_at": _freshness_iso(90)},
        docs_total=68_627_941,
    )
    report = asyncio.run(checker.check())
    freshness = next(d for d in report.dimensions if d.name == "data_freshness")
    assert freshness.status == "degraded"
    assert "90 天未更新" in freshness.detail


def test_data_freshness_unknown_without_signals(tmp_path):
    checker = _four_state_checker(tmp_path)
    report = asyncio.run(checker.check())
    freshness = next(d for d in report.dimensions if d.name == "data_freshness")
    assert freshness.status == "unknown"


def test_database_dimension_unavailable_when_file_missing(tmp_path):
    checker = HealthChecker(
        targets=[],
        db_path=tmp_path / "missing.db",
    )
    report = asyncio.run(checker.check())
    database = next(d for d in report.dimensions if d.name == "database")
    assert database.status == "unavailable"


# ---------------------------------------------------------------------------
# R1 安全项 10：启动自检（危险组合拒绝启动）
# ---------------------------------------------------------------------------


def test_startup_selfcheck_passes_loopback_without_token(tmp_path):
    db_path = tmp_path / "workbench.db"
    startup_selfcheck(data_dir=tmp_path, db_path=db_path)  # 不抛即通过
    assert db_path.exists()


def test_startup_selfcheck_refuses_remote_adapter_without_token(tmp_path):
    try:
        startup_selfcheck(
            data_dir=tmp_path,
            db_path=tmp_path / "workbench.db",
            adapter_url="http://192.168.8.10:8790",
            adapter_token="",
        )
    except StartupCheckError as error:
        assert "拒绝启动" in str(error)
    else:
        raise AssertionError("非回环 + 空 token 应拒绝启动")


def test_startup_selfcheck_refuses_weak_token(tmp_path):
    for weak in ("local-internal-token", "abcd1234ef", "short"):
        try:
            startup_selfcheck(
                data_dir=tmp_path,
                db_path=tmp_path / "workbench.db",
                adapter_url="http://100.66.217.64:8790",
                adapter_token=weak,
            )
        except StartupCheckError:
            continue
        raise AssertionError(f"弱 token 应拒绝启动：{weak}")


def test_startup_selfcheck_accepts_strong_token_on_remote(tmp_path):
    strong = "a" * 32
    startup_selfcheck(
        data_dir=tmp_path,
        db_path=tmp_path / "workbench.db",
        adapter_url="http://100.66.217.64:8790",
        adapter_token=strong,
    )


# ---------------------------------------------------------------------------
# R1 安全项 10：/api/capabilities 白名单脱敏
# ---------------------------------------------------------------------------


class StubCapabilityGateway:
    def __init__(self, payload):
        self.payload = payload

    async def capabilities(self):
        return self.payload

    async def close(self):
        return None


def test_capabilities_response_is_sanitized(repository):
    leaky_payload = {
        "version": "0.3.0",
        "parser": {
            "formats": ["pdf", "docx"],
            "version": "2",
            "ocr_available": False,
            "limits": {"max_file_bytes": 1},
            "material_root": "/Users/simon/secret-root",
        },
        "sources": [{"id": "law", "status": "lazy"}],
        "summary": {"default_provider": "builtin-extractive"},
        "env": {"SLP_CAPABILITY_ADAPTER_TOKEN": "should-not-leak"},
        "paths": {"data_dir": "/Users/simon/.slp-workbench"},
    }
    gateway = StubCapabilityGateway(leaky_payload)
    with TestClient(create_app(repository=repository, capability_gateway=gateway)) as test_client:
        response = test_client.get("/api/capabilities")
    assert response.status_code == 200
    body = response.json()
    assert body["parser"]["formats"] == ["pdf", "docx"]
    assert "material_root" not in body["parser"]
    assert "env" not in body and "paths" not in body
    serialized = str(body)
    assert "should-not-leak" not in serialized
    assert "secret-root" not in serialized
    assert "slp-workbench" not in serialized
