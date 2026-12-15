from fastapi import APIRouter, HTTPException, Query

from ..cases import CaseRepository
from ..timeline import build_page, collect_events, TimelinePage


def create_timeline_router(*, repository: CaseRepository) -> APIRouter:
    router = APIRouter()

    @router.get("/api/cases/{case_id}/timeline", response_model=TimelinePage)
    def case_timeline(
        case_id: str,
        types: str | None = Query(default=None, description="逗号分隔事件类型过滤"),
        cursor: int = Query(default=0, ge=0),
        limit: int = Query(default=50, ge=1, le=200),
    ):
        type_filter = None
        if types:
            type_filter = {item.strip() for item in types.split(",") if item.strip()}
        with repository.connect() as connection:
            events = collect_events(connection, case_id)
        if events is None:
            raise HTTPException(status_code=404, detail="案件不存在")
        return build_page(events, types=type_filter, cursor=cursor, limit=limit)

    return router
