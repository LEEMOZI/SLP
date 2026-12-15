"""模型用量统计路由。"""

from fastapi import APIRouter, Query

from ..usage import load_usage_events, summarize_usage


def create_usage_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/usage")
    def get_usage(range: str = Query(default="30d", pattern="^(7d|30d|90d|all)$")):
        return summarize_usage(load_usage_events(), range)

    return router
