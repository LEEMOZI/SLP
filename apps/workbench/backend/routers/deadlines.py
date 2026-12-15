from fastapi import APIRouter, HTTPException

from ..deadlines import DeadlineRepository
from ..inbox_items import InboxItemRepository
from ..task_service import TaskService


def create_deadlines_router(
    *,
    deadline_repository: DeadlineRepository,
    task_service: TaskService,
    inbox_item_repository: InboxItemRepository,
) -> APIRouter:
    router = APIRouter()

    @router.get("/api/cases/{case_id}/deadlines", response_model=list[dict])
    def list_deadlines(case_id: str):
        return [d.to_dict() for d in deadline_repository.list_by_case(case_id)]

    @router.post("/api/cases/{case_id}/deadlines", response_model=dict, status_code=201)
    def create_deadline(case_id: str, payload: dict):
        title = (payload.get("title") or "").strip()
        due_date = (payload.get("due_date") or "").strip()
        if not title or not due_date:
            raise HTTPException(status_code=422, detail="title 与 due_date 为必填字段")
        deadline = deadline_repository.create(
            case_id=case_id,
            source_material_id=payload.get("source_material_id"),
            title=title,
            deadline_type=payload.get("deadline_type", "CONTRACTUAL"),
            due_date=due_date,
            reminder_rules=payload.get("reminder_rules"),
            assignee=payload.get("assignee"),
            task_id=payload.get("task_id"),
        )
        return deadline.to_dict()

    @router.patch("/api/cases/{case_id}/deadlines/{deadline_id}", response_model=dict)
    def update_deadline(case_id: str, deadline_id: str, payload: dict):
        if deadline_repository.get(deadline_id) is None:
            raise HTTPException(status_code=404, detail="期限不存在")
        task_id = payload.get("task_id")
        if task_id:
            try:
                linked = task_service.repository.get(task_id)
            except Exception:
                linked = None
            if linked is None or linked.case_id != case_id:
                raise HTTPException(status_code=422, detail="关联任务不存在或不属于该案件")

        deadline = deadline_repository.update(
            deadline_id=deadline_id,
            title=payload.get("title"),
            deadline_type=payload.get("deadline_type"),
            due_date=payload.get("due_date"),
            reminder_rules=payload.get("reminder_rules"),
            is_completed=payload.get("is_completed"),
            assignee=payload.get("assignee"),
            task_id=task_id,
        )
        return deadline.to_dict()

    @router.delete("/api/cases/{case_id}/deadlines/{deadline_id}", status_code=204)
    def delete_deadline(case_id: str, deadline_id: str):
        if not deadline_repository.delete(deadline_id):
            raise HTTPException(status_code=404, detail="期限不存在")
        return None

    @router.get("/api/reminders/unread-count")
    def reminders_unread_count():
        return {"count": deadline_repository.count_unread()}

    @router.get("/api/reminders/reminders", response_model=list[dict])
    def reminders_list():
        return [d.to_dict() for d in deadline_repository.list_all()]

    @router.post("/api/reminders/check-and-notify")
    def reminders_check_and_notify():
        result = inbox_item_repository.refresh()
        created = int(result.get("created") or 0)
        return {
            "status": "ok",
            "message": f"已同步期限与任务提醒，新增 {created} 条通知",
            "created": created,
        }

    return router
