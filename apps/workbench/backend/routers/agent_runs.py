import fcntl
import hashlib
import logging
from collections.abc import Callable

from fastapi import APIRouter, HTTPException, Query

from ..agent_runtime.handler import RunNodeContext
from ..agent_runtime.model_client import AgentModelClient
from ..agent_runtime.runtime import AgentRuntime
from ..agent_runtime.schemas import (
    AgentEventList,
    AgentResumeRequest,
    AgentRunDetail,
    AgentRunList,
)
from ..agent_runtime.store import AgentRunStore
from ..agent_runtime.tools import AgentTools
from ..agent_runtime.workflows.contract_review import ContractReviewGraphContext
from ..agent_runtime.workflows.litigation_draft import LitigationDraftGraphContext
from ..audit import AuditLogRepository
from ..cases import CaseArchivedError, utc_now
from ..contract_reviews import (
    ContractReviewConfirmationError,
    ContractReviewNotFoundError,
    ContractReviewRepository,
    ContractReviewValidationError,
    VersionConflict,
)
from ..inbox_items import InboxItemRepository
from ..litigation_documents import (
    LitigationDocumentConfirmationError,
    LitigationDocumentNotFoundError,
    LitigationDocumentRepository,
    LitigationDocumentValidationError,
)
from ..task_service import TaskService
from ..tasks import TaskCaseNotFoundError


