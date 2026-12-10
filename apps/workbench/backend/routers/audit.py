"""H3 审计日志：API 路由"""

from fastapi import APIRouter, HTTPException, Query

from .audit import AuditLogRepository

router = APIRouter(prefix="/api/audit-logs", tags=["audit-logs"])


@router.get("", response_model=list[dict])
def list_audit_logs(
    case_id: str | None = Query(default=None),
    action_type: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    """查询审计日志"""
    repository = AuditLogRepository()

    logs = repository.list_by_case(case_id) if case_id else []

    # 可选过滤
    if action_type:
        logs = [log for log in logs if log.action_type == action_type]

    # 分页
    total = len(logs)
    logs = logs[offset : offset + limit]

    return [log.to_dict() for log in logs]


@router.post("", response_model=dict, status_code=201)
def create_audit_log(payload: dict):
    """创建审计日志（内部使用）"""
    repository = AuditLogRepository()

    actor = payload.get("actor", "system")
    action_type = payload.get("action_type")
    target_entity = payload.get("target_entity")
    target_id = payload.get("target_id")
    case_id = payload.get("case_id")
    diff_snapshot = payload.get("diff_snapshot")

    if not action_type or not target_entity or not target_id:
        raise HTTPException(status_code=422, detail="action_type、target_entity 和 target_id 为必填字段")

    log = repository.insert(
        actor=actor,
        action_type=action_type,
        target_entity=target_entity,
        target_id=target_id,
        case_id=case_id,
        diff_snapshot=diff_snapshot,
    )
    return log.to_dict()
