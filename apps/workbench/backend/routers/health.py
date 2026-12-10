"""health router - 健康检查和就绪探针"""

from fastapi import APIRouter, Request

from .health import HealthChecker

router = APIRouter(prefix="/api/health", tags=["health"])


@router.get("")
def health_check():
    """健康检查端点"""
    return {"status": "ok"}


@router.get("/readiness")
def readiness_check(request: Request):
    """就绪探针"""
    checker = HealthChecker()
    report = checker.check_readiness()
    return report.model_dump()
