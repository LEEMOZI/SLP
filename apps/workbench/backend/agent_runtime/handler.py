"""合同审查 Agent 任务执行器：把 LangGraph 工作流接入现有 TaskService。"""

from __future__ import annotations

import logging
from typing import Any

from ..audit import AuditLogRepository
from ..cases import utc_now
from ..contract_reviews import ContractReviewRepository, ContractReviewValidationError
from ..inbox_items import InboxItemRepository
from ..task_service import TaskCancelled, TaskExecutionContext
from ..tasks import TaskOutcome, TaskRepository
from .clauses import CLAUSE_PARSER_VERSION
from .errors import AgentBusinessValidationError, AgentCancelled, AgentRuntimeError
from .model_client import AgentModelClient
from .runtime import AgentRuntime
from .store import AgentRunStore
from .tools import AgentTools
from .workflows.contract_review import ContractReviewGraphContext


class TaskNodeContext:
    """把图节点进度/事件写回 SLP 任务与 Agent 运行记录。"""

    def __init__(self, task_context: TaskExecutionContext, store: AgentRunStore, run_id: str) -> None:
        self.task_context = task_context
        self.store = store
        self.run_id = run_id

    async def report(
        self,
        *,
        stage: str,
        detail: str,
        progress: int | None = None,
        result: dict[str, Any] | None = None,
    ) -> None:
        await self.task_context.report(
            current_stage=stage,
            progress_detail=detail,
            progress=progress,
            result=result,
        )

    async def event(
        self,
        *,
        event_type: str,
        message: str,
        node: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> None:
        self.store.append_event(
            self.run_id,
            event_type=event_type,
            message=message,
            node=node,
            payload=payload,
        )

    def check_cancel(self) -> None:
        if self.task_context.repository.is_cancellation_requested(
            self.task_context.task_id,
            self.task_context.attempt_id,
        ):
            raise TaskCancelled(self.task_context.task_id)


class RunNodeContext:
    """审批恢复时没有活跃任务上下文，只把进度与事件写回 Agent 运行记录。"""

    def __init__(self, store: AgentRunStore, run_id: str) -> None:
        self.store = store
        self.run_id = run_id

    async def report(
        self,
        *,
        stage: str,
        detail: str,
        progress: int | None = None,
        result: dict[str, Any] | None = None,
    ) -> None:
        self.store.append_event(
            self.run_id,
            event_type="progress",
            message=detail,
            node=None,
            payload={"stage": stage, "progress": progress},
        )

    async def event(
        self,
        *,
        event_type: str,
        message: str,
        node: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> None:
        self.store.append_event(
            self.run_id,
            event_type=event_type,
            message=message,
            node=node,
            payload=payload,
        )

    def check_cancel(self) -> None:
        return None


class AgentReviewHandler:
    def __init__(
        self,
        reviews: ContractReviewRepository,
        tasks: TaskRepository,
        store: AgentRunStore,
        runtime: AgentRuntime,
        tools: AgentTools,
        model: AgentModelClient,
        audit: AuditLogRepository | None = None,
        inbox: InboxItemRepository | None = None,
    ) -> None:
        self.reviews = reviews
        self.tasks = tasks
        self.store = store
        self.runtime = runtime
        self.tools = tools
        self.model = model
        self.audit = audit
        self.inbox = inbox

    def prepare(self, review_id: str) -> dict[str, Any]:
        detail = self.reviews.detail(review_id)
        review = detail.review
        self.reviews.require_case(review.case_id, writable=True)
        material_text = self.reviews.resolve_material_text(review.material_id, review.case_id)
        if not material_text.strip():
            raise ContractReviewValidationError("材料尚未解析完成或无可用文本")
        return {
            "review_id": review.id,
            "material_id": review.material_id,
            "material_text": material_text,
            "contract_type": review.contract_type,
            "focus_points": review.focus_points,
            "base_version_id": review.current_version_id,
        }

    def normalize_retry(self, scope: dict[str, Any] | None) -> dict[str, Any] | None:
        if scope is not None:
            raise ContractReviewValidationError("Agent 合同审查重试沿用原输入快照，暂不支持修改输入")
        return None

    async def __call__(self, context: TaskExecutionContext, input_snapshot: dict[str, Any]) -> TaskOutcome:
        review_id = str(input_snapshot.get("review_id") or "")
        detail = self.reviews.detail(review_id)
        task = self.tasks.get(context.task_id)
        if task.case_id != detail.review.case_id:
            raise ContractReviewValidationError("合同审查与任务不属于同一案件")

        run = self.store.create_run(
            task_id=context.task_id,
            attempt_id=context.attempt_id,
            case_id=task.case_id,
            review_id=review_id,
            resource_title=detail.review.title,
            workflow="contract_review",
            thread_id=context.attempt_id,
            input_snapshot={
                "review_id": review_id,
                "material_id": input_snapshot.get("material_id"),
                "contract_type": input_snapshot.get("contract_type") or "",
                "focus_points": input_snapshot.get("focus_points") or "",
                "material_chars": len(str(input_snapshot.get("material_text") or "")),
                "clause_parser_version": CLAUSE_PARSER_VERSION,
            },
        )
        self.store.update_run(run.id, status="running", started_at=utc_now())
        self.store.append_event(
            run.id,
            event_type="run_started",
            message="Agent 合同审查开始",
            node=None,
            payload={"workflow": "contract_review", "task_id": context.task_id},
        )
        node_context = TaskNodeContext(context, self.store, run.id)
        graph_context = ContractReviewGraphContext(
            reviews=self.reviews,
            audit=self.audit,
            store=self.store,
            tools=self.tools,
            model=self.model,
            node_context=node_context,
            run_id=run.id,
            task_id=context.task_id,
            attempt_id=context.attempt_id,
        )

        try:
            execution = await self.runtime.execute(
                workflow="contract_review",
                thread_id=run.thread_id,
                input_state={
                    "run_id": run.id,
                    "review_id": review_id,
                    "case_id": task.case_id,
                    "material_id": str(input_snapshot.get("material_id") or ""),
                    "task_id": context.task_id,
                    "attempt_id": context.attempt_id,
                    "contract_type": str(input_snapshot.get("contract_type") or ""),
                    "focus_points": str(input_snapshot.get("focus_points") or ""),
                    "material_text": str(input_snapshot.get("material_text") or ""),
                    "warnings": [],
                },
                graph_context=graph_context,
                node_context=node_context,
            )
        except TaskCancelled:
            self.store.update_run(run.id, status="cancelled", finished_at=utc_now())
            self.store.append_event(
                run.id,
                event_type="run_cancelled",
                message="Agent 合同审查已取消",
                payload={},
            )
            raise
        except AgentCancelled:
            self.store.update_run(run.id, status="cancelled", finished_at=utc_now())
            raise TaskCancelled(context.task_id)
        except AgentBusinessValidationError as error:
            self.store.update_run(
                run.id,
                status="failed",
                state={"validation": error.report.model_dump(mode="json")},
                error=str(error),
                finished_at=utc_now(),
            )
            self.store.append_event(
                run.id,
                event_type="run_failed",
                message="Agent 审查结果未通过业务校验",
                payload={"errors": [issue.code for issue in error.report.issues if issue.severity == "error"]},
            )
            raise
        except Exception as error:
            self.store.update_run(
                run.id,
                status="failed",
                error=str(error) or type(error).__name__,
                finished_at=utc_now(),
            )
            self.store.append_event(
                run.id,
                event_type="run_failed",
                message=f"Agent 合同审查失败：{type(error).__name__}",
                payload={},
            )
            raise

        if execution.interrupted:
            analysis = execution.state.get("analysis") or {}
            risks = analysis.get("risks") if isinstance(analysis, dict) else []
            risk_list = risks if isinstance(risks, list) else []
            partial_result = {
                "run_id": run.id,
                "review_id": review_id,
                "version_id": execution.state.get("version_id"),
                "version_number": execution.state.get("version_number"),
                "risk_count": len(risk_list),
                "high_risk_count": sum(
                    1 for risk in risk_list if isinstance(risk, dict) and risk.get("risk_level") == "高危"
                ),
                "authority_count": len(execution.state.get("authorities") or []),
                "clause_parser_version": CLAUSE_PARSER_VERSION,
                "waiting_approval": True,
                "requires_approval": True,
            }
            self.store.update_run(
                run.id,
                status="waiting_approval",
                state={
                    "review_id": review_id,
                    "version_id": partial_result["version_id"],
                    "version_number": partial_result["version_number"],
                    "risk_count": partial_result["risk_count"],
                    "interrupts": execution.interrupts,
                },
                result=partial_result,
                finished_at=None,
            )
            self.store.append_event(
                run.id,
                event_type="approval_requested",
                message="Agent 草稿已生成，等待律师确认",
                node="approval_gate",
                payload={
                    "version_id": partial_result["version_id"],
                    "version_number": partial_result["version_number"],
                    "risk_count": partial_result["risk_count"],
                },
            )
            if self.inbox is not None:
                try:
                    version = partial_result.get("version_number")
                    version_label = f"v{version}" if version else "草稿"
                    self.inbox.create(
                        kind="agent",
                        title=f"Agent 待确认：{detail.review.title}",
                        body=(
                            f"合同审查{version_label}，{partial_result['risk_count']} 条风险。"
                            "请在助手 → Agent 运行中确认或驳回。"
                        ),
                        ref_type="agent_run",
                        ref_id=run.id,
                        priority="important",
                        case_id=task.case_id,
                    )
                except Exception:
                    logging.getLogger(__name__).warning("Agent 审批通知写入失败", exc_info=True)
            return TaskOutcome(
                status="partial",
                current_stage="等待律师确认",
                progress_detail="Agent 草稿已生成并保存，等待律师确认或驳回",
                progress=95,
                result=partial_result,
            )

        result = execution.state.get("result")
        if not isinstance(result, dict) or not result:
            self.store.update_run(
                run.id,
                status="failed",
                error="Agent 工作流未返回最终结果",
                finished_at=utc_now(),
            )
            self.store.append_event(
                run.id,
                event_type="run_failed",
                message="Agent 工作流未返回最终结果",
                payload={},
            )
            raise AgentRuntimeError("Agent 工作流未返回最终结果")
        self.store.update_run(
            run.id,
            status="completed",
            state=execution.state.get("compact_state") or {},
            result=result,
            finished_at=utc_now(),
        )
        self.store.append_event(
            run.id,
            event_type="run_completed",
            message="Agent 合同审查完成",
            node="finalize",
            payload={
                "version_id": result.get("version_id"),
                "risk_count": result.get("risk_count"),
                "requires_approval": True,
            },
        )
        risk_count = int(result.get("risk_count") or 0)
        version_number = result.get("version_number")
        return TaskOutcome(
            current_stage="合同审查草稿已生成",
            progress_detail=f"已生成第 {version_number} 版草稿，共 {risk_count} 条结构化风险，等待律师确认",
            result=result,
        )
