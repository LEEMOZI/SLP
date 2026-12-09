"""E2E 测试：关键路径（客户→咨询→案件→任务→交付）"""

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
            checked_at="2026-12-09T00:00:00.000Z",
            services=[
                ServiceHealth(
                    name="stub",
                    label="测试服务",
                    status="healthy" if healthy else "unavailable",
                    latency_ms=1,
                    detail="服务正常" if healthy else "连接失败",
                    checked_at="2026-12-09T00:00:00.000Z",
                )
            ],
        )


@pytest.fixture
def repository(tmp_path):
    return CaseRepository(tmp_path / "workbench.db")


@pytest.fixture
def client(repository):
    with TestClient(create_app(repository=repository, health_checker=StubHealthChecker())) as test_client:
        yield test_client


def test_e2e_full_workflow(client, tmp_path):
    """完整关键路径：客户→咨询→案件→时间线→首页"""
    repo = CaseRepository(tmp_path / "test.db")
    with TestClient(create_app(repository=repo, health_checker=StubHealthChecker())) as cli:
        # 1. 创建客户
        client_resp = cli.post("/api/clients", json={"name": "测试客户", "type": "individual"})
        assert client_resp.status_code == 201
        client_data = client_resp.json()
        assert client_data["name"] == "测试客户"

        # 2. 创建咨询
        consultation_resp = cli.post(
            "/api/consultations",
            json={
                "title": "合同审查咨询",
                "client_id": client_data["id"],
                "summary": "客户需要审查一份采购合同",
            },
        )
        assert consultation_resp.status_code == 201
        consultation_data = consultation_resp.json()
        assert consultation_data["title"] == "合同审查咨询"

        # 3. 咨询转案件
        convert_resp = cli.post(f"/api/consultations/{consultation_data['id']}/convert")
        assert convert_resp.status_code == 201
        case_data = convert_resp.json()
        assert case_data["name"] == "合同审查咨询"

        # 4. 查询案件时间线
        timeline_resp = cli.get(f"/api/cases/{case_data['id']}/timeline")
        assert timeline_resp.status_code == 200
        timeline_data = timeline_resp.json()
        assert len(timeline_data["items"]) >= 0

        # 5. 查询首页聚合数据
        home_resp = cli.get("/api/home")
        assert home_resp.status_code == 200
        home_data = home_resp.json()
        assert "recent_cases" in home_data
        assert "counts" in home_data

        # 6. 查询案件列表
        cases_resp = cli.get("/api/cases")
        assert cases_resp.status_code == 200
        cases_data = cases_resp.json()
        assert len(cases_data["items"]) > 0

        # 7. 查询案件详情
        case_detail_resp = cli.get(f"/api/cases/{case_data['id']}")
        assert case_detail_resp.status_code == 200
        case_detail_data = case_detail_resp.json()
        assert case_detail_data["name"] == "合同审查咨询"


def test_e2e_template_exports(client, tmp_path):
    """模板导出 E2E 测试"""
    repo = CaseRepository(tmp_path / "test2.db")
    with TestClient(create_app(repository=repo, health_checker=StubHealthChecker())) as cli:
        # 创建案件
        case_resp = cli.post("/api/cases", json={"name": "E2E 测试案件"})
        assert case_resp.status_code == 201
        case_data = case_resp.json()

        # 材料清单导出
        export_resp = cli.post(f"/api/cases/{case_data['id']}/template-exports/material-inventory")
        assert export_resp.status_code == 201
        delivery_data = export_resp.json()
        assert delivery_data["kind"] == "template_export"

        # 下载交付文件
        download_resp = cli.get(f"/api/deliveries/{delivery_data['id']}/download")
        assert download_resp.status_code == 200
        assert download_resp.headers["content-type"] == "application/octet-stream"


def test_e2e_health_check(client, tmp_path):
    """健康检查 E2E 测试"""
    repo = CaseRepository(tmp_path / "test3.db")
    with TestClient(create_app(repository=repo, health_checker=StubHealthChecker())) as cli:
        # 查询健康状态
        health_resp = cli.get("/api/readiness")
        assert health_resp.status_code == 200
        health_data = health_resp.json()
        assert health_data["status"] == "ready"
        assert health_data["can_manage_cases"] is True
        # 检查服务数量（至少有 1 个服务）
        assert "services" in health_data
        assert len(health_data["services"]) > 0
