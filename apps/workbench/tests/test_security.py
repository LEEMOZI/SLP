"""阶段 1.4：工作台 API 内部 token + Host 校验（路线图 1.4 验收：缺 token 返回 401）。"""

import pytest
from fastapi.testclient import TestClient

from apps.workbench.backend.app import create_app
from apps.workbench.backend.cases import CaseRepository
from apps.workbench.backend.health import ReadinessReport, ServiceHealth


class StubHealthChecker:
    def __init__(self, status="ready"):
        self.status = status

    async def check(self):
        healthy = self.status == "ready"
        return ReadinessReport(
            status=self.status,
            can_manage_cases=True,
            available_count=1 if healthy else 0,
            total_count=1,
            checked_at="2026-11-16T00:00:00.000Z",
            services=[
                ServiceHealth(
                    name="stub",
                    label="测试服务",
                    status="healthy" if healthy else "unavailable",
                    latency_ms=1,
                    detail="服务正常" if healthy else "连接失败",
                    checked_at="2026-11-16T00:00:00.000Z",
                )
            ],
        )


@pytest.fixture
def repository(tmp_path):
    return CaseRepository(tmp_path / "workbench.db")


def make_client(repository, monkeypatch, *, token="", hosts=None, base_url="http://testserver"):
    """创建带指定配置的 TestClient，用于安全中间件测试。

    - token: 空串表示未配置（跳过校验）；非空时 /api/* 需要 X-SLP-Token 头
    - hosts: Host 白名单（逗号分隔）；None 使用默认值
    - base_url: TestClient 基地址（影响 Host 头）
    """
    monkeypatch.setenv("SLP_WORKBENCH_TOKEN", token)
    if hosts is not None:
        monkeypatch.setenv("SLP_WORKBENCH_ALLOWED_HOSTS", hosts)
    else:
        monkeypatch.setenv(
            "SLP_WORKBENCH_ALLOWED_HOSTS", "testserver,127.0.0.1:8780,localhost:8780,127.0.0.1,localhost"
        )
    return TestClient(create_app(repository=repository, health_checker=StubHealthChecker()), base_url=base_url)


def test_missing_token_returns_401(repository, monkeypatch):
    """token 已配置但请求缺少头 → 401"""
    client = make_client(repository, monkeypatch, token="s3cret-str0ng-token")
    response = client.get("/api/readiness")
    assert response.status_code == 401
    assert response.json()["detail"] == "缺少或无效的内部 token"


def test_wrong_token_returns_401(repository, monkeypatch):
    """token 已配置但请求头值错误 → 401"""
    client = make_client(repository, monkeypatch, token="s3cret-str0ng-token")
    response = client.get("/api/readiness", headers={"X-SLP-Token": "wrong"})
    assert response.status_code == 401
    assert response.json()["detail"] == "缺少或无效的内部 token"


def test_correct_token_passes(repository, monkeypatch):
    """token 已配置且请求头正确 → 200"""
    client = make_client(repository, monkeypatch, token="s3cret-str0ng-token")
    response = client.get("/api/readiness", headers={"X-SLP-Token": "s3cret-str0ng-token"})
    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_no_token_configured_skips_check(repository, monkeypatch):
    """token 未配置（空串）→ 跳过 /api 校验（开发/测试模式）"""
    client = make_client(repository, monkeypatch, token="")
    response = client.get("/api/readiness")
    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_bad_host_returns_403(repository, monkeypatch):
    """Host 不在白名单 → 403（即使 token 正确）"""
    client = make_client(
        repository,
        monkeypatch,
        token="s3cret-str0ng-token",
        hosts="127.0.0.1:8780,localhost:8780,127.0.0.1,localhost",
        base_url="http://evil.example.com",
    )
    response = client.get("/api/readiness", headers={"X-SLP-Token": "s3cret-str0ng-token"})
    assert response.status_code == 403
    assert response.json()["detail"] == "Host 不在白名单"


def test_good_host_passes(repository, monkeypatch):
    """Host 在白名单 → 通过"""
    client = make_client(repository, monkeypatch, token="s3cret-str0ng-token")
    response = client.get("/api/readiness", headers={"X-SLP-Token": "s3cret-str0ng-token"})
    assert response.status_code == 200


def test_sse_accepts_query_token(repository, monkeypatch):
    """SSE 端点接受 ?token= 查询参数（EventSource 无法设请求头）"""
    # 带 token 的 client；用 tmp 仓库并进入上下文，确保 lifespan 建库（不依赖本机默认数据目录）
    with make_client(repository, monkeypatch, token="s3cret-str0ng-token") as client:
        # 使用不存在的任务 ID 测试（认证在任务查找之前执行）
        response = client.get("/api/tasks/nonexistent-task/stream", params={"token": "s3cret-str0ng-token"})
        # SSE 端点接受 ?token= 查询参数，不应返回 401（认证通过，可能返回 404 任务不存在）
        assert response.status_code != 401, "SSE 端点应接受 ?token= 查询参数"


def test_index_injects_token_meta(repository, monkeypatch, tmp_path):
    """index.html 在 token 配置时注入 <meta name="slp-token">"""
    # 创建临时前端目录
    dist = tmp_path / "frontend"
    dist.mkdir()
    (dist / "assets").mkdir()
    (dist / "index.html").write_text("<html><head><title>Test</title></head><body></body></html>")

    monkeypatch.setenv("SLP_FRONTEND_DIST", str(dist))
    monkeypatch.setenv("SLP_WORKBENCH_TOKEN", "test-token-123")
    monkeypatch.setenv("SLP_WORKBENCH_ALLOWED_HOSTS", "testserver")

    client = make_client(repository, monkeypatch, token="test-token-123")
    response = client.get("/")
    assert response.status_code == 200
    assert 'content="test-token-123"' in response.text
    assert '<meta name="slp-token"' in response.text


def test_index_without_token_serves_static(repository, monkeypatch, tmp_path):
    """token 未配置时返回静态 index.html（不注入 meta）"""
    dist = tmp_path / "frontend"
    dist.mkdir()
    (dist / "assets").mkdir()
    (dist / "index.html").write_text("<html><head><title>Test</title></head><body></body></html>")

    monkeypatch.setenv("SLP_FRONTEND_DIST", str(dist))
    monkeypatch.setenv("SLP_WORKBENCH_TOKEN", "")
    monkeypatch.setenv("SLP_WORKBENCH_ALLOWED_HOSTS", "testserver")

    client = make_client(repository, monkeypatch, token="")
    response = client.get("/")
    assert response.status_code == 200
    assert 'content="test-token-123"' not in response.text
    assert '<meta name="slp-token"' not in response.text
