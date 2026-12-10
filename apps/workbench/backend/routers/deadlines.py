"""H1 期限中心：API 路由"""

from fastapi import APIRouter, HTTPException

from .db import connect as db_connect
from .deadlines import DeadlineRepository

router = APIRouter(prefix="/api/cases/{case_id}/deadlines", tags=["deadlines"])


@router.get("", response_model=list[dict])
def list_deadlines(case_id: str):
    """列出案件的期限"""
    repository = DeadlineRepository()

    # 验证案件存在
    from .cases import CaseRepository

    case_repo = CaseRepository(db_path=db_connect)
    if case_repo.get(case_id) is None:
        raise HTTPException(status_code=404, detail="案件不存在")

    deadlines = repository.list_by_case(case_id)
    return [d.to_dict() for d in deadlines]


@router.post("", response_model=dict, status_code=201)
def create_deadline(case_id: str, payload: dict):
    """创建期限"""
    repository = DeadlineRepository()

    # 验证案件存在
    from .cases import CaseRepository

    case_repo = CaseRepository(db_path=db_connect)
    if case_repo.get(case_id) is None:
        raise HTTPException(status_code=404, detail="案件不存在")

    title = payload.get("title")
    if not title:
        raise HTTPException(status_code=422, detail="标题不能为空")

    due_date = payload.get("due_date", "")
    deadline_type = payload.get("deadline_type", "CONTRACTUAL")
    reminder_rules = payload.get("reminder_rules", ["30d", "7d", "1d"])
    assignee = payload.get("assignee")
    source_material_id = payload.get("source_material_id")

    deadline = repository.create(
        case_id=case_id,
        source_material_id=source_material_id,
        title=title,
        deadline_type=deadline_type,
        due_date=due_date,
        reminder_rules=reminder_rules,
        assignee=assignee,
    )
    return deadline.to_dict()


@router.patch("/{deadline_id}", response_model=dict)
def update_deadline(case_id: str, deadline_id: str, payload: dict):
    """更新期限"""
    repository = DeadlineRepository()

    # 验证期限存在
    deadline = repository.get(deadline_id)
    if deadline is None:
        raise HTTPException(status_code=404, detail="期限不存在")

    # 验证属于当前案件
    if deadline.case_id != case_id:
        raise HTTPException(status_code=404, detail="期限不属于当前案件")

    title = payload.get("title")
    deadline_type = payload.get("deadline_type")
    due_date = payload.get("due_date")
    reminder_rules = payload.get("reminder_rules")
    is_completed = payload.get("is_completed")
    assignee = payload.get("assignee")

    deadline = repository.update(
        deadline_id=deadline_id,
        title=title,
        deadline_type=deadline_type,
        due_date=due_date,
        reminder_rules=reminder_rules,
        is_completed=is_completed,
        assignee=assignee,
    )
    return deadline.to_dict()


@router.delete("/{deadline_id}", status_code=204)
def delete_deadline(case_id: str, deadline_id: str):
    """删除期限"""
    repository = DeadlineRepository()

    # 验证期限存在
    deadline = repository.get(deadline_id)
    if deadline is None:
        raise HTTPException(status_code=404, detail="期限不存在")

    # 验证属于当前案件
    if deadline.case_id != case_id:
        raise HTTPException(status_code=404, detail="期限不属于当前案件")

    repository.delete(deadline_id)
    return None