def create_agent_runs_router(
    *,
    app_state,
    agent_store: AgentRunStore,
    agent_runtime: AgentRuntime,
    agent_tools: AgentTools,
    agent_model_client: AgentModelClient,
    contract_review_repository: ContractReviewRepository,
    litigation_document_repository: LitigationDocumentRepository,
    task_service: TaskService,
    audit_repository: AuditLogRepository,
    inbox_item_repository: InboxItemRepository,
    raise_review_error: Callable[[Exception], None],
    raise_litigation_error: Callable[[Exception], None],
) -> APIRouter:
    router = APIRouter()

    @router.get("/api/reviews/{review_id}/agent-run", response_model=AgentRunDetail)
    def get_review_agent_run(review_id: str):
        run = agent_store.find_by_review(review_id)
        if run is None:
            raise HTTPException(status_code=404, detail="该合同审查尚无 Agent 运行记录")
        return AgentRunDetail(run=run, events=agent_store.list_events(run.id))

    @router.get("/api/agent-runs", response_model=AgentRunList)
    def list_agent_runs(
        status: str | None = Query(default=None),
        workflow: str | None = Query(default=None),
        case_id: str | None = Query(default=None),
        limit: int = Query(default=50, ge=1, le=200),
        offset: int = Query(default=0, ge=0),
    ):
        items = agent_store.list_runs(
            status=status,
            workflow=workflow,
            case_id=case_id,
            limit=limit,
            offset=offset,
        )
        total = agent_store.count_runs(status=status, workflow=workflow, case_id=case_id)
        counts = agent_store.count_by_status(workflow=workflow, case_id=case_id)
        return AgentRunList(items=items, total=total, counts=counts)

    @router.get("/api/agent-runs/{run_id}", response_model=AgentRunDetail)
    def get_agent_run(run_id: str):
        run = agent_store.find_run(run_id)
        if run is None:
            raise HTTPException(status_code=404, detail="Agent 运行记录不存在")
        return AgentRunDetail(run=run, events=agent_store.list_events(run_id))

    @router.get("/api/agent-runs/{run_id}/events", response_model=AgentEventList)
    def list_agent_run_events(run_id: str, limit: int = Query(default=200, ge=1, le=500)):
        if agent_store.find_run(run_id) is None:
            raise HTTPException(status_code=404, detail="Agent 运行记录不存在")
        items = agent_store.list_events(run_id, limit=limit)
        return AgentEventList(items=items, total=agent_store.count_events(run_id))

    @router.post("/api/agent-runs/{run_id}/resume", response_model=AgentRunDetail)
    async def resume_agent_run(run_id: str, payload: AgentResumeRequest):
        return await decide(run_id, payload)

    async def decide(run_id, payload, source="agent", replay_id=None):
        # File lock is released by the OS on process exit, including SIGKILL.
        lockname = hashlib.sha256(run_id.encode()).hexdigest()
        locks = agent_store.db_path.parent / "approval-locks"
        locks.mkdir(mode=0o700, exist_ok=True)
        with (locks / lockname).open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as error:
                raise HTTPException(409, "审批正在处理") from error
            if not agent_store.find_run(run_id):
                raise HTTPException(404, "Agent 运行记录不存在")
            if replay_id:
                if not any(row["decision_id"] == replay_id for row in agent_store.pending_decisions()):
                    return
                decision_id = replay_id
            else:
                decision_id = agent_store.reserve_decision(run_id, payload.model_dump_json(), source)
            try:
                return await apply_decision(run_id, payload, source, decision_id)
            except (HTTPException, VersionConflict) as error:
                if (
                    not replay_id
                    and (isinstance(error, VersionConflict) or error.status_code < 500)
                    and agent_store.get_run(run_id).status == "waiting_approval"
                ):
                    agent_store.finish_decision(decision_id)
                raise

    async def recover_decisions():
        for item in agent_store.pending_decisions():
            try:
                await decide(
                    item["run_id"],
                    AgentResumeRequest.model_validate_json(item["request"]),
                    item["source"],
                    item["decision_id"],
                )
            except Exception:
                logging.getLogger(__name__).exception("待核对审批 %s", item["decision_id"])

    app_state.recover_decisions = recover_decisions
    app_state.decide = decide

    async def apply_decision(run_id, payload, source, decision_id):
        approval = {**payload.model_dump(), "decision_id": decision_id, "source": source}
        target = "approved" if payload.decision == "approve" else "rejected"
        run = agent_store.find_run(run_id)
        if run is None:
            raise HTTPException(status_code=404, detail="Agent 运行记录不存在")
        if run.status not in ("waiting_approval", target):
            raise HTTPException(status_code=409, detail="Agent 运行不在等待审批状态")
        node_context = RunNodeContext(agent_store, run.id)
        if run.workflow == "contract_review":
            review_id = run.review_id or str(run.input_snapshot.get("review_id") or "")
            if not review_id:
                raise HTTPException(status_code=409, detail="Agent 运行缺少合同审查标识")
            try:
                detail = contract_review_repository.detail(review_id)
                current_version_id = detail.current_version.id if detail.current_version else None
                expected_version_id = run.state.get("version_id") or (run.result or {}).get("version_id")
                if (
                    run.status == "waiting_approval"
                    and payload.decision == "approve"
                    and (not expected_version_id or expected_version_id != current_version_id)
                ):
                    raise HTTPException(status_code=409, detail="合同审查已产生新版本，请重新发起 Agent 审查")
                if run.status == "waiting_approval" and payload.decision == "approve":
                    already_confirmed = (
                        detail.current_version is not None and detail.current_version.status == "confirmed"
                    )
                    if not already_confirmed:
                        contract_review_repository.require_case(detail.review.case_id, writable=True)
                        contract_review_repository.confirm(review_id, expected_version_id=expected_version_id)
            except ContractReviewConfirmationError as error:
                raise_review_error(error)
            except (
                ContractReviewNotFoundError,
                ContractReviewValidationError,
                TaskCaseNotFoundError,
                CaseArchivedError,
            ) as error:
                raise_review_error(error)

            decision_result = {
                "run_id": run.id,
                "review_id": review_id,
                "version_id": expected_version_id,
                "approval": approval,
                "requires_approval": True,
            }
            graph_context = ContractReviewGraphContext(
                reviews=contract_review_repository,
                audit=audit_repository,
                store=agent_store,
                tools=agent_tools,
                model=agent_model_client,
                node_context=node_context,
                run_id=run.id,
                task_id=run.task_id,
                attempt_id=run.attempt_id,
            )
            action_label = "合同审查"
            decision_subject = "审查"
        elif run.workflow == "litigation_draft":
            document_id = run.document_id or str(run.input_snapshot.get("document_id") or "")
            if not document_id:
                raise HTTPException(status_code=409, detail="Agent 运行缺少法律文书标识")
            try:
                detail = litigation_document_repository.detail(document_id)
                current_version_id = detail.current_version.id if detail.current_version else None
                expected_version_id = run.state.get("version_id") or (run.result or {}).get("version_id")
                if (
                    run.status == "waiting_approval"
                    and payload.decision == "approve"
                    and (not expected_version_id or expected_version_id != current_version_id)
                ):
                    raise HTTPException(status_code=409, detail="法律文书已产生新版本，请重新发起 Agent 起草")
                if run.status == "waiting_approval" and payload.decision == "approve":
                    already_confirmed = (
                        detail.current_version is not None and detail.current_version.status == "confirmed"
                    )
                    if not already_confirmed:
                        litigation_document_repository.require_case(detail.document.case_id, writable=True)
                        litigation_document_repository.confirm(document_id, expected_version_id=expected_version_id)
            except LitigationDocumentConfirmationError as error:
                raise_litigation_error(error)
            except (
                LitigationDocumentNotFoundError,
                LitigationDocumentValidationError,
                TaskCaseNotFoundError,
                CaseArchivedError,
            ) as error:
                raise_litigation_error(error)

            decision_result = {
                "run_id": run.id,
                "document_id": document_id,
                "version_id": expected_version_id,
                "approval": approval,
                "requires_approval": True,
            }
            graph_context = LitigationDraftGraphContext(
                documents=litigation_document_repository,
                audit=audit_repository,
                store=agent_store,
                tools=agent_tools,
                model=agent_model_client,
                node_context=node_context,
                run_id=run.id,
                task_id=run.task_id,
                attempt_id=run.attempt_id,
            )
            action_label = "法律文书"
            decision_subject = "起草"
        else:
            raise HTTPException(status_code=400, detail=f"不支持的 Agent 工作流：{run.workflow}")

        decided_status = "approved" if payload.decision == "approve" else "rejected"
        decided_run = (
            run
            if run.status == target
            else agent_store.update_run(
                run.id,
                status=decided_status,
                result={**(run.result or {}), **decision_result},
                finished_at=utc_now(),
            )
        )
        if not agent_store.has_event(run.id, "approval_recorded"):
            agent_store.append_event(
                run.id,
                event_type="approval_recorded",
                message=(
                    f"律师已确认 Agent {action_label}草稿"
                    if payload.decision == "approve"
                    else f"律师已驳回 Agent {action_label}草稿"
                ),
                node="approval",
                payload=approval,
            )
        task_service.repository.record_agent_decision(
            run.task_id,
            run.attempt_id,
            result={**(decided_run.result or {}), "approval": approval},
            stage=(
                f"Agent {decision_subject}已通过"
                if payload.decision == "approve"
                else f"Agent {decision_subject}已驳回"
            ),
            detail=payload.comment or ("律师已确认采用草稿" if payload.decision == "approve" else "律师已驳回草稿"),
        )
        inbox_item_repository.mark_ref_done("agent_run", run.id)
        if agent_store.has_event(run.id, "run_completed"):
            agent_store.finish_decision(decision_id)
            return AgentRunDetail(run=decided_run, events=agent_store.list_events(run.id))
        try:
            execution = await agent_runtime.resume(
                workflow=run.workflow,
                thread_id=run.thread_id,
                value={"decision": payload.decision, "comment": payload.comment},
                graph_context=graph_context,
                node_context=node_context,
            )
        except Exception as error:
            agent_store.append_event(
                run.id,
                event_type="approval_resume_warning",
                message=f"审批已记录，但工作流收尾失败：{type(error).__name__}",
                node="approval",
                payload={"decision": payload.decision},
            )
        else:
            final_result = execution.state.get("result")
            if isinstance(final_result, dict) and final_result:
                decided_run = agent_store.update_run(
                    run.id,
                    state=execution.state.get("compact_state") or run.state,
                    result={**final_result, "approval": approval},
                )
                agent_store.append_event(
                    run.id,
                    event_type="run_completed",
                    message=f"Agent {action_label}审批流程完成",
                    node="finalize",
                    payload={
                        "decision": payload.decision,
                        "version_id": final_result.get("version_id"),
                    },
                )
                agent_store.finish_decision(decision_id)
        return AgentRunDetail(run=decided_run, events=agent_store.list_events(run.id))

    return router
