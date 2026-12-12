"""法律文书 Agent 任务执行器：把 litigation_draft 图接入现有 TaskService。"""

from __future__ import annotations

import logging
from typing import Any

from ..audit import AuditLogRepository
from ..cases import utc_now
from ..inbox_items import InboxItemRepository
from ..litigation_documents import (
    DOC_TYPE_LABELS,
    LitigationDocumentRepository,
    LitigationDocumentValidationError,
)
from ..task_service import TaskCancelled, TaskExecutionContext
from ..tasks import TaskOutcome, TaskRepository
from .errors import AgentBusinessValidationError, AgentCancelled, AgentRuntimeError
from .handler import TaskNodeContext
from .model_client import AgentModelClient
from .runtime import AgentRuntime
from .store import AgentRunStore
from .tools import AgentTools
from .workflows.litigation_draft import LitigationDraftGraphContext


class AgentLitigationHandler:
    def __init__(
        self,
        documents: LitigationDocumentRepository,
        tasks: TaskRepository,
        store: AgentRunStore,
        runtime: AgentRuntime,
        tools: AgentTools,
        model: AgentModelClient,
        audit: AuditLogRepository | None = None,
        inbox: InboxItemRepository | None = None,
    ) -> None:
        self.documents = documents
        self.tasks = tasks
        self.store = store
        self.runtime = runtime
        self.tools = tools
        self.model = model
        self.audit = audit
        self.inbox = inbox

    def prepare(self, document_id: str) -> dict[str, Any]:
        detail = self.documents.detail(document_id)
        document = detail.document
        self.documents.require_case(document.case_id, writable=True)
        if not document.facts.strip():
            raise LitigationDocumentValidationError("案件事实不能为空，无法启动 Agent 起草")
        return {
            "document_id": document.id,
            "doc_type": document.doc_type,
            "title": document.title,
            "parties": document.parties,
            "claims": document.claims,
            "facts": document.facts,
            "focus_points": document.focus_points,
            "base_version_id": document.current_version_id,
        }

    def normalize_retry(self, scope: dict[str, Any] | None) -> dict[str, Any] | None:
        if scope is not None:
            raise LitigationDocumentValidationError("Agent 文书起草重试沿用原输入快照，暂不支持修改输入")
        return None

    async def __call__(self, context: TaskExecutionContext, input_snapshot: dict[str, Any]) -> TaskOutcome:
        document_id = str(input_snapshot.get("document_id") or "")
        detail = self.documents.detail(document_id)
        task = self.tasks.get(context.task_id)
        if task.case_id != detail.document.case_id:
            raise LitigationDocumentValidationError("法律文书与任务不属于同一案件")

        run = self.store.create_run(
            task_id=context.task_id,
            attempt_id=context.attempt_id,
            case_id=task.case_id,
            document_id=document_id,
            resource_title=detail.document.title,
            workflow="litigation_draft",
            thread_id=context.attempt_id,
            input_snapshot={
                "document_id": document_id,
                "doc_type": input_snapshot.get("doc_type") or "",
                "title": input_snapshot.get("title") or "",
                "facts_chars": len(str(input_snapshot.get("facts") or "")),
            },
        )
        self.store.update_run(run.id, status="running", started_at=utc_now())
        self.store.append_event(
            run.id,
            event_type="run_started",
            message="Agent 法律文书起草开始",
            node=None,
            payload={
                "workflow": "litigation_draft",
                "doc_type": input_snapshot.get("doc_type"),
            },
        )
        node_context = TaskNodeContext(context, self.store, run.id)
        graph_context = LitigationDraftGraphContext(
            documents=self.documents,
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
                workflow="litigation_draft",
                thread_id=run.thread_id,
                input_state={
                    "run_id": run.id,
                    "document_id": document_id,
                    "case_id": task.case_id,
                    "task_id": context.task_id,
                    "attempt_id": context.attempt_id,
                    "doc_type": str(input_snapshot.get("doc_type") or ""),
                    "title": str(input_snapshot.get("title") or ""),
                    "parties": str(input_snapshot.get("parties") or ""),
                    "claims": str(input_snapshot.get("claims") or ""),
                    "facts": str(input_snapshot.get("facts") or ""),
                    "focus_points": str(input_snapshot.get("focus_points") or ""),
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
                message="Agent 法律文书起草已取消",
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
                message="Agent 文书结果未通过业务校验",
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
                message=f"Agent 法律文书起草失败：{type(error).__name__}",
                payload={},
            )
            raise

        if execution.interrupted:
            analysis = execution.state.get("analysis") or {}
            sections = analysis.get("sections") if isinstance(analysis, dict) else []
            partial_result = {
                "run_id": run.id,
                "document_id": document_id,
                "doc_type": execution.state.get("doc_type"),
                "version_id": execution.state.get("version_id"),
                "version_number": execution.state.get("version_number"),
                "section_count": len(sections) if isinstance(sections, list) else 0,
                "authority_count": len(execution.state.get("authorities") or []),
                "waiting_approval": True,
                "requires_approval": True,
            }
            self.store.update_run(
                run.id,
                status="waiting_approval",
                state={
                    "document_id": document_id,
                    "doc_type": execution.state.get("doc_type"),
                    "version_id": partial_result["version_id"],
                    "version_number": partial_result["version_number"],
                    "section_count": partial_result["section_count"],
                    "authority_count": partial_result["authority_count"],
                    "interrupts": execution.interrupts,
                },
                result=partial_result,
                finished_at=None,
            )
            self.store.append_event(
                run.id,
                event_type="approval_requested",
                message="Agent 法律文书草稿已生成，等待律师确认",
                node="approval_gate",
                payload={
                    "version_id": partial_result["version_id"],
                    "version_number": partial_result["version_number"],
                    "section_count": partial_result["section_count"],
                },
            )
            if self.inbox is not None:
                try:
                    version = partial_result.get("version_number")
                    version_label = f"v{version}" if version else "草稿"
                    self.inbox.create(
                        kind="agent",
                        title=f"Agent 待确认：{detail.document.title}",
                        body=(
                            f"法律文书{version_label}，{partial_result['section_count']} 个章节。"
                            "请在助手 → Agent 运行中确认或驳回。"
                        ),
                        ref_type="agent_run",
                        ref_id=run.id,
                        priority="important",
                        case_id=task.case_id,
                    )
                except Exception:
                    logging.getLogger(__name__).warning("Agent 文书审批通知写入失败", exc_info=True)
            return TaskOutcome(
                status="partial",
                current_stage="等待律师确认",
                progress_detail="Agent 文书草稿已生成并保存，等待律师确认或驳回",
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
            message="Agent 法律文书起草完成",
            node="finalize",
            payload={
                "version_id": result.get("version_id"),
                "section_count": result.get("section_count"),
                "requires_approval": True,
            },
        )
        section_count = int(result.get("section_count") or 0)
        version_number = result.get("version_number")
        doc_type = result.get("doc_type") or ""
        return TaskOutcome(
            current_stage="法律文书草稿已生成",
            progress_detail=(
                f"已生成第 {version_number} 版{DOC_TYPE_LABELS.get(doc_type, '法律文书')}草稿，"
                f"共 {section_count} 个章节，等待律师确认"
            ),
            result=result,
        )
