from fastapi import APIRouter

from ..health import HealthChecker, ReadinessReport


def create_health_router(health_checker: HealthChecker) -> APIRouter:
    router = APIRouter()

    @router.get("/api/readiness", response_model=ReadinessReport)
    async def readiness():
        return await health_checker.check()

    return router
