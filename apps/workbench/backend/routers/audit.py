from fastapi import APIRouter, HTTPException, Query

from ..audit import AuditLogRepository


def create_audit_router(*, audit_repository: AuditLogRepository) -> APIRouter:
    router = APIRouter()

    @router.get("/api/audit-logs", response_model=list[dict])
    def list_audit_logs(
        case_id: str | None = Query(default=None),
        action_type: str | None = Query(default=None),
        limit: int = Query(default=50, ge=1, le=200),
        offset: int = Query(default=0, ge=0),
    ):
        if case_id:
            logs = audit_repository.list_by_case(case_id, limit=limit, offset=offset)
        else:
            logs = audit_repository.list_recent(limit=limit, offset=offset)
        if action_type:
            logs = [log for log in logs if log.action_type == action_type]
        return [log.to_dict() for log in logs]

    @router.post("/api/audit-logs", response_model=dict, status_code=201)
    def create_audit_log(payload: dict):
        action_type = payload.get("action_type")
        target_entity = payload.get("target_entity")
        target_id = payload.get("target_id")
        if not action_type or not target_entity or not target_id:
            raise HTTPException(
                status_code=422,
                detail="action_type、target_entity 与 target_id 为必填字段",
            )
        log = audit_repository.insert(
            actor=payload.get("actor", "system"),
            action_type=action_type,
            target_entity=target_entity,
            target_id=target_id,
            case_id=payload.get("case_id"),
            diff_snapshot=payload.get("diff_snapshot"),
        )
        return log.to_dict()

    return router
