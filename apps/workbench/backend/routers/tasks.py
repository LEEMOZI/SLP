"""tasks router - 任务管理"""

from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


@router.get("", response_model=dict)
def list_tasks(case_id: str | None = Query(default=None)):
    """列出任务"""
    from .task_service import TaskService

    task_service = TaskService()
    items = task_service.repository.list(case_id=case_id)
    return {"items": items, "total": len(items), "demo_enabled": False}


@router.get("/{task_id}", response_model=dict)
def get_task(task_id: str):
    """获取任务详情"""
    from .task_service import TaskService
    from .tasks import TaskNotFoundError, TaskStateError

    task_service = TaskService()
    try:
        return task_service.repository.get_detail(task_id)
    except (TaskNotFoundError, TaskStateError) as error:
        raise HTTPException(status_code=404, detail=str(error))


@router.post("/{task_id}/cancel", response_model=dict)
def cancel_task(task_id: str):
    """取消任务"""
    from .task_service import TaskService
    from .tasks import TaskNotFoundError, TaskStateError

    task_service = TaskService()
    try:
        return task_service.cancel(task_id)
    except (TaskNotFoundError, TaskStateError) as error:
        raise HTTPException(status_code=404, detail=str(error))


@router.post("/{task_id}/retry", response_model=dict)
async def retry_task(task_id: str, payload: dict | None = None):
    """重试任务"""
    from fastapi import HTTPException

    from .cases import CaseArchivedError
    from .searches import SearchValidationError
    from .summaries import SummaryValidationError
    from .task_service import TaskService
    from .tasks import TaskNotFoundError, TaskStateError

    task_service = TaskService()
    try:
        scope = payload.get("scope") if payload else None
        if scope is not None:
            from .task_service import SearchHandler, SummaryHandler

            task = task_service.repository.get(task_id)
            if task.task_type == "search":
                search_handler = SearchHandler()
                scope = search_handler.normalize_retry(task.case_id, task.input_snapshot, scope)
            elif task.task_type == "summarize":
                summary_handler = SummaryHandler()
                scope = summary_handler.normalize_retry(scope)
        return await task_service.retry(task_id, scope=scope)
    except (SearchValidationError, SummaryValidationError) as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except (TaskNotFoundError, CaseArchivedError, TaskStateError) as error:
        raise HTTPException(status_code=404, detail=str(error))


@router.get("/{task_id}/stream")
async def stream_task(task_id: str):
    """SSE 流式推送任务进度事件，任务终态后关闭连接。"""
    import asyncio
    import json

    from .task_service import TaskService
    from .tasks import TaskNotFoundError, TaskStateError

    task_service = TaskService()

    async def event_generator():
        last_progress = -1
        while True:
            try:
                detail = task_service.repository.get_detail(task_id)
            except (TaskNotFoundError, TaskStateError):
                yield f"data: {json.dumps({'type': 'error', 'message': '任务不存在'})}\n\n"
                return
            progress_changed = (detail.get("progress") or 0) != last_progress
            status_terminal = detail.get("status") in (
                "completed",
                "partial",
                "failed",
                "cancelled",
            )
            if progress_changed or status_terminal:
                last_progress = detail.get("progress") or 0
                yield f"data: {json.dumps(detail, ensure_ascii=False)}\n\n"
            if status_terminal:
                return
            await asyncio.sleep(0.5)

    return StreamingResponse(event_generator(), media_type="text/event-stream")
