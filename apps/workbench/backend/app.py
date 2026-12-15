import asyncio
import json
import logging
import os
import platform
import sqlite3
import subprocess
import sys
import tempfile
from contextlib import asynccontextmanager
from datetime import date, datetime, UTC
from pathlib import Path
from urllib.parse import urlparse

from fastapi import (
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from . import storage_settings
from .agent_runtime.handler import AgentReviewHandler, RunNodeContext
from .agent_runtime.litigation_handler import AgentLitigationHandler
from .agent_runtime.model_client import AgentModelClient
from .agent_runtime.runtime import AgentRuntime
from .agent_runtime.schemas import (
    AgentEventList,
    AgentResumeRequest,
    AgentRunDetail,
    AgentRunList,
)
from .agent_runtime.settings import (
    configure_agent_runtime_settings,
    defaults_from_env,
    load_agent_runtime_settings,
    reset_agent_runtime_settings,
    save_agent_runtime_settings,
)
from .agent_runtime.store import AgentRunStore
from .agent_runtime.tools import AgentTools
from .agent_runtime.workflows.contract_review import (
    build_contract_review_graph,
    ContractReviewGraphContext,
)
from .agent_runtime.workflows.litigation_draft import (
    build_litigation_draft_graph,
    LitigationDraftGraphContext,
)
from .agent_settings import AgentSettingsRepository
from .agent_settings import test_server as test_agent_server
from .agent_workspace import (
    AgentWorkspaceRepository,
    AgentWorkspaceValidationError,
)
from .audit import AuditLogRepository
from .case_categories import validate_category
from .case_facts import (
    CaseFacts,
    FactSheet,
    FactSheetIncompleteError,
    FactSheetList,
    FactSheetRepository,
)
from .case_facts import (
    CaseNotFoundError as FactCaseNotFoundError,
)
from .case_package import export_case, import_case, PackageError
from .cases import (
    Case,
    CaseArchivedError,
    CaseConflictError,
    CaseCreate,
    CaseList,
    CaseRepository,
    CaseUpdate,
    MatterMemberList,
    utc_now,
)
from .clients import (
    Client,
    CLIENT_CATEGORIES,
    ClientConflictError,
    ClientCreate,
    ClientList,
    ClientNotFoundError,
    ClientRepository,
    ClientUpdate,
    Contact,
    ContactCreate,
    ContactList,
    ContactNotFoundError,
    ContactUpdate,
)
from .consultations import (
    Consultation,
    ConsultationConvertRequest,
    ConsultationCreate,
    ConsultationList,
    ConsultationNotConvertibleError,
    ConsultationRepository,
)
from .contract_reviews import (
    ContractReviewConfirmationError,
    ContractReviewCreate,
    ContractReviewDetail,
    ContractReviewList,
    ContractReviewNotFoundError,
    ContractReviewRepository,
    ContractReviewValidationError,
    ContractReviewVersionCreate,
    ReviewHandler,
)
from .contract_reviews import (
    validate_version as validate_review_version,
)
from .db import connect as db_connect
from .deadlines import DeadlineRepository
from .delivery import (
    check_traceability,
    DeliveryList,
    DeliveryNotFoundError,
    DeliveryRepository,
    DeliveryStorage,
    DeliveryVersion,
    download_filename,
    ExportCreate,
    extract_facts,
    render_docx,
    render_litigation_docx,
    render_litigation_markdown,
    render_markdown,
    render_review_docx,
    render_review_markdown,
    summarize_facts,
)
from .document_templates import (
    DocumentTemplateRepository,
    TemplateApprovedError,
    TemplateConflictError,
    TemplateCreate,
    TemplateDetail,
    TemplateNotFoundError,
    TemplateVersion,
    TemplateVersionCreate,
)
from .document_templates import (
    TemplateList as DocumentTemplateList,
)
from .extraction_tables import ExtractionTableRepository
from .files_library import FileEntryList, FileLibrary, FileLibraryError
from .health import HealthChecker, ReadinessReport
from .help_assistant import extract_attachment_text, HelpAssistant, HelpAssistantError
from .home import Home, HomeCounts
from .icloud_calendar import ICloudCalendar, ICloudError
from .ics_export import IcsExporter
from .inbox import InboxRepository
from .inbox_items import InboxItemRepository
from .integrations import CapabilityError, CapabilityGateway, sanitize_capabilities
from .knowledge import KnowledgeRepository
from .litigation_documents import (
    LitigationDocumentConfirmationError,
    LitigationDocumentCreate,
    LitigationDocumentDetail,
    LitigationDocumentList,
    LitigationDocumentNotFoundError,
    LitigationDocumentRepository,
    LitigationDocumentValidationError,
    LitigationDocumentVersionCreate,
    LitigationHandler,
)
from .litigation_documents import (
    validate_version as validate_litigation_version,
)
from .materials import (
    DuplicateMaterialError,
    MaterialDetail,
    MaterialIdempotencyConflictError,
    MaterialList,
    MaterialNotFoundError,
    MaterialParseHandler,
    MaterialRepository,
    MaterialStorage,
    MaterialUploadResult,
    MaterialValidationError,
    SegmentList,
)
from .model_settings import (
    ModelSettingsRepository,
)
from .model_settings import (
    public_state as model_public_state,
)
from .model_settings import (
    test_connection as model_test_connection,
)
from .playbook import PlaybookRepository
from .playbook_check import PlaybookChecker
from .redline import (
    apply_suggestions,
    RedlineExportResult,
    RedlineRejected,
    RedlineRequest,
    suggestions_from_risks,
)
from .review_decisions import (
    ReviewDecisionRepository,
    RiskDecision,
    RiskDecisionList,
    RiskDecisionUpsert,
)
from .searches import (
    EvidenceDetail,
    EvidenceNotFoundError,
    EvidenceRepository,
    SearchAttemptView,
    SearchCreate,
    SearchHandler,
    SearchHistory,
    SearchNotFoundError,
    SearchValidationError,
)
from .security import (
    install_security_middleware,
    resolve_allowed_hosts,
    resolve_allowed_origins,
    resolve_internal_token,
)
from .summaries import (
    SummaryConfirmationError,
    SummaryCreate,
    SummaryDetail,
    SummaryHandler,
    SummaryList,
    SummaryNotFoundError,
    SummaryRepository,
    SummarySourceRemovalError,
    SummarySourcesUpdate,
    SummaryValidationError,
    SummaryVersionCreate,
)
from .task_demo import DemoTaskCreate, register_demo_handler
from .task_service import TaskService
from .tasks import (
    new_id,
    Task,
    TaskCaseNotFoundError,
    TaskDetail,
    TaskIdempotencyConflictError,
    TaskList,
    TaskNotFoundError,
    TaskRepository,
    TaskRetry,
    TaskStateError,
)
from .template_exports import build_export
from .template_variables import render_template, TemplateRenderPayload, TemplateRenderResponse
from .templates import (
    get_template,
    LITIGATION_TITLES,
    template_catalog,
    TemplateList,
    TemplateTaskCreate,
)
from .timeline import build_page, collect_events, TimelinePage
from .workflow import WorkflowRepository

# R1 安全项 10：与三个 MCP 服务同一份弱令牌名单（含历史泄露值与占位值）。
_WEAK_INTERNAL_TOKENS = {
    "abcd1234ef",
    "local-internal-token",
    "changeme",
    "secret",
    "test",
    "token",
}


class StartupCheckError(RuntimeError):
    """启动自检失败（R1 安全项 10）：危险配置组合拒绝启动。"""


def _is_loopback_host(host: str) -> bool:
    return host in {"127.0.0.1", "::1", "localhost"}


def startup_selfcheck(
    data_dir: Path,
    db_path: Path,
    adapter_url: str | None = None,
    adapter_token: str | None = None,
) -> None:
    """启动自检（R1 安全项 10）：校验数据目录可写、数据库可打开，
    并拒绝"能力适配器非回环监听 + 空/弱 token"的危险组合。
    失败抛 StartupCheckError，由 lifespan 传播令 uvicorn 非零退出。"""
    data_dir = Path(data_dir)
    data_dir.mkdir(parents=True, exist_ok=True)
    probe = data_dir / ".startup-probe"
    probe.write_text("ok", encoding="utf-8")
    probe.unlink()

    with db_connect(db_path, timeout=2.0, busy_timeout=0) as connection:
        connection.execute("SELECT 1").fetchone()

    if adapter_url is None:
        adapter_url = os.getenv("SLP_CAPABILITY_ADAPTER_URL", "http://127.0.0.1:8790")
    if adapter_token is None:
        adapter_token = os.getenv("SLP_CAPABILITY_ADAPTER_TOKEN", "")
    host = urlparse(adapter_url).hostname or ""
    if not _is_loopback_host(host):
        token = adapter_token.strip()
        weak = not token or token.lower() in _WEAK_INTERNAL_TOKENS or len(token) < 16
        if weak:
            raise StartupCheckError(
                "能力适配器监听非回环地址且未配置强内部 token（SLP_CAPABILITY_ADAPTER_TOKEN），拒绝启动（R1 安全项 10）"
            )


def create_app(
    repository=None,
    health_checker=None,
    task_service=None,
    enable_task_demo=None,
    capability_gateway=None,
    data_dir=None,
) -> FastAPI:
    if data_dir is None:
        data_dir = repository.db_path.parent if repository is not None else storage_settings.resolve_data_dir()
    data_dir = Path(data_dir)
    repository = repository or CaseRepository(data_dir / "workbench.db")
    client_repository = ClientRepository(repository.db_path)
    deadline_repository = DeadlineRepository(repository.db_path)
    extraction_repository = ExtractionTableRepository(repository.db_path)
    knowledge_repository = KnowledgeRepository(repository.db_path)
    ics_exporter = IcsExporter(repository.db_path)
    icloud_calendar = ICloudCalendar(repository.db_path)
    inbox_repository = InboxRepository(repository.db_path)
    help_assistant = HelpAssistant(repository.db_path)
    inbox_item_repository = InboxItemRepository(repository.db_path)
    model_settings_repository = ModelSettingsRepository(repository.db_path)
    agent_settings_repository = AgentSettingsRepository(repository.db_path)
    agent_workspace_repository = AgentWorkspaceRepository(repository.db_path)
    workflow_repository = WorkflowRepository(repository.db_path)
    audit_repository = AuditLogRepository(repository.db_path)
    playbook_repository = PlaybookRepository(repository.db_path)
    playbook_checker = PlaybookChecker(repository.db_path)
    consultation_repository = ConsultationRepository(repository.db_path)
    review_decision_repository = ReviewDecisionRepository(repository.db_path)
    fact_sheet_repository = FactSheetRepository(repository)
    document_template_repository = DocumentTemplateRepository(repository)
    health_checker = health_checker or HealthChecker.from_env(db_path=repository.db_path)
    capability_gateway = capability_gateway or CapabilityGateway()
    material_repository = MaterialRepository(repository)
    material_storage = MaterialStorage(data_dir)
    if enable_task_demo is None:
        enable_task_demo = os.getenv("SLP_WORKBENCH_ENABLE_TASK_DEMO") == "1"
    if task_service is None:
        task_service = TaskService(TaskRepository(repository))
    task_service.register_handler(
        "parse",
        MaterialParseHandler(material_repository, material_storage, capability_gateway),
    )
    evidence_repository = EvidenceRepository(repository)
    search_handler = SearchHandler(
        material_repository,
        evidence_repository,
        task_service.repository,
        capability_gateway,
    )
    task_service.register_handler("search", search_handler)
    summary_repository = SummaryRepository(repository)
    summary_handler = SummaryHandler(
        summary_repository,
        task_service.repository,
        capability_gateway,
    )
    task_service.register_handler("summarize", summary_handler)
    contract_review_repository = ContractReviewRepository(repository)
    review_handler = ReviewHandler(
        contract_review_repository,
        task_service.repository,
        capability_gateway,
    )
    task_service.register_handler("review", review_handler)
    agent_store = AgentRunStore(repository.db_path.parent / "agent_runtime.db")
    agent_model_client = AgentModelClient(capability_gateway)
    agent_tools = AgentTools(contract_review_repository, capability_gateway)
    # checkpoint 与运行事件分库：LangGraph 在节点执行期间持有写事务，
    # 同库再写事件会触发 SQLite database is locked。
    agent_runtime = AgentRuntime(
        db_path=repository.db_path.parent / "agent_checkpoints.db",
        run_store=agent_store,
    )
    agent_runtime.register("contract_review", build_contract_review_graph)
    agent_runtime.register("litigation_draft", build_litigation_draft_graph)
    agent_review_handler = AgentReviewHandler(
        contract_review_repository,
        task_service.repository,
        agent_store,
        agent_runtime,
        agent_tools,
        agent_model_client,
        audit_repository,
        inbox=inbox_item_repository,
    )
    task_service.register_handler("agent_review", agent_review_handler)
    litigation_document_repository = LitigationDocumentRepository(repository)
    litigation_handler = LitigationHandler(
        litigation_document_repository,
        task_service.repository,
        capability_gateway,
    )
    task_service.register_handler("litigation", litigation_handler)
    agent_litigation_handler = AgentLitigationHandler(
        litigation_document_repository,
        task_service.repository,
        agent_store,
        agent_runtime,
        agent_tools,
        agent_model_client,
        audit_repository,
        inbox=inbox_item_repository,
    )
    task_service.register_handler("agent_litigation", agent_litigation_handler)
    delivery_repository = DeliveryRepository(repository)
    delivery_storage = DeliveryStorage(data_dir)
    file_library = FileLibrary(repository.db_path, data_dir)
    if enable_task_demo:
        register_demo_handler(task_service)

    @asynccontextmanager
    async def lifespan(_):
        # R1 安全项 10：危险配置组合在启动期即拒绝，不带病服务。
        startup_selfcheck(data_dir=data_dir, db_path=repository.db_path)
        repository.initialize()
        configure_agent_runtime_settings(repository.db_path)
        task_service.repository.initialize()
        agent_store.initialize()
        agent_store.recover_interrupted()
        task_service.recover_interrupted()
        material_repository.recover_interrupted()
        backup_task = None
        if os.getenv("SLP_WORKBENCH_DISABLE_AUTO_BACKUP") != "1":
            backup_task = asyncio.create_task(auto_backup_loop())
        try:
            yield
        finally:
            if backup_task is not None:
                backup_task.cancel()
            await task_service.shutdown()
            await capability_gateway.close()

    async def auto_backup_loop():
        last_cleanup_date: str | None = None
        while True:
            try:
                await asyncio.to_thread(storage_settings.auto_backup_if_due, data_dir)
            except Exception:
                logging.getLogger(__name__).exception("自动备份失败")
            today = date.today().isoformat()
            if last_cleanup_date != today:
                try:
                    removed = await agent_runtime.cleanup_expired_checkpoints()
                    if removed:
                        logging.getLogger(__name__).info("已清理 %d 个过期 Agent checkpoint", removed)
                    last_cleanup_date = today
                except Exception:
                    logging.getLogger(__name__).exception("Agent checkpoint 清理失败")
            await asyncio.sleep(3600)

    app = FastAPI(title="SLP 法律工作台", version="0.5.0", lifespan=lifespan)
    app.state.data_dir = str(data_dir)
    app.state.task_service = task_service
    app.state.material_repository = material_repository
    app.state.evidence_repository = evidence_repository
    app.state.search_handler = search_handler
    app.state.summary_repository = summary_repository
    app.state.summary_handler = summary_handler
    app.state.capability_gateway = capability_gateway
    app.state.agent_store = agent_store
    app.state.agent_runtime = agent_runtime
    app.state.agent_review_handler = agent_review_handler
    app.state.agent_litigation_handler = agent_litigation_handler

    # 阶段 1.4：Host 白名单 + /api 内部 token（审计 §6.3）。
    # token 未配置时跳过 /api 校验（开发/测试模式），Host 校验始终生效。
    internal_token = resolve_internal_token()
    if not internal_token:
        logging.getLogger(__name__).warning(
            "SLP_WORKBENCH_TOKEN 未配置：/api 内部 token 校验已禁用（仅限开发/测试环境）"
        )
    install_security_middleware(
        app,
        token=internal_token,
        allowed_hosts=resolve_allowed_hosts(),
    )

    # R1 安全项 6：前端页面由本服务直接提供（frontendDist=http://127.0.0.1:8780），
    # Tauri 不会向远程 URL 加载的页面注入 CSP，安全头必须在这里下发。
    _CSP = (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob:; font-src 'self' data:; "
        "connect-src 'self' ipc: http://ipc.localhost; "
        "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("X-Frame-Options", "DENY")
        if response.headers.get("content-type", "").startswith("text/html"):
            response.headers.setdefault("Content-Security-Policy", _CSP)
        return response

    # 远程模式：Tauri WebView 的 Origin 与后端不同，必须显式放行。
    # 放在安全中间件之后注册，使 CORS 位于最外层，preflight 不会被 token/Host 校验拦截。
    app.add_middleware(
        CORSMiddleware,
        allow_origins=sorted(resolve_allowed_origins()),
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition", "X-Correlation-ID"],
    )

    def raise_task_error(error):
        if isinstance(error, (TaskNotFoundError, TaskCaseNotFoundError)):
            detail = "任务不存在" if isinstance(error, TaskNotFoundError) else "案件不存在"
            raise HTTPException(status_code=404, detail=detail) from error
        if isinstance(error, CaseArchivedError):
            raise HTTPException(status_code=409, detail="案件已归档，不能创建或重试任务") from error
        if isinstance(error, TaskIdempotencyConflictError):
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "idempotency_conflict",
                    "message": "请求键已用于不同内容",
                },
            ) from error
        raise HTTPException(status_code=409, detail=str(error)) from error

    def raise_summary_error(error):
        if isinstance(error, SummaryNotFoundError):
            raise HTTPException(status_code=404, detail="研究摘要不存在") from error
        if isinstance(error, TaskCaseNotFoundError):
            raise HTTPException(status_code=404, detail="案件不存在") from error
        if isinstance(error, CaseArchivedError):
            raise HTTPException(status_code=409, detail="案件已归档，研究摘要为只读") from error
        if isinstance(error, SummarySourceRemovalError):
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "source_removal_requires_confirmation",
                    "message": "移除来源会影响当前摘要引用，请确认后继续",
                    "affected": [item.model_dump() for item in error.affected],
                },
            ) from error
        if isinstance(error, SummaryConfirmationError):
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "summary_validation_failed",
                    "message": "摘要仍存在引用或内容问题",
                    "issues": [item.model_dump() for item in error.issues],
                },
            ) from error
        if isinstance(error, SummaryValidationError):
            raise HTTPException(status_code=422, detail=str(error)) from error
        raise_task_error(error)

    def raise_review_error(error):
        if isinstance(error, ContractReviewNotFoundError):
            raise HTTPException(status_code=404, detail="合同审查不存在") from error
        if isinstance(error, TaskCaseNotFoundError):
            raise HTTPException(status_code=404, detail="案件不存在") from error
        if isinstance(error, CaseArchivedError):
            raise HTTPException(status_code=409, detail="案件已归档，合同审查为只读") from error
        if isinstance(error, ContractReviewConfirmationError):
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "contract_review_validation_failed",
                    "message": "合同审查仍存在引用或内容问题",
                    "issues": [item.model_dump() for item in error.issues],
                },
            ) from error
        if isinstance(error, ContractReviewValidationError):
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "contract_review_validation_failed",
                    "message": str(error),
                },
            ) from error
        raise_task_error(error)

    def raise_litigation_error(error):
        if isinstance(error, LitigationDocumentNotFoundError):
            raise HTTPException(status_code=404, detail="诉讼文书不存在") from error
        if isinstance(error, TaskCaseNotFoundError):
            raise HTTPException(status_code=404, detail="案件不存在") from error
        if isinstance(error, CaseArchivedError):
            raise HTTPException(status_code=409, detail="案件已归档，诉讼文书为只读") from error
        if isinstance(error, LitigationDocumentConfirmationError):
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "litigation_validation_failed",
                    "message": "诉讼文书仍存在引用或内容问题",
                    "issues": [item.model_dump() for item in error.issues],
                },
            ) from error
        if isinstance(error, LitigationDocumentValidationError):
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "litigation_validation_failed",
                    "message": str(error),
                },
            ) from error
        raise_task_error(error)

    @app.get("/api/readiness", response_model=ReadinessReport)
    async def readiness():
        return await health_checker.check()

    @app.get("/api/meta")
    def get_meta():
        """应用元信息：供设置页显示真实版本、服务器设备名与构建日期。"""
        released_at = ""
        try:
            binary = Path(sys.executable) if getattr(sys, "frozen", False) else Path(__file__)
            released_at = datetime.fromtimestamp(binary.stat().st_mtime, tz=UTC).isoformat()
        except OSError:
            pass
        return {
            "name": app.title,
            "version": app.version,
            "device": platform.node() or "本机",
            "released_at": released_at,
        }

    @app.get("/api/home", response_model=Home)
    async def home():
        """首页聚合（R2 第 3 项）：最近案件、进行中咨询、待办计数、服务状态。"""
        readiness_report = await health_checker.check()
        recent_cases = repository.list()[:10]
        open_consultations = consultation_repository.list(status="open")[:5]
        with repository.connect() as connection:

            def count(sql: str, params: tuple = ()) -> int:
                row = connection.execute(sql, params).fetchone()
                return row["c"] if row else 0

            active_tasks = count("SELECT COUNT(*) AS c FROM tasks WHERE status IN ('queued', 'running')")
            failed_materials = count("SELECT COUNT(*) AS c FROM materials WHERE status = 'failed'")
            overdue_deadlines = count(
                "SELECT COUNT(*) AS c FROM deadlines WHERE is_completed = 0 AND due_date < ?",
                (date.today().isoformat(),),
            )
            todos = failed_materials + overdue_deadlines
            unconfirmed_outputs = 0
            for parent, versions in (
                ("research_summaries", "research_summary_versions"),
                ("contract_reviews", "contract_review_versions"),
                ("litigation_documents", "litigation_document_versions"),
            ):
                unconfirmed_outputs += count(
                    f"SELECT COUNT(*) AS c FROM {parent} p "
                    f"JOIN {versions} v ON v.id = p.current_version_id "
                    "WHERE v.status != 'confirmed'"
                )
        return Home(
            recent_cases=recent_cases,
            open_consultations=open_consultations,
            counts=HomeCounts(
                todos=todos,
                active_tasks=active_tasks,
                unconfirmed_outputs=unconfirmed_outputs,
                failed_materials=failed_materials,
            ),
            services=readiness_report,
        )

    @app.get("/api/home/items")
    def home_items(kind: str, limit: int = 50):
        """首页统计明细：待办 / 进行中任务 / 待审核成果。"""
        if kind not in ("todo", "active", "review"):
            raise HTTPException(status_code=422, detail="kind 只能是 todo/active/review")
        limit = max(1, min(limit, 200))
        today = date.today().isoformat()
        with db_connect(repository.db_path) as connection:
            if kind == "todo":
                rows = connection.execute(
                    """
                    SELECT 'deadline:' || d.id AS id, d.title AS name, '期限' AS item_type,
                           c.name AS case_name, d.created_at AS start_at, d.due_date AS end_at,
                           '已逾期' AS status
                    FROM deadlines d JOIN cases c ON c.id = d.case_id
                    WHERE d.is_completed = 0 AND d.due_date < ?
                    UNION ALL
                    SELECT 'material:' || m.id, m.original_name, '材料解析', c.name,
                           m.created_at, m.updated_at, '解析失败'
                    FROM materials m JOIN cases c ON c.id = m.case_id
                    WHERE m.status = 'failed'
                    ORDER BY start_at DESC LIMIT ?
                    """,
                    (today, limit),
                ).fetchall()
            elif kind == "active":
                rows = connection.execute(
                    """
                    SELECT 'task:' || t.id AS id, t.title AS name, t.task_type AS item_type,
                           c.name AS case_name, t.created_at AS start_at, t.finished_at AS end_at,
                           CASE t.status WHEN 'queued' THEN '排队中' ELSE '执行中' END AS status
                    FROM tasks t JOIN cases c ON c.id = t.case_id
                    WHERE t.status IN ('queued', 'running')
                    ORDER BY t.created_at DESC LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
            else:
                rows = connection.execute(
                    """
                    SELECT 'summary:' || s.id AS id, s.title AS name, '研究摘要' AS item_type,
                           c.name AS case_name, v.saved_at AS start_at, '' AS end_at, '待审核' AS status
                    FROM research_summaries s
                    JOIN cases c ON c.id = s.case_id
                    JOIN research_summary_versions v ON v.id = s.current_version_id
                    WHERE v.status != 'confirmed'
                    UNION ALL
                    SELECT 'review:' || r.id, r.title, '合同审查', c.name,
                           v.saved_at, '', '待审核'
                    FROM contract_reviews r
                    JOIN cases c ON c.id = r.case_id
                    JOIN contract_review_versions v ON v.id = r.current_version_id
                    WHERE v.status != 'confirmed'
                    UNION ALL
                    SELECT 'litigation:' || d.id, d.title, '诉讼文书', c.name,
                           v.saved_at, '', '待审核'
                    FROM litigation_documents d
                    JOIN cases c ON c.id = d.case_id
                    JOIN litigation_document_versions v ON v.id = d.current_version_id
                    WHERE v.status != 'confirmed'
                    ORDER BY start_at DESC LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
        return {"items": [dict(row) for row in rows]}

    # ------------------------------------------------------------------
    # R2 任务模板：目录 + 从模板创建生成任务
    # ------------------------------------------------------------------

    @app.get("/api/task-templates", response_model=TemplateList)
    def list_task_templates():
        items = template_catalog()
        return TemplateList(items=items, total=len(items))

    @app.post(
        "/api/cases/{case_id}/task-templates/{template_id}",
        response_model=Task,
        status_code=201,
    )
    async def create_task_from_template(
        case_id: str,
        template_id: str,
        payload: TemplateTaskCreate,
    ):
        template = get_template(template_id)
        if template is None:
            raise HTTPException(status_code=404, detail="任务模板不存在")
        if not template.available:
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "template_unavailable",
                    "message": template.unavailable_reason or "该模板暂不可用",
                },
            )
        if template.task_type == "export":
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "template_is_export",
                    "message": "该模板为确定性导出，请使用 POST /api/cases/{case_id}/template-exports/{template_id}",
                },
            )

        if template.id == "legal-research":
            if not payload.sources:
                raise HTTPException(status_code=422, detail="请至少选择一个证据或材料段落")
            title = (payload.title or "").strip() or "研究摘要"
            try:
                summary = summary_repository.create(
                    case_id,
                    SummaryCreate(
                        title=title,
                        question=(payload.question or "").strip() or title,
                        sources=payload.sources,
                    ),
                )
                snapshot = summary_handler.prepare(summary.id)
                task = await task_service.create_task(
                    case_id=case_id,
                    task_type="summarize",
                    title=f"生成研究摘要：{summary.title}",
                    input_snapshot=snapshot,
                    model_role=template.model_role,
                )
                summary_repository.attach_task(summary.id, task.id)
                return task
            except (
                TaskCaseNotFoundError,
                CaseArchivedError,
                SummaryValidationError,
            ) as error:
                raise_summary_error(error)

        if template.id == "contract-review":
            if not payload.material_id:
                raise HTTPException(status_code=422, detail="请选择要审查的合同材料")
            title = (payload.title or "").strip() or "合同审查"
            try:
                contract_review_repository.require_case(case_id, writable=True)
                review = contract_review_repository.create(
                    case_id,
                    payload.material_id,
                    title=title,
                    contract_type=payload.contract_type,
                    focus_points=payload.focus_points,
                )
                snapshot = review_handler.prepare(review.id)
                task = await task_service.create_task(
                    case_id=case_id,
                    task_type="review",
                    title=f"合同审查：{review.title}",
                    input_snapshot=snapshot,
                    model_role=template.model_role,
                )
                return task
            except (
                TaskCaseNotFoundError,
                CaseArchivedError,
                ContractReviewValidationError,
            ) as error:
                raise_review_error(error)

        if not payload.doc_type or payload.doc_type not in LITIGATION_TITLES:
            raise HTTPException(
                status_code=422,
                detail="文书类型无效（complaint/defense/representation/legal_opinion）",
            )
        title = (payload.title or "").strip() or LITIGATION_TITLES[payload.doc_type]
        try:
            litigation_document_repository.require_case(case_id, writable=True)
            doc = litigation_document_repository.create(
                case_id,
                doc_type=payload.doc_type,
                title=title,
                parties=payload.parties,
                claims=payload.claims,
                facts=payload.facts,
                focus_points=payload.focus_points,
            )
            snapshot = litigation_handler.prepare(doc.id)
            task = await task_service.create_task(
                case_id=case_id,
                task_type="litigation",
                title=f"诉讼文书起草：{doc.title}",
                input_snapshot=snapshot,
                model_role=template.model_role,
            )
            return task
        except (
            TaskCaseNotFoundError,
            CaseArchivedError,
            LitigationDocumentValidationError,
        ) as error:
            raise_litigation_error(error)

    @app.get("/api/capabilities")
    async def capabilities():
        try:
            payload = await capability_gateway.capabilities()
        except CapabilityError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
        # R1 安全项 10：白名单脱敏——上游多出的键（路径、环境、调试字段）不出网。
        return sanitize_capabilities(payload)

    @app.post(
        "/api/cases/{case_id}/materials",
        response_model=MaterialUploadResult,
        status_code=201,
    )
    async def upload_material(
        case_id: str,
        file: UploadFile = File(...),
        confirm_duplicate: bool = Form(default=False),
        idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    ):
        if idempotency_key is not None:
            idempotency_key = idempotency_key.strip()
            if not idempotency_key or len(idempotency_key) > 200:
                raise HTTPException(status_code=422, detail="Idempotency-Key 无效")
        try:
            material, _ = await material_storage.store(
                material_repository,
                case_id,
                file,
                confirm_duplicate,
                idempotency_key,
            )
            task = await task_service.create_task(
                case_id=case_id,
                task_type="parse",
                title=f"解析材料：{material.original_name}",
                input_snapshot={"material_id": material.id},
                client_request_id=idempotency_key,
            )
            material = material_repository.attach_task(material.id, task.id)
            return MaterialUploadResult(material=material, task=task)
        except DuplicateMaterialError as error:
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "duplicate_material",
                    "message": "相同内容的材料已存在；确认后可作为独立材料上传",
                    "duplicates": [item.model_dump() for item in error.duplicates],
                },
            ) from error
        except MaterialIdempotencyConflictError as error:
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "idempotency_conflict",
                    "message": "请求键已用于不同文件",
                },
            ) from error
        except MaterialValidationError as error:
            raise HTTPException(
                status_code=error.status_code,
                detail={"code": error.code, "message": error.message},
            ) from error
        except (TaskCaseNotFoundError, CaseArchivedError, TaskStateError) as error:
            raise_task_error(error)

    @app.get("/api/cases/{case_id}/materials", response_model=MaterialList)
    def list_materials(case_id: str):
        try:
            material_repository.require_case(case_id)
        except TaskCaseNotFoundError as error:
            raise_task_error(error)
        items = material_repository.list(case_id)
        return MaterialList(items=items, total=len(items))

    @app.get("/api/materials/{material_id}", response_model=MaterialDetail)
    def get_material(material_id: str):
        try:
            return MaterialDetail(
                material=material_repository.get(material_id),
                versions=material_repository.list_versions(material_id),
            )
        except MaterialNotFoundError as error:
            raise HTTPException(status_code=404, detail="材料不存在") from error

    @app.get("/api/materials/{material_id}/original")
    def download_material(material_id: str):
        try:
            material = material_repository.get(material_id)
            path = material_storage.original_path(material_repository, material_id)
        except (MaterialNotFoundError, OSError, ValueError) as error:
            raise HTTPException(status_code=404, detail="材料原件不存在") from error
        return FileResponse(
            path,
            filename=material.original_name,
            media_type="application/octet-stream",
            headers={"X-Content-Type-Options": "nosniff"},
        )

    @app.get(
        "/api/materials/{material_id}/versions/{version_id}/segments",
        response_model=SegmentList,
    )
    def list_material_segments(
        material_id: str,
        version_id: str,
        cursor: int = Query(default=0, ge=0),
        limit: int = Query(default=100, ge=1, le=200),
    ):
        try:
            return material_repository.list_segments(material_id, version_id, cursor=cursor, limit=limit)
        except MaterialNotFoundError as error:
            raise HTTPException(status_code=404, detail="材料解析版本不存在") from error

    @app.get("/api/material-segments/{segment_id}")
    def get_material_segment(segment_id: str):
        """引用溯源：按片段 id 反查所属材料与版本。"""
        found = material_repository.find_segment(segment_id)
        if found is None:
            raise HTTPException(status_code=404, detail="片段不存在")
        return found

    @app.post("/api/cases/{case_id}/searches", response_model=Task, status_code=201)
    async def create_search(
        case_id: str,
        payload: SearchCreate,
        idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    ):
        if idempotency_key is not None:
            idempotency_key = idempotency_key.strip()
            if not idempotency_key or len(idempotency_key) > 200:
                raise HTTPException(status_code=422, detail="Idempotency-Key 无效")
        try:
            snapshot = search_handler.prepare(case_id, payload)
            return await task_service.create_task(
                case_id=case_id,
                task_type="search",
                title="统一法规与类案检索",
                input_snapshot=snapshot,
                client_request_id=idempotency_key,
            )
        except SearchValidationError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        except (
            TaskCaseNotFoundError,
            CaseArchivedError,
            TaskStateError,
            TaskIdempotencyConflictError,
        ) as error:
            raise_task_error(error)

    @app.get("/api/cases/{case_id}/searches", response_model=SearchHistory)
    def list_searches(case_id: str):
        try:
            return search_handler.history(case_id)
        except TaskCaseNotFoundError as error:
            raise_task_error(error)

    @app.get(
        "/api/searches/{task_id}/attempts/{attempt_id}",
        response_model=SearchAttemptView,
    )
    def get_search_attempt(task_id: str, attempt_id: str):
        try:
            return search_handler.attempt_view(task_id, attempt_id)
        except (TaskNotFoundError, SearchNotFoundError) as error:
            raise HTTPException(status_code=404, detail="检索执行记录不存在") from error

    @app.get("/api/evidence/{evidence_id}", response_model=EvidenceDetail)
    async def get_evidence(evidence_id: str):
        try:
            return await search_handler.evidence_detail(evidence_id)
        except EvidenceNotFoundError as error:
            raise HTTPException(status_code=404, detail="证据不存在") from error

    @app.post(
        "/api/cases/{case_id}/summaries",
        response_model=SummaryDetail,
        status_code=201,
    )
    def create_summary(case_id: str, payload: SummaryCreate):
        try:
            summary = summary_repository.create(case_id, payload)
            return summary_repository.detail(summary.id)
        except (
            TaskCaseNotFoundError,
            CaseArchivedError,
            SummaryValidationError,
        ) as error:
            raise_summary_error(error)

    @app.get("/api/cases/{case_id}/summaries", response_model=SummaryList)
    def list_summaries(case_id: str):
        try:
            items = summary_repository.list(case_id)
            return SummaryList(items=items, total=len(items))
        except TaskCaseNotFoundError as error:
            raise_summary_error(error)

    @app.get("/api/summaries/{summary_id}", response_model=SummaryDetail)
    def get_summary(summary_id: str):
        try:
            return summary_repository.detail(summary_id)
        except SummaryNotFoundError as error:
            raise_summary_error(error)

    @app.put("/api/summaries/{summary_id}/sources", response_model=SummaryDetail)
    def update_summary_sources(summary_id: str, payload: SummarySourcesUpdate):
        try:
            return summary_repository.update_sources(summary_id, payload)
        except (
            SummaryNotFoundError,
            CaseArchivedError,
            SummaryValidationError,
            SummarySourceRemovalError,
        ) as error:
            raise_summary_error(error)

    @app.post(
        "/api/summaries/{summary_id}/versions",
        response_model=SummaryDetail,
        status_code=201,
    )
    def save_summary_version(summary_id: str, payload: SummaryVersionCreate):
        try:
            return summary_repository.save_manual_version(summary_id, payload)
        except (
            SummaryNotFoundError,
            CaseArchivedError,
            SummaryValidationError,
        ) as error:
            raise_summary_error(error)

    @app.post("/api/summaries/{summary_id}/generate", response_model=Task, status_code=201)
    async def generate_summary(
        summary_id: str,
        idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    ):
        if idempotency_key is not None:
            idempotency_key = idempotency_key.strip()
            if not idempotency_key or len(idempotency_key) > 200:
                raise HTTPException(status_code=422, detail="Idempotency-Key 无效")
        try:
            summary = summary_repository.get(summary_id)
            summary_repository.require_case(summary.case_id, writable=True)
            if idempotency_key is not None:
                existing = task_service.repository.find_by_client_request(summary.case_id, "summarize", idempotency_key)
                if existing is not None:
                    if existing.input_snapshot.get("summary_id") != summary_id:
                        raise TaskIdempotencyConflictError(idempotency_key)
                    summary_repository.attach_task(summary_id, existing.id)
                    return existing
            snapshot = summary_handler.prepare(summary_id)
            task = await task_service.create_task(
                case_id=summary.case_id,
                task_type="summarize",
                title=f"生成研究摘要：{summary.title}",
                model_role="research_summary",
                input_snapshot=snapshot,
                client_request_id=idempotency_key,
            )
            summary_repository.attach_task(summary_id, task.id)
            return task
        except (
            SummaryNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            SummaryValidationError,
            TaskStateError,
            TaskIdempotencyConflictError,
        ) as error:
            raise_summary_error(error)

    @app.post("/api/summaries/{summary_id}/confirm", response_model=SummaryDetail)
    def confirm_summary(summary_id: str):
        try:
            return summary_repository.confirm(summary_id)
        except (
            SummaryNotFoundError,
            CaseArchivedError,
            SummaryConfirmationError,
        ) as error:
            raise_summary_error(error)

    @app.post(
        "/api/cases/{case_id}/reviews",
        response_model=ContractReviewDetail,
        status_code=201,
    )
    def create_review(case_id: str, payload: ContractReviewCreate):
        try:
            contract_review_repository.require_case(case_id, writable=True)
            review = contract_review_repository.create(
                case_id,
                payload.material_id,
                title=payload.title,
                contract_type=payload.contract_type,
                focus_points=payload.focus_points,
            )
            return contract_review_repository.detail(review.id)
        except (
            TaskCaseNotFoundError,
            CaseArchivedError,
            ContractReviewValidationError,
        ) as error:
            raise_review_error(error)

    @app.get("/api/cases/{case_id}/reviews", response_model=ContractReviewList)
    def list_reviews(case_id: str):
        try:
            contract_review_repository.require_case(case_id)
        except TaskCaseNotFoundError as error:
            raise_review_error(error)
        items = contract_review_repository.list(case_id)
        return ContractReviewList(items=items, total=len(items))

    @app.get("/api/reviews/{review_id}", response_model=ContractReviewDetail)
    def get_review(review_id: str):
        try:
            return contract_review_repository.detail(review_id)
        except ContractReviewNotFoundError as error:
            raise_review_error(error)

    @app.post(
        "/api/reviews/{review_id}/versions",
        response_model=ContractReviewDetail,
        status_code=201,
    )
    def save_review_version(review_id: str, payload: ContractReviewVersionCreate):
        try:
            contract_review_repository.require_case(contract_review_repository.get(review_id).case_id, writable=True)
            contract_review_repository.save_manual_version(
                review_id,
                body=payload.body,
                base_version_id=payload.base_version_id,
            )
            return contract_review_repository.detail(review_id)
        except ContractReviewNotFoundError as error:
            raise_review_error(error)
        except (TaskCaseNotFoundError, CaseArchivedError) as error:
            raise_review_error(error)

    @app.post("/api/reviews/{review_id}/confirm", response_model=ContractReviewDetail)
    async def confirm_review(review_id: str):
        try:
            review = contract_review_repository.get(review_id)
            contract_review_repository.require_case(review.case_id, writable=True)
            detail = contract_review_repository.confirm(review_id)
        except (
            ContractReviewNotFoundError,
            CaseArchivedError,
            ContractReviewConfirmationError,
        ) as error:
            raise_review_error(error)
        waiting_run = agent_store.mark_approved_by_review(review_id)
        if waiting_run is not None:
            task_service.repository.record_agent_decision(
                waiting_run.task_id,
                waiting_run.attempt_id,
                result={
                    **(waiting_run.result or {}),
                    "approval": {"decision": "approve", "source": "review_confirm"},
                },
                stage="Agent 审查已通过",
                detail="合同审查页确认",
            )
            inbox_item_repository.mark_ref_done("agent_run", waiting_run.id)
            try:
                await agent_runtime.delete_thread(waiting_run.thread_id)
            except Exception:
                logging.getLogger(__name__).warning("确认合同审查后清理 Agent checkpoint 失败", exc_info=True)
        return detail

    @app.post("/api/reviews/{review_id}/generate", response_model=Task, status_code=201)
    async def generate_review(review_id: str, client_request_id: str | None = Header(default=None)):
        try:
            review = contract_review_repository.get(review_id)
            contract_review_repository.require_case(review.case_id, writable=True)
            snapshot = review_handler.prepare(review_id)
            task = await task_service.create_task(
                case_id=review.case_id,
                task_type="review",
                title=f"合同审查：{review.title}",
                input_snapshot=snapshot,
                model_role="contract_review",
                client_request_id=client_request_id,
            )
            return task
        except (
            ContractReviewNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            ContractReviewValidationError,
            TaskStateError,
            TaskIdempotencyConflictError,
        ) as error:
            raise_review_error(error)

    @app.post("/api/reviews/{review_id}/agent-generate", response_model=Task, status_code=201)
    async def generate_review_with_agent(review_id: str, client_request_id: str | None = Header(default=None)):
        try:
            review = contract_review_repository.get(review_id)
            contract_review_repository.require_case(review.case_id, writable=True)
            if agent_store.find_waiting_by_review(review_id) is not None:
                raise HTTPException(status_code=409, detail="该合同审查已有等待审批的 Agent 运行，请先确认或驳回")
            snapshot = agent_review_handler.prepare(review_id)
            task = await task_service.create_task(
                case_id=review.case_id,
                task_type="agent_review",
                title=f"Agent 合同审查：{review.title}",
                input_snapshot=snapshot,
                model_role="contract_review_agent",
                client_request_id=client_request_id,
            )
            return task
        except (
            ContractReviewNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            ContractReviewValidationError,
            TaskStateError,
            TaskIdempotencyConflictError,
        ) as error:
            raise_review_error(error)

    @app.get("/api/reviews/{review_id}/agent-run", response_model=AgentRunDetail)
    def get_review_agent_run(review_id: str):
        run = agent_store.find_by_review(review_id)
        if run is None:
            raise HTTPException(status_code=404, detail="该合同审查尚无 Agent 运行记录")
        return AgentRunDetail(run=run, events=agent_store.list_events(run.id))

    @app.get("/api/agent-runs", response_model=AgentRunList)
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

    @app.get("/api/agent-runs/{run_id}", response_model=AgentRunDetail)
    def get_agent_run(run_id: str):
        run = agent_store.find_run(run_id)
        if run is None:
            raise HTTPException(status_code=404, detail="Agent 运行记录不存在")
        return AgentRunDetail(run=run, events=agent_store.list_events(run_id))

    @app.get("/api/agent-runs/{run_id}/events", response_model=AgentEventList)
    def list_agent_run_events(run_id: str, limit: int = Query(default=200, ge=1, le=500)):
        if agent_store.find_run(run_id) is None:
            raise HTTPException(status_code=404, detail="Agent 运行记录不存在")
        items = agent_store.list_events(run_id, limit=limit)
        return AgentEventList(items=items, total=agent_store.count_events(run_id))

    @app.post("/api/agent-runs/{run_id}/resume", response_model=AgentRunDetail)
    async def resume_agent_run(run_id: str, payload: AgentResumeRequest):
        run = agent_store.find_run(run_id)
        if run is None:
            raise HTTPException(status_code=404, detail="Agent 运行记录不存在")
        if run.status != "waiting_approval":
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
                if expected_version_id and current_version_id and expected_version_id != current_version_id:
                    raise HTTPException(status_code=409, detail="合同审查已产生新版本，请重新发起 Agent 审查")
                if payload.decision == "approve":
                    already_confirmed = (
                        detail.current_version is not None and detail.current_version.status == "confirmed"
                    )
                    if not already_confirmed:
                        contract_review_repository.require_case(detail.review.case_id, writable=True)
                        contract_review_repository.confirm(review_id)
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
                "version_id": current_version_id,
                "approval": payload.model_dump(),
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
                if expected_version_id and current_version_id and expected_version_id != current_version_id:
                    raise HTTPException(status_code=409, detail="法律文书已产生新版本，请重新发起 Agent 起草")
                if payload.decision == "approve":
                    already_confirmed = (
                        detail.current_version is not None and detail.current_version.status == "confirmed"
                    )
                    if not already_confirmed:
                        litigation_document_repository.require_case(detail.document.case_id, writable=True)
                        litigation_document_repository.confirm(document_id)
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
                "version_id": current_version_id,
                "approval": payload.model_dump(),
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
        decided_run = agent_store.update_run(
            run.id,
            status=decided_status,
            result={**(run.result or {}), **decision_result},
            finished_at=utc_now(),
        )
        agent_store.append_event(
            run.id,
            event_type="approval_recorded",
            message=(
                f"律师已确认 Agent {action_label}草稿"
                if payload.decision == "approve"
                else f"律师已驳回 Agent {action_label}草稿"
            ),
            node="approval",
            payload={"decision": payload.decision, "comment": payload.comment},
        )
        task_service.repository.record_agent_decision(
            run.task_id,
            run.attempt_id,
            result={**(decided_run.result or {}), "approval": payload.model_dump()},
            stage=(
                f"Agent {decision_subject}已通过"
                if payload.decision == "approve"
                else f"Agent {decision_subject}已驳回"
            ),
            detail=payload.comment or ("律师已确认采用草稿" if payload.decision == "approve" else "律师已驳回草稿"),
        )
        inbox_item_repository.mark_ref_done("agent_run", run.id)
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
                    result={**final_result, "approval": payload.model_dump()},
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
        return AgentRunDetail(run=decided_run, events=agent_store.list_events(run.id))

    # ---- 诉讼文书起草路由 ----

    @app.post(
        "/api/cases/{case_id}/litigation-docs",
        response_model=LitigationDocumentDetail,
        status_code=201,
    )
    def create_litigation_doc(case_id: str, payload: LitigationDocumentCreate):
        try:
            litigation_document_repository.require_case(case_id, writable=True)
            doc = litigation_document_repository.create(
                case_id,
                doc_type=payload.doc_type,
                title=payload.title,
                parties=payload.parties,
                claims=payload.claims,
                facts=payload.facts,
                focus_points=payload.focus_points,
            )
            return litigation_document_repository.detail(doc.id)
        except (
            TaskCaseNotFoundError,
            CaseArchivedError,
            LitigationDocumentValidationError,
        ) as error:
            raise_litigation_error(error)

    @app.get(
        "/api/cases/{case_id}/litigation-docs",
        response_model=LitigationDocumentList,
    )
    def list_litigation_docs(case_id: str):
        try:
            litigation_document_repository.require_case(case_id)
        except TaskCaseNotFoundError as error:
            raise_litigation_error(error)
        items = litigation_document_repository.list(case_id)
        return LitigationDocumentList(items=items, total=len(items))

    @app.get(
        "/api/litigation-docs/{doc_id}",
        response_model=LitigationDocumentDetail,
    )
    def get_litigation_doc(doc_id: str):
        try:
            return litigation_document_repository.detail(doc_id)
        except LitigationDocumentNotFoundError as error:
            raise_litigation_error(error)

    @app.get("/api/litigation-docs/{doc_id}/agent-run", response_model=AgentRunDetail)
    def get_litigation_agent_run(doc_id: str):
        run = agent_store.find_by_document(doc_id)
        if run is None:
            raise HTTPException(status_code=404, detail="该法律文书尚无 Agent 运行记录")
        return AgentRunDetail(run=run, events=agent_store.list_events(run.id))

    @app.post(
        "/api/litigation-docs/{doc_id}/versions",
        response_model=LitigationDocumentDetail,
        status_code=201,
    )
    def save_litigation_version(doc_id: str, payload: LitigationDocumentVersionCreate):
        try:
            doc = litigation_document_repository.get(doc_id)
            litigation_document_repository.require_case(doc.case_id, writable=True)
            litigation_document_repository.save_manual_version(
                doc_id,
                body=payload.body,
                base_version_id=payload.base_version_id,
            )
            return litigation_document_repository.detail(doc_id)
        except LitigationDocumentNotFoundError as error:
            raise_litigation_error(error)
        except (TaskCaseNotFoundError, CaseArchivedError) as error:
            raise_litigation_error(error)

    @app.post(
        "/api/litigation-docs/{doc_id}/generate",
        response_model=Task,
        status_code=201,
    )
    async def generate_litigation_doc(
        doc_id: str,
        client_request_id: str | None = Header(default=None),
    ):
        try:
            doc = litigation_document_repository.get(doc_id)
            litigation_document_repository.require_case(doc.case_id, writable=True)
            snapshot = litigation_handler.prepare(doc_id)
            task = await task_service.create_task(
                case_id=doc.case_id,
                task_type="litigation",
                title=f"诉讼文书起草：{doc.title}",
                input_snapshot=snapshot,
                model_role="litigation_drafting",
                client_request_id=client_request_id,
            )
            return task
        except (
            LitigationDocumentNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            LitigationDocumentValidationError,
            TaskStateError,
            TaskIdempotencyConflictError,
        ) as error:
            raise_litigation_error(error)

    @app.post(
        "/api/litigation-docs/{doc_id}/agent-generate",
        response_model=Task,
        status_code=201,
    )
    async def generate_litigation_doc_with_agent(
        doc_id: str,
        client_request_id: str | None = Header(default=None),
    ):
        try:
            doc = litigation_document_repository.get(doc_id)
            litigation_document_repository.require_case(doc.case_id, writable=True)
            if agent_store.find_waiting_by_document(doc_id) is not None:
                raise HTTPException(
                    status_code=409,
                    detail="该法律文书已有等待审批的 Agent 运行，请先确认或驳回",
                )
            snapshot = agent_litigation_handler.prepare(doc_id)
            task = await task_service.create_task(
                case_id=doc.case_id,
                task_type="agent_litigation",
                title=f"Agent 法律文书起草：{doc.title}",
                input_snapshot=snapshot,
                model_role="litigation_agent",
                client_request_id=client_request_id,
            )
            return task
        except (
            LitigationDocumentNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            LitigationDocumentValidationError,
            TaskStateError,
            TaskIdempotencyConflictError,
        ) as error:
            raise_litigation_error(error)

    @app.post(
        "/api/litigation-docs/{doc_id}/confirm",
        response_model=LitigationDocumentDetail,
    )
    async def confirm_litigation_doc(doc_id: str):
        try:
            doc = litigation_document_repository.get(doc_id)
            litigation_document_repository.require_case(doc.case_id, writable=True)
            detail = litigation_document_repository.confirm(doc_id)
        except (
            LitigationDocumentNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            LitigationDocumentConfirmationError,
            LitigationDocumentValidationError,
        ) as error:
            raise_litigation_error(error)
        waiting_run = agent_store.mark_approved_by_document(doc_id)
        if waiting_run is not None:
            task_service.repository.record_agent_decision(
                waiting_run.task_id,
                waiting_run.attempt_id,
                result={
                    **(waiting_run.result or {}),
                    "approval": {"decision": "approve", "source": "document_confirm"},
                },
                stage="Agent 起草已通过",
                detail="法律文书页确认",
            )
            inbox_item_repository.mark_ref_done("agent_run", waiting_run.id)
            try:
                await agent_runtime.delete_thread(waiting_run.thread_id)
            except Exception:
                logging.getLogger(__name__).warning("确认法律文书后清理 Agent checkpoint 失败", exc_info=True)
        return detail

    @app.post(
        "/api/litigation-docs/{doc_id}/exports",
        response_model=DeliveryVersion,
        status_code=201,
    )
    def export_litigation_doc(doc_id: str, payload: ExportCreate):
        try:
            doc = litigation_document_repository.get(doc_id)
            litigation_document_repository.require_case(doc.case_id, writable=True)
            detail = litigation_document_repository.detail(doc_id)
            version = detail.current_version
            if version is None or version.status != "confirmed":
                raise LitigationDocumentValidationError("当前版本未确认，不能导出；请先确认版本")
            issues = validate_litigation_version(doc, version)
            if issues and not payload.keep_issues:
                raise LitigationDocumentConfirmationError(issues)
            status = "draft" if issues else "official"
            exported_at = utc_now()
            if payload.format == "markdown":
                content = render_litigation_markdown(
                    doc.title,
                    doc.doc_type,
                    doc.focus_points,
                    version,
                    status,
                    issues,
                    exported_at,
                ).encode("utf-8")
            else:
                content = render_litigation_docx(
                    doc.title,
                    doc.doc_type,
                    doc.focus_points,
                    version,
                    status,
                    issues,
                    exported_at,
                )
            delivery_id = new_id()
            storage = delivery_storage.save(delivery_id, payload.format, content)
            return delivery_repository.create(
                delivery_id=delivery_id,
                case_id=doc.case_id,
                summary_id=None,
                review_id=None,
                document_id=doc.id,
                kind="litigation_document",
                version_id=version.id,
                summary_title=doc.title,
                version_number=version.version_number,
                fmt=payload.format,
                status=status,
                storage=storage,
                facts={},
                issues=issues,
                exported_at=exported_at,
                generator_provider=version.generator_provider,
                actual_model=version.actual_model,
                task_id=version.task_id,
            )
        except (
            LitigationDocumentNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            LitigationDocumentValidationError,
            LitigationDocumentConfirmationError,
        ) as error:
            raise_litigation_error(error)

    @app.post(
        "/api/summaries/{summary_id}/exports",
        response_model=DeliveryVersion,
        status_code=201,
    )
    def export_summary(summary_id: str, payload: ExportCreate):
        try:
            summary = summary_repository.get(summary_id)
            summary_repository.require_case(summary.case_id, writable=True)
            detail = summary_repository.detail(summary_id)
            version = detail.current_version
            if version is None or version.status != "confirmed":
                raise SummaryValidationError("当前版本未确认，不能导出；请先确认版本")
            issues = list(summary_repository.validate_version(detail.summary, version))
            issues.extend(check_traceability(version.body, version.citations))
            if issues and not payload.keep_issues:
                raise SummaryConfirmationError(issues)
            status = "draft" if issues else "official"
            exported_at = utc_now()
            if payload.format == "markdown":
                content = render_markdown(
                    summary.title,
                    summary.question,
                    version,
                    status,
                    issues,
                    exported_at,
                ).encode("utf-8")
            else:
                content = render_docx(
                    summary.title,
                    summary.question,
                    version,
                    status,
                    issues,
                    exported_at,
                )
            delivery_id = new_id()
            storage = delivery_storage.save(delivery_id, payload.format, content)
            return delivery_repository.create(
                delivery_id=delivery_id,
                case_id=summary.case_id,
                summary_id=summary.id,
                review_id=None,
                document_id=None,
                kind="summary",
                version_id=version.id,
                summary_title=summary.title,
                version_number=version.version_number,
                fmt=payload.format,
                status=status,
                storage=storage,
                facts=summarize_facts(extract_facts(version.body)),
                issues=issues,
                exported_at=exported_at,
                generator_provider=version.generator_provider,
                actual_model=version.actual_model,
                task_id=version.task_id,
            )
        except (
            SummaryNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            SummaryValidationError,
            SummaryConfirmationError,
        ) as error:
            raise_summary_error(error)

    @app.post(
        "/api/reviews/{review_id}/exports",
        response_model=DeliveryVersion,
        status_code=201,
    )
    def export_review(review_id: str, payload: ExportCreate):
        try:
            review = contract_review_repository.get(review_id)
            contract_review_repository.require_case(review.case_id, writable=True)
            detail = contract_review_repository.detail(review_id)
            version = detail.current_version
            if version is None or version.status != "confirmed":
                raise ContractReviewValidationError("当前版本未确认，不能导出；请先确认版本")
            # 合同审查的 review citations 不含 Evidence 引用，用 validate_version 做法条引用校验
            issues = validate_review_version(review, version)
            if issues and not payload.keep_issues:
                raise ContractReviewConfirmationError(issues)
            status = "draft" if issues else "official"
            exported_at = utc_now()
            if payload.format == "markdown":
                content = render_review_markdown(
                    review.title,
                    review.contract_type,
                    review.focus_points,
                    version,
                    status,
                    issues,
                    exported_at,
                ).encode("utf-8")
            else:
                content = render_review_docx(
                    review.title,
                    review.contract_type,
                    review.focus_points,
                    version,
                    status,
                    issues,
                    exported_at,
                )
            delivery_id = new_id()
            storage = delivery_storage.save(delivery_id, payload.format, content)
            return delivery_repository.create(
                delivery_id=delivery_id,
                case_id=review.case_id,
                summary_id=None,
                review_id=review.id,
                document_id=None,
                kind="contract_review",
                version_id=version.id,
                summary_title=review.title,
                version_number=version.version_number,
                fmt=payload.format,
                status=status,
                storage=storage,
                facts={},  # 合同审查暂不做自动事实抽取
                issues=issues,
                exported_at=exported_at,
                generator_provider=version.generator_provider,
                actual_model=version.actual_model,
                task_id=version.task_id,
            )
        except (
            ContractReviewNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            ContractReviewValidationError,
            ContractReviewConfirmationError,
        ) as error:
            raise_review_error(error)

    # ------------------------------------------------------------------
    # R4 关键路径 1：修订引擎适配层（结构化建议 → DOCX 原生修订 + 批注）
    # ------------------------------------------------------------------

    @app.post(
        "/api/reviews/{review_id}/redline",
        response_model=RedlineExportResult,
        status_code=201,
    )
    def export_review_redline(review_id: str, payload: RedlineRequest | None = None):
        try:
            review = contract_review_repository.get(review_id)
            contract_review_repository.require_case(review.case_id, writable=True)
            detail = contract_review_repository.detail(review_id)
            version = detail.current_version
            if version is None:
                raise ContractReviewValidationError("尚无审查版本，不能生成修订版")
            material = material_repository.get(review.material_id)
            if material is None:
                raise ContractReviewValidationError("关联材料不存在")
            if (material.format or "").lower() != "docx":
                raise ContractReviewValidationError("只有 DOCX 格式的合同支持生成 Word 修订版")
            if payload is not None and payload.suggestions is not None:
                suggestions = payload.suggestions
            else:
                decisions = review_decision_repository.list(review.id, version.id)
                suggestions = suggestions_from_risks(version.risks, decisions)
            if not suggestions:
                raise ContractReviewValidationError("没有可生成修订的建议（需同时具备条款引用与修改后条款）")
            source_path = material_storage.original_path(material_repository, review.material_id)
            delivery_id = new_id()
            with tempfile.TemporaryDirectory(dir=str(data_dir)) as tmp_dir:
                output_path = Path(tmp_dir) / f"{delivery_id}.docx"
                try:
                    report = apply_suggestions(source_path, output_path, suggestions)
                except RedlineRejected as error:
                    raise ContractReviewValidationError(str(error)) from error
                if report.applied == 0:
                    raise HTTPException(
                        status_code=422,
                        detail={
                            "code": "no_redline_applied",
                            "message": "所有建议均无法唯一定位，未生成修订版",
                            "report": report.model_dump(),
                        },
                    )
                content = output_path.read_bytes()
            storage = delivery_storage.save(delivery_id, "docx", content)
            delivery = delivery_repository.create(
                delivery_id=delivery_id,
                case_id=review.case_id,
                summary_id=None,
                review_id=review.id,
                document_id=None,
                kind="redline",
                version_id=version.id,
                summary_title=review.title,
                version_number=version.version_number,
                fmt="docx",
                status="draft",
                storage=storage,
                facts={},
                issues=[],
                exported_at=utc_now(),
                generator_provider=version.generator_provider,
                actual_model=version.actual_model,
                task_id=version.task_id,
            )
            return RedlineExportResult(delivery=delivery, report=report)
        except (
            ContractReviewNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            ContractReviewValidationError,
        ) as error:
            raise_review_error(error)

    @app.get(
        "/api/reviews/{review_id}/decisions",
        response_model=RiskDecisionList,
    )
    def list_review_decisions(review_id: str):
        try:
            contract_review_repository.get(review_id)
            detail = contract_review_repository.detail(review_id)
            version = detail.current_version
            if version is None:
                raise ContractReviewValidationError("尚无审查版本")
            items = review_decision_repository.list(review_id, version.id)
            return RiskDecisionList(items=items, total=len(items))
        except (
            ContractReviewNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            ContractReviewValidationError,
        ) as error:
            raise_review_error(error)

    @app.put(
        "/api/reviews/{review_id}/decisions/{risk_index}",
        response_model=RiskDecision,
    )
    def put_review_decision(
        review_id: str,
        risk_index: int,
        payload: RiskDecisionUpsert,
    ):
        try:
            review = contract_review_repository.get(review_id)
            contract_review_repository.require_case(review.case_id, writable=True)
            detail = contract_review_repository.detail(review_id)
            version = detail.current_version
            if version is None:
                raise ContractReviewValidationError("尚无审查版本")
            if risk_index < 0 or risk_index >= len(version.risks):
                raise HTTPException(status_code=404, detail="风险条目不存在")
            return review_decision_repository.upsert(review_id, version.id, risk_index, payload)
        except (
            ContractReviewNotFoundError,
            TaskCaseNotFoundError,
            CaseArchivedError,
            ContractReviewValidationError,
        ) as error:
            raise_review_error(error)

    # ------------------------------------------------------------------
    # R4 文书侧：结构化事实表
    # ------------------------------------------------------------------

    @app.get("/api/cases/{case_id}/fact-sheets", response_model=FactSheetList)
    def list_fact_sheets(case_id: str):
        try:
            items = fact_sheet_repository.list(case_id)
        except FactCaseNotFoundError as error:
            raise HTTPException(status_code=404, detail="案件不存在") from error
        return FactSheetList(items=items, total=len(items))

    @app.get("/api/cases/{case_id}/fact-sheets/latest", response_model=FactSheet)
    def latest_fact_sheet(case_id: str):
        try:
            sheet = fact_sheet_repository.latest(case_id)
        except FactCaseNotFoundError as error:
            raise HTTPException(status_code=404, detail="案件不存在") from error
        if sheet is None:
            raise HTTPException(status_code=404, detail="尚未建立事实表")
        return sheet

    @app.post("/api/cases/{case_id}/fact-sheets", response_model=FactSheet, status_code=201)
    def create_fact_sheet(case_id: str, payload: CaseFacts):
        try:
            return fact_sheet_repository.create_version(case_id, payload)
        except FactCaseNotFoundError as error:
            raise HTTPException(status_code=404, detail="案件不存在") from error
        except CaseArchivedError as error:
            raise HTTPException(status_code=409, detail="案件已归档，不能修改") from error

    @app.post(
        "/api/cases/{case_id}/fact-sheets/{sheet_id}/confirm",
        response_model=FactSheet,
    )
    def confirm_fact_sheet(case_id: str, sheet_id: str):
        try:
            sheet = fact_sheet_repository.confirm(case_id, sheet_id)
        except FactSheetIncompleteError as error:
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "fact_sheet_incomplete",
                    "message": str(error),
                    "missing_fields": error.missing_fields,
                },
            ) from error
        except FactCaseNotFoundError as error:
            raise HTTPException(status_code=404, detail="案件不存在") from error
        except CaseArchivedError as error:
            raise HTTPException(status_code=409, detail="案件已归档，不能修改") from error
        if sheet is None:
            raise HTTPException(status_code=404, detail="事实表不存在")
        return sheet

    # ------------------------------------------------------------------
    # R4 文书侧：可编辑模板库
    # ------------------------------------------------------------------

    @app.get("/api/templates", response_model=DocumentTemplateList)
    def list_document_templates():
        items = document_template_repository.list()
        return DocumentTemplateList(items=items, total=len(items))

    @app.post("/api/templates", response_model=TemplateDetail, status_code=201)
    def create_document_template(payload: TemplateCreate):
        try:
            return document_template_repository.create(payload)
        except TemplateConflictError as error:
            raise HTTPException(status_code=409, detail="同分类下同名模板已存在") from error

    @app.get("/api/templates/{template_id}", response_model=TemplateDetail)
    def get_document_template(template_id: str):
        try:
            return document_template_repository.get(template_id)
        except TemplateNotFoundError as error:
            raise HTTPException(status_code=404, detail="模板不存在") from error

    @app.post("/api/templates/{template_id}/render", response_model=TemplateRenderResponse)
    def render_document_template(template_id: str, payload: TemplateRenderPayload):
        try:
            detail = document_template_repository.get(template_id)
        except TemplateNotFoundError as error:
            raise HTTPException(status_code=404, detail="模板不存在") from error

        if payload.version_id:
            version = next((item for item in detail.versions if item.id == payload.version_id), None)
            if version is None:
                raise HTTPException(status_code=404, detail="模板版本不存在")
        else:
            version = detail.template.current_version or (detail.versions[0] if detail.versions else None)
            if version is None:
                raise HTTPException(status_code=404, detail="模板版本不存在")

        try:
            return render_template(version.body, payload.variables)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    @app.post(
        "/api/templates/{template_id}/versions",
        response_model=TemplateVersion,
        status_code=201,
    )
    def add_document_template_version(template_id: str, payload: TemplateVersionCreate):
        try:
            return document_template_repository.add_version(template_id, payload)
        except TemplateNotFoundError as error:
            raise HTTPException(status_code=404, detail="模板不存在") from error

    @app.post("/api/templates/{template_id}/approve", response_model=TemplateVersion)
    def approve_document_template(template_id: str):
        try:
            return document_template_repository.approve(template_id)
        except TemplateNotFoundError as error:
            raise HTTPException(status_code=404, detail="模板不存在") from error
        except TemplateApprovedError as error:
            raise HTTPException(status_code=409, detail="当前版本已审核") from error

    @app.post(
        "/api/cases/{case_id}/template-exports/{template_id}",
        response_model=DeliveryVersion,
        status_code=201,
    )
    def export_case_template(case_id: str, template_id: str):
        template = get_template(template_id)
        if template is None or template.task_type != "export":
            raise HTTPException(status_code=404, detail="导出模板不存在")
        case = repository.get(case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="案件不存在")
        if case.archived_at is not None:
            raise HTTPException(status_code=409, detail="案件已归档，不能导出")
        try:
            title, content = build_export(
                template_id,
                case.name,
                case_id=case_id,
                material_repository=material_repository,
                fact_sheet_repository=fact_sheet_repository,
                consultation_repository=consultation_repository,
            )
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        delivery_id = new_id()
        storage = delivery_storage.save(delivery_id, "docx", content)
        return delivery_repository.create(
            delivery_id=delivery_id,
            case_id=case_id,
            summary_id=None,
            review_id=None,
            document_id=None,
            kind="template_export",
            version_id="",
            summary_title=title,
            version_number=1,
            fmt="docx",
            status="draft",
            storage=storage,
            facts={},
            issues=[],
            exported_at=utc_now(),
        )

    @app.get("/api/cases/{case_id}/deliveries", response_model=DeliveryList)
    def list_deliveries(case_id: str):
        try:
            summary_repository.require_case(case_id)
        except TaskCaseNotFoundError as error:
            raise_summary_error(error)
        items = delivery_repository.list_by_case(case_id)
        return DeliveryList(items=items, total=len(items))

    @app.get("/api/deliveries/{delivery_id}/download")
    def download_delivery(delivery_id: str):
        try:
            delivery = delivery_repository.get(delivery_id)
            path = delivery_storage.path_for(delivery.storage_key)
        except (DeliveryNotFoundError, OSError, ValueError) as error:
            raise HTTPException(status_code=404, detail="交付文件不存在") from error
        return FileResponse(
            path,
            filename=download_filename(delivery),
            media_type="application/octet-stream",
            headers={"X-Content-Type-Options": "nosniff"},
        )

    @app.get("/api/files", response_model=FileEntryList)
    def list_files(
        q: str = Query(default="", max_length=200),
        source: str = Query(default="all"),
        ext: str = Query(default="", max_length=12),
        case_id: str | None = Query(default=None),
    ):
        try:
            return file_library.list(query=q, source=source, ext=ext, case_id=case_id)
        except FileLibraryError as error:
            raise HTTPException(status_code=422, detail=error.message) from error

    @app.get("/api/files/{file_id}/download")
    def download_file(file_id: str):
        try:
            path, filename = file_library.resolve(file_id)
        except FileLibraryError as error:
            raise HTTPException(status_code=404, detail=error.message) from error
        return FileResponse(
            path,
            filename=filename,
            media_type="application/octet-stream",
            headers={"X-Content-Type-Options": "nosniff"},
        )

    @app.post("/api/files/{file_id}/open")
    def open_file(file_id: str):
        try:
            path, filename = file_library.resolve(file_id)
        except FileLibraryError as error:
            raise HTTPException(status_code=404, detail=error.message) from error
        if sys.platform != "darwin":
            raise HTTPException(status_code=501, detail="当前系统不支持应用内打开，请改用下载")
        try:
            subprocess.Popen(["open", str(path)])
        except OSError as error:
            raise HTTPException(status_code=500, detail="无法调用系统默认应用打开") from error
        return {"opened": True, "name": filename}

    @app.post("/api/files/{file_id}/reveal")
    def reveal_file(file_id: str):
        """在系统文件管理器中定位原文件。"""
        try:
            path, filename = file_library.resolve(file_id)
        except FileLibraryError as error:
            raise HTTPException(status_code=404, detail=error.message) from error
        if sys.platform == "darwin":
            command = ["open", "-R", str(path)]
        elif sys.platform == "win32":
            command = ["explorer", f"/select,{path}"]
        else:
            command = ["xdg-open", str(path.parent)]
        try:
            subprocess.Popen(command)
        except OSError as error:
            raise HTTPException(status_code=500, detail="无法打开文件管理器") from error
        return {"revealed": True, "name": filename, "folder": str(path.parent)}

    @app.get("/api/cases", response_model=CaseList)
    def list_cases(
        include_archived: bool = Query(default=False),
        category: str | None = Query(default=None),
        subcategory: str | None = Query(default=None),
    ):
        items = repository.list(include_archived=include_archived)
        if category:
            items = [item for item in items if item.case_category == category]
        if subcategory:
            items = [item for item in items if item.case_subcategory == subcategory]
        return CaseList(items=items, total=len(items))

    @app.post("/api/cases", response_model=Case, status_code=201)
    def create_case(payload: CaseCreate):
        if payload.client_id is not None and client_repository.get_client(payload.client_id) is None:
            raise HTTPException(status_code=422, detail="客户不存在")
        try:
            category, subcategory = validate_category(payload.case_category, payload.case_subcategory)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        payload = payload.model_copy(update={"case_category": category, "case_subcategory": subcategory})
        try:
            return repository.create(payload)
        except CaseConflictError as error:
            raise HTTPException(status_code=409, detail="同名案件已存在，请使用其他名称") from error

    @app.patch("/api/cases/{case_id}", response_model=Case)
    def update_case(case_id: str, payload: CaseUpdate):
        if "case_category" in payload.model_fields_set:
            try:
                category, subcategory = validate_category(payload.case_category, payload.case_subcategory)
            except ValueError as error:
                raise HTTPException(status_code=422, detail=str(error)) from error
            payload = payload.model_copy(update={"case_category": category, "case_subcategory": subcategory})
        if "client_id" in payload.model_fields_set and payload.client_id is not None:
            if client_repository.get_client(payload.client_id) is None:
                raise HTTPException(status_code=422, detail="客户不存在")
        try:
            case = repository.update_details(case_id, payload)
        except CaseArchivedError as error:
            raise HTTPException(status_code=409, detail="案件已归档，不能修改") from error
        if case is None:
            raise HTTPException(status_code=404, detail="案件不存在")
        return case

    @app.get("/api/cases/{case_id}/members", response_model=MatterMemberList)
    def list_case_members(case_id: str):
        members = repository.list_members(case_id)
        if members is None:
            raise HTTPException(status_code=404, detail="案件不存在")
        return MatterMemberList(items=members, total=len(members))

    @app.get("/api/cases/{case_id}/timeline", response_model=TimelinePage)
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

    # ------------------------------------------------------------------
    # R2 第一刀：客户 / 联系人 / 咨询（最小模型，单用户）
    # ------------------------------------------------------------------

    # ---------------- 期限中心 ----------------
    @app.get("/api/cases/{case_id}/deadlines", response_model=list[dict])
    def list_deadlines(case_id: str):
        return [d.to_dict() for d in deadline_repository.list_by_case(case_id)]

    @app.post("/api/cases/{case_id}/deadlines", response_model=dict, status_code=201)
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

    @app.patch("/api/cases/{case_id}/deadlines/{deadline_id}", response_model=dict)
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

    @app.delete("/api/cases/{case_id}/deadlines/{deadline_id}", status_code=204)
    def delete_deadline(case_id: str, deadline_id: str):
        if not deadline_repository.delete(deadline_id):
            raise HTTPException(status_code=404, detail="期限不存在")
        return None

    # ---------------- 提醒 ----------------
    @app.get("/api/reminders/unread-count")
    def reminders_unread_count():
        return {"count": deadline_repository.count_unread()}

    @app.get("/api/reminders/reminders", response_model=list[dict])
    def reminders_list():
        return [d.to_dict() for d in deadline_repository.list_all()]

    @app.post("/api/reminders/check-and-notify")
    def reminders_check_and_notify():
        result = inbox_item_repository.refresh()
        created = int(result.get("created") or 0)
        return {
            "status": "ok",
            "message": f"已同步期限与任务提醒，新增 {created} 条通知",
            "created": created,
        }

    # ---------------- 审计日志 ----------------
    @app.get("/api/audit-logs", response_model=list[dict])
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

    @app.post("/api/audit-logs", response_model=dict, status_code=201)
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

    # ---------------- 审查表（Review Tables） ----------------
    @app.get("/api/cases/{case_id}/extraction-tables", response_model=list[dict])
    def list_extraction_tables(case_id: str):
        return [table.to_dict() for table in extraction_repository.list_by_case(case_id)]

    @app.post("/api/cases/{case_id}/extraction-tables", response_model=dict, status_code=201)
    def create_extraction_table(case_id: str, payload: dict):
        name = str(payload.get("name") or "").strip()
        raw_columns = payload.get("columns") or []
        if not name:
            raise HTTPException(status_code=422, detail="name 不能为空")
        if not isinstance(raw_columns, list) or not raw_columns:
            raise HTTPException(status_code=422, detail="columns 至少需要一个字段")

        columns: list[dict[str, str]] = []
        for index, item in enumerate(raw_columns, start=1):
            if not isinstance(item, dict):
                raise HTTPException(status_code=422, detail="columns 格式应为对象数组")
            key = str(item.get("key") or f"col_{index}").strip()
            label = str(item.get("label") or key).strip()
            columns.append({"key": key, "label": label})

        table = extraction_repository.create(case_id=case_id, name=name, columns=columns)
        return table.to_dict()

    @app.get("/api/extraction-tables/{table_id}", response_model=dict)
    def get_extraction_table(table_id: str):
        table = extraction_repository.get(table_id)
        if table is None:
            raise HTTPException(status_code=404, detail="审查表不存在")
        return {"table": table.to_dict(), "cells": [c.to_dict() for c in extraction_repository.list_cells(table_id)]}

    @app.put("/api/extraction-tables/{table_id}/cells", response_model=dict)
    def upsert_extraction_cell(table_id: str, payload: dict):
        if extraction_repository.get(table_id) is None:
            raise HTTPException(status_code=404, detail="审查表不存在")
        row_key = str(payload.get("row_key") or "").strip()
        column_key = str(payload.get("column_key") or "").strip()
        if not row_key or not column_key:
            raise HTTPException(status_code=422, detail="row_key 与 column_key 为必填")
        cell = extraction_repository.upsert_cell(
            table_id=table_id,
            row_key=row_key,
            row_label=str(payload.get("row_label") or row_key),
            column_key=column_key,
            value=payload.get("value"),
            source_id=payload.get("source_id"),
            locator=payload.get("locator"),
        )
        return cell.to_dict()

    @app.delete("/api/extraction-tables/{table_id}", status_code=204)
    def delete_extraction_table(table_id: str):
        if not extraction_repository.delete(table_id):
            raise HTTPException(status_code=404, detail="审查表不存在")
        return None

    # ---------------- Playbook 检查 ----------------
    @app.post("/api/cases/{case_id}/playbook/check")
    def run_playbook_check(case_id: str, payload: dict):
        """用启用中的规则逐条比对合同条款，返回 matched / missing。"""
        material_id = str(payload.get("material_id") or "").strip()
        if not material_id:
            raise HTTPException(status_code=422, detail="material_id 为必填")
        try:
            return playbook_checker.check(
                case_id=case_id,
                material_id=material_id,
                our_role=payload.get("our_role"),
            )
        except LookupError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error

    # ---------------- 模型配置（本地 / 云端） ----------------
    def audit_settings_change(action_type: str, target_id: str, snapshot: dict) -> None:
        try:
            audit_repository.insert(
                actor="user",
                action_type=action_type,
                target_entity="app_settings",
                target_id=target_id,
                diff_snapshot=snapshot,
            )
        except Exception:
            logging.getLogger(__name__).warning("设置审计写入失败", exc_info=True)

    @app.get("/api/settings/model")
    def get_model_settings():
        return model_public_state(model_settings_repository.load())

    @app.put("/api/settings/model")
    def update_model_settings(payload: dict):
        state = model_settings_repository.save(payload)
        audit_settings_change(
            "settings.model.update",
            "model",
            {
                "mode": state["mode"],
                "local_model": state["local"]["model"],
                "cloud_model": state["cloud"]["model"],
            },
        )
        return model_public_state(state)

    @app.post("/api/settings/model/test")
    def test_model_settings(payload: dict):
        state = model_settings_repository.load()
        mode = payload.get("mode") if payload.get("mode") in ("local", "cloud") else state["mode"]
        override = payload.get("profile")
        profile = state[mode]
        if isinstance(override, dict):
            profile = {
                **profile,
                **{k: v for k, v in override.items() if not (isinstance(v, str) and not v.strip())},
            }
        return model_test_connection(profile)

    @app.get("/api/settings/model/models")
    def get_model_models(mode: str = "local"):
        state = model_settings_repository.load()
        key = "cloud" if mode in ("remote", "cloud") else "local"
        profile = state[key]
        result = model_test_connection(profile, timeout=2.0)
        configured = [
            name
            for name in dict.fromkeys([str(profile.get("model") or ""), str(profile.get("quality_model") or "")])
            if name
        ]
        models = list(dict.fromkeys([*result.get("models", []), *configured]))
        return {
            "mode": key,
            "models": models,
            "configured": configured,
            "ok": result.get("ok", False),
            "message": result.get("message", ""),
        }

    # ---------------- Agent Runtime 设置 ----------------
    def agent_runtime_settings_state() -> dict:
        settings = load_agent_runtime_settings()
        return {
            "settings": settings.model_dump(mode="json"),
            "defaults": defaults_from_env().model_dump(mode="json"),
            "workflows": agent_runtime.workflows,
            "storage": {
                "runtime_db": agent_store.db_path.name,
                "checkpoint_db": agent_runtime.db_path.name,
            },
        }

    @app.get("/api/settings/agent-runtime")
    def get_agent_runtime_settings_state():
        return agent_runtime_settings_state()

    @app.put("/api/settings/agent-runtime")
    def update_agent_runtime_settings(payload: dict):
        try:
            settings = save_agent_runtime_settings(payload)
        except ValidationError as error:
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "agent_runtime_settings_invalid",
                    "message": "Agent 运行参数无效",
                    "errors": [
                        {
                            "field": ".".join(str(part) for part in item.get("loc", ())),
                            "message": item.get("msg", "invalid"),
                        }
                        for item in error.errors()[:20]
                    ],
                },
            ) from error
        audit_settings_change(
            "settings.agent_runtime.update",
            "agent_runtime",
            settings.model_dump(mode="json"),
        )
        return agent_runtime_settings_state()

    @app.post("/api/settings/agent-runtime/reset")
    def reset_agent_runtime_settings_state():
        settings = reset_agent_runtime_settings()
        audit_settings_change(
            "settings.agent_runtime.reset",
            "agent_runtime",
            settings.model_dump(mode="json"),
        )
        return agent_runtime_settings_state()

    # ---------------- Agent Workspace（助手页配置 / 任务历史） ----------------
    @app.get("/api/agent-workspace")
    def get_agent_workspace():
        return {
            "configs": agent_workspace_repository.load_configs(),
            "tasks": agent_workspace_repository.load_tasks(),
        }

    @app.put("/api/agent-workspace/configs/{agent_id}")
    def save_agent_workspace_config(agent_id: str, payload: dict):
        try:
            config = agent_workspace_repository.save_config(agent_id, payload)
        except AgentWorkspaceValidationError as error:
            raise HTTPException(
                status_code=422,
                detail={"code": "agent_workspace_invalid", "message": str(error)},
            ) from error
        return {"agent_id": agent_id, "config": config}

    @app.get("/api/agent-workspace/tasks")
    def list_agent_workspace_tasks(agent_id: str | None = Query(default=None)):
        tasks = agent_workspace_repository.load_tasks(agent_id)
        return {"items": tasks, "total": len(tasks)}

    @app.post("/api/agent-workspace/tasks", status_code=201)
    def create_agent_workspace_task(payload: dict):
        try:
            return agent_workspace_repository.save_task(payload)
        except AgentWorkspaceValidationError as error:
            raise HTTPException(
                status_code=422,
                detail={"code": "agent_workspace_invalid", "message": str(error)},
            ) from error

    @app.delete("/api/agent-workspace/tasks/{task_id}", status_code=204)
    def delete_agent_workspace_task(task_id: str):
        if not agent_workspace_repository.delete_task(task_id):
            raise HTTPException(status_code=404, detail="Agent 任务不存在")
        return None

    # ---------------- 存储设置（数据目录 / 备份） ----------------
    @app.get("/api/settings/storage")
    def get_storage_settings():
        stored = storage_settings.load_settings()
        env_override = bool(os.getenv("SLP_WORKBENCH_DATA_DIR"))
        return {
            "data_dir": str(Path(data_dir).expanduser()),
            "data_dir_next": str(Path(data_dir).expanduser()) if env_override else stored["data_dir"],
            "env_override": env_override,
            "backup": stored["backup"],
        }

    @app.put("/api/settings/storage/backup")
    def update_storage_backup(payload: dict):
        try:
            backup = storage_settings.update_backup(payload)
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
        return {"backup": backup}

    @app.put("/api/settings/storage/data-dir")
    def update_storage_data_dir(payload: dict):
        try:
            return storage_settings.change_data_dir(data_dir, payload.get("path"))
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
        except OSError as error:
            raise HTTPException(status_code=500, detail=f"数据迁移失败：{error}") from error

    @app.post("/api/settings/storage/backup-now")
    def create_storage_backup():
        try:
            return storage_settings.create_backup_now(data_dir)
        except (ValueError, OSError, sqlite3.Error) as error:
            raise HTTPException(status_code=500, detail=f"备份失败：{error}") from error

    # ---------------- MCP / Skill 配置 ----------------
    @app.get("/api/settings/agents/mcp")
    def get_mcp_servers():
        return {"servers": agent_settings_repository.load()["mcp_servers"]}

    @app.put("/api/settings/agents/mcp")
    def update_mcp_servers(payload: dict):
        servers = payload.get("servers")
        if not isinstance(servers, list):
            raise HTTPException(status_code=422, detail="servers 必须是数组")
        state = agent_settings_repository.save_servers(servers)
        return {"servers": state["mcp_servers"]}

    @app.post("/api/settings/agents/mcp/test")
    def test_mcp_server(payload: dict):
        return test_agent_server(payload.get("server") if "server" in payload else payload)

    @app.get("/api/settings/agents/skills")
    def get_agent_skills():
        return {"skills": agent_settings_repository.load()["skills"]}

    @app.put("/api/settings/agents/skills")
    def update_agent_skills(payload: dict):
        skills = payload.get("skills")
        if not isinstance(skills, list):
            raise HTTPException(status_code=422, detail="skills 必须是数组")
        state = agent_settings_repository.save_skills(skills)
        return {"skills": state["skills"]}

    @app.get("/api/settings/agents/effective")
    def get_effective_agent_context():
        return {
            "skills": agent_settings_repository.enabled_skills(),
            "mcp_servers": agent_settings_repository.enabled_servers(),
        }

    # ---------------- 案件包 ----------------
    @app.get("/api/cases/{case_id}/package")
    def export_case_package(case_id: str):
        """导出结构化案件包（不含材料原件）。"""
        try:
            return export_case(repository.db_path, case_id)
        except LookupError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error

    @app.post("/api/cases/import", status_code=201)
    def import_case_package(payload: dict):
        """导入案件包，创建一个新案件。"""
        try:
            return import_case(repository.db_path, payload.get("package") or payload)
        except PackageError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    # ---------------- 工作流 ----------------
    @app.get("/api/workflow-templates", response_model=list[dict])
    def list_workflow_templates():
        return [item.to_dict() for item in workflow_repository.list_templates()]

    @app.post("/api/workflow-templates", response_model=dict, status_code=201)
    def create_workflow_template(payload: dict):
        name = str(payload.get("name") or "").strip()
        steps = payload.get("steps") or []
        if not name:
            raise HTTPException(status_code=422, detail="name 不能为空")
        if not isinstance(steps, list) or not steps:
            raise HTTPException(status_code=422, detail="steps 至少需要一个步骤")
        normalized = []
        for index, step in enumerate(steps, start=1):
            if not isinstance(step, dict):
                raise HTTPException(status_code=422, detail="steps 格式应为对象数组")
            normalized.append(
                {
                    "key": str(step.get("key") or f"step-{index}"),
                    "title": str(step.get("title") or f"步骤 {index}"),
                    "task_type": step.get("task_type"),
                }
            )
        template = workflow_repository.create_template(
            name=name,
            steps=normalized,
            description=str(payload.get("description") or ""),
        )
        return template.to_dict()

    @app.delete("/api/workflow-templates/{template_id}", status_code=204)
    def delete_workflow_template(template_id: str):
        if not workflow_repository.delete_template(template_id):
            raise HTTPException(status_code=404, detail="模板不存在")
        return None

    @app.get("/api/cases/{case_id}/workflow-runs", response_model=list[dict])
    def list_workflow_runs(case_id: str):
        return [run.to_dict() for run in workflow_repository.list_runs(case_id)]

    @app.post("/api/cases/{case_id}/workflow-runs", response_model=dict, status_code=201)
    def create_workflow_run(case_id: str, payload: dict):
        template_id = payload.get("template_id")
        name = str(payload.get("name") or "").strip()
        steps = payload.get("steps")

        if template_id:
            template = workflow_repository.get_template(str(template_id))
            if template is None:
                raise HTTPException(status_code=404, detail="模板不存在")
            name = name or template.name
            steps = steps or template.steps

        if not name or not steps:
            raise HTTPException(status_code=422, detail="模板不存在或缺少 name/steps")

        try:
            run = workflow_repository.create_run(
                case_id=case_id,
                name=name,
                steps=steps,
                template_id=str(template_id) if template_id else None,
            )
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        return run.to_dict()

    @app.patch("/api/workflow-runs/{run_id}/steps/{step_id}", response_model=dict)
    def update_workflow_step(run_id: str, step_id: str, payload: dict):
        try:
            return workflow_repository.update_step(
                run_id=run_id,
                step_id=step_id,
                status=payload.get("status"),
                task_id=payload.get("task_id"),
            )
        except LookupError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    @app.delete("/api/workflow-runs/{run_id}", status_code=204)
    def delete_workflow_run(run_id: str):
        if not workflow_repository.delete_run(run_id):
            raise HTTPException(status_code=404, detail="工作流实例不存在")
        return None

    # ---------------- 帮助咨询 ----------------
    @app.post("/api/help/attachments")
    async def help_attachment(file: UploadFile = File(...)):
        content = await file.read()
        if len(content) > 10 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="附件不能超过 10MB")
        name = Path(file.filename or "附件").name
        try:
            text = extract_attachment_text(name, content)
        except HelpAssistantError as error:
            raise HTTPException(status_code=error.status_code, detail=error.message) from error
        return {"name": name, "size": len(content), "text": text}

    @app.post("/api/help/chat")
    async def help_chat(payload: dict):
        """就 SLP 使用提问；支持多轮历史、指定模型与会话附件。"""
        try:
            return await help_assistant.ask(
                str(payload.get("question") or ""),
                str(payload.get("mode") or "local"),
                model=payload.get("model"),
                history=payload.get("history"),
                attachments=payload.get("attachments"),
                system_prompt=payload.get("system_prompt"),
                context=payload.get("context"),
                max_tokens=payload.get("max_tokens"),
            )
        except HelpAssistantError as error:
            raise HTTPException(status_code=error.status_code, detail=error.message) from error

    # ---------------- 消息中心（事项） ----------------
    @app.post("/api/inbox/refresh")
    def refresh_inbox_items():
        return inbox_item_repository.refresh()

    @app.get("/api/inbox/items")
    def list_inbox_items(
        status: str | None = Query(default=None),
        kind: str | None = Query(default=None),
        unread_only: bool = Query(default=False),
    ):
        return {
            "items": inbox_item_repository.list(status=status, kind=kind, unread_only=unread_only),
            "unread": inbox_item_repository.unread_count(),
        }

    @app.get("/api/inbox/unread-count")
    def inbox_unread_count():
        return {"count": inbox_item_repository.unread_count()}

    @app.patch("/api/inbox/items/{item_id}")
    def update_inbox_item(item_id: str, payload: dict):
        try:
            return inbox_item_repository.update(
                item_id,
                priority=payload.get("priority"),
                status=payload.get("status"),
                mark_read=bool(payload.get("read")),
            )
        except LookupError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    @app.post("/api/inbox/read-all")
    def read_all_inbox_items():
        return {"updated": inbox_item_repository.mark_all_read()}

    @app.post("/api/inbox/items", status_code=201)
    def create_inbox_item(payload: dict):
        title = str(payload.get("title") or "").strip()
        kind = str(payload.get("kind") or "manual")
        if not title:
            raise HTTPException(status_code=422, detail="title 不能为空")
        try:
            return inbox_item_repository.create(
                kind=kind,
                title=title,
                body=str(payload.get("body") or ""),
                ref_type=str(payload.get("ref_type") or "manual"),
                ref_id=payload.get("ref_id"),
                priority=payload.get("priority") or "normal",
            )
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    # ---------------- 消息中心 ----------------
    @app.get("/api/inbox")
    def get_inbox(limit: int = Query(default=6, ge=1, le=20)):
        """聚合逾期/临期期限、失败任务与最近活动（只读）。"""
        return inbox_repository.summary(limit=limit)

    # ---------------- iCloud 日历同步 ----------------
    @app.get("/api/settings/icloud")
    def get_icloud_settings():
        return icloud_calendar.public_view()

    @app.put("/api/settings/icloud")
    def update_icloud_settings(payload: dict):
        icloud_calendar.save(payload)
        return icloud_calendar.public_view()

    @app.post("/api/settings/icloud/test")
    def test_icloud_settings():
        try:
            return icloud_calendar.test()
        except ICloudError as error:
            raise HTTPException(status_code=error.status_code, detail=error.message) from error

    @app.post("/api/icloud/sync")
    def sync_icloud_calendar():
        try:
            return icloud_calendar.sync()
        except ICloudError as error:
            raise HTTPException(status_code=error.status_code, detail=error.message) from error

    # ---------------- 期限导出 .ics ----------------
    @app.get("/api/deadlines/export.ics")
    def export_deadlines_ics(case_id: str | None = Query(default=None)):
        """导出期限为 iCalendar 文件，可双击导入 macOS / iCloud 日历。"""
        content = ics_exporter.export(case_id)
        return Response(
            content=content,
            media_type="text/calendar; charset=utf-8",
            headers={
                "Content-Disposition": 'attachment; filename="slp-deadlines.ics"',
                "Cache-Control": "no-store",
            },
        )

    # ---------------- 跨案知识库 ----------------
    @app.get("/api/knowledge/search")
    def search_knowledge(
        q: str = Query(default="", max_length=200),
        limit: int = Query(default=20, ge=1, le=50),
    ):
        """在全部案件的材料段落与检索证据中做关键词检索。"""
        return knowledge_repository.search(q, limit=limit)

    # ---------------- 案内助手 ----------------
    @app.post("/api/cases/{case_id}/assistant")
    async def case_assistant(case_id: str, payload: dict):
        """基于本案研究摘要的来源作答，强制引用；无来源时不调用模型。"""
        question = str(payload.get("question") or "").strip()
        if not question:
            raise HTTPException(status_code=422, detail="question 不能为空")

        try:
            summaries = summary_repository.list(case_id)
        except Exception as error:  # 案件不存在等
            raise HTTPException(status_code=404, detail="案件不存在") from error

        ordered = sorted(summaries, key=lambda item: item.updated_at or "", reverse=True)[:3]
        collected: list[dict] = []
        seen: set[str] = set()
        for summary in ordered:
            try:
                detail = summary_repository.detail(summary.id)
            except Exception:
                continue
            for source in detail.sources:
                key = f"{source.kind}:{source.source_id}"
                if key in seen:
                    continue
                seen.add(key)
                collected.append(
                    {
                        "source_id": source.source_id,
                        "title": source.title or "",
                        "text": (source.text or "")[:1500],
                        "locator": source.locator or {},
                        "source_label": source.source_label or "",
                    }
                )
                if len(collected) >= 12:
                    break
            if len(collected) >= 12:
                break

        if not collected:
            return {
                "answer": "",
                "citations": [],
                "source_count": 0,
                "warning": "本案暂无可引用的来源。请先在「智能检索」中加入研究并生成摘要。",
            }

        try:
            result = await capability_gateway.assistant({"question": question, "sources": collected})
        except CapabilityError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error

        by_id = {item["source_id"]: item for item in collected}
        citations = [
            {
                "source_id": source_id,
                "title": by_id[source_id]["title"],
                "locator": by_id[source_id]["locator"],
                "source_label": by_id[source_id]["source_label"],
            }
            for source_id in result.get("citations", [])
            if source_id in by_id
        ]

        warning = result.get("warning") or ""
        if result.get("answer") and not citations:
            warning = warning or "本次回答未提供可核验的引用，请谨慎采用。"

        return {
            "answer": result.get("answer", ""),
            "citations": citations,
            "source_count": len(collected),
            "warning": warning,
        }

    # ---------------- Playbook ----------------
    @app.get("/api/playbook/rules", response_model=list[dict])
    def list_playbook_rules(
        category: str | None = Query(default=None),
        active: bool | None = Query(default=None),
    ):
        return [r.to_dict() for r in playbook_repository.list_all(category=category, active=active)]

    @app.get("/api/playbook/rules/active", response_model=list[dict])
    def list_active_playbook_rules():
        return [r.to_dict() for r in playbook_repository.list_active()]

    @app.post("/api/playbook/rules", response_model=dict, status_code=201)
    def create_playbook_rule(payload: dict):
        name = payload.get("name")
        category = payload.get("category")
        clause_topic = payload.get("clause_topic")
        rule_text = payload.get("rule_text")
        if not all([name, category, clause_topic, rule_text]):
            raise HTTPException(
                status_code=422,
                detail="name、category、clause_topic 与 rule_text 为必填字段",
            )
        rule = playbook_repository.create(
            name=name,
            category=category,
            clause_topic=clause_topic,
            rule_text=rule_text,
            our_role=payload.get("our_role"),
            severity=payload.get("severity", "MEDIUM"),
            active=payload.get("active", True),
        )
        return rule.to_dict()

    @app.patch("/api/playbook/rules/{rule_id}", response_model=dict)
    def update_playbook_rule(rule_id: str, payload: dict):
        if playbook_repository.get(rule_id) is None:
            raise HTTPException(status_code=404, detail="规则不存在")
        rule = playbook_repository.update(
            rule_id=rule_id,
            name=payload.get("name"),
            category=payload.get("category"),
            our_role=payload.get("our_role"),
            clause_topic=payload.get("clause_topic"),
            rule_text=payload.get("rule_text"),
            severity=payload.get("severity"),
            active=payload.get("active"),
        )
        return rule.to_dict()

    @app.delete("/api/playbook/rules/{rule_id}", status_code=204)
    def delete_playbook_rule(rule_id: str):
        if not playbook_repository.delete(rule_id):
            raise HTTPException(status_code=404, detail="规则不存在")
        return None

    @app.get("/api/clients", response_model=ClientList)
    def list_clients(category: str | None = Query(default=None)):
        if category and category not in CLIENT_CATEGORIES:
            raise HTTPException(status_code=422, detail="无效的客户分类")
        items = client_repository.list_clients(category=category)
        return ClientList(items=items, total=len(items))

    @app.post("/api/clients", response_model=Client, status_code=201)
    def create_client(payload: ClientCreate):
        try:
            return client_repository.create_client(payload)
        except ClientConflictError as error:
            raise HTTPException(status_code=409, detail="同名客户已存在，请使用其他名称") from error

    @app.patch("/api/clients/{client_id}", response_model=Client)
    def update_client(client_id: str, payload: ClientUpdate):
        try:
            return client_repository.update_client(client_id, payload)
        except ClientNotFoundError as error:
            raise HTTPException(status_code=404, detail="客户不存在") from error
        except ClientConflictError as error:
            raise HTTPException(status_code=409, detail="同名客户已存在，请使用其他名称") from error

    @app.get("/api/clients/{client_id}", response_model=Client)
    def get_client(client_id: str):
        item = client_repository.get_client(client_id)
        if item is None:
            raise HTTPException(status_code=404, detail="客户不存在")
        return item

    @app.get("/api/clients/{client_id}/contacts", response_model=ContactList)
    def list_contacts(client_id: str):
        try:
            items = client_repository.list_contacts(client_id)
        except ClientNotFoundError as error:
            raise HTTPException(status_code=404, detail="客户不存在") from error
        return ContactList(items=items, total=len(items))

    @app.post("/api/clients/{client_id}/contacts", response_model=Contact, status_code=201)
    def create_contact(client_id: str, payload: ContactCreate):
        try:
            return client_repository.create_contact(client_id, payload)
        except ClientNotFoundError as error:
            raise HTTPException(status_code=404, detail="客户不存在") from error

    @app.patch("/api/clients/{client_id}/contacts/{contact_id}", response_model=Contact)
    def update_contact(client_id: str, contact_id: str, payload: ContactUpdate):
        try:
            return client_repository.update_contact(client_id, contact_id, payload)
        except ClientNotFoundError as error:
            raise HTTPException(status_code=404, detail="客户不存在") from error
        except ContactNotFoundError as error:
            raise HTTPException(status_code=404, detail="联系人不存在") from error

    @app.delete("/api/clients/{client_id}/contacts/{contact_id}", status_code=204)
    def delete_contact(client_id: str, contact_id: str):
        try:
            client_repository.delete_contact(client_id, contact_id)
        except ClientNotFoundError as error:
            raise HTTPException(status_code=404, detail="客户不存在") from error
        except ContactNotFoundError as error:
            raise HTTPException(status_code=404, detail="联系人不存在") from error
        return Response(status_code=204)

    @app.get("/api/consultations", response_model=ConsultationList)
    def list_consultations(status: str | None = Query(default=None)):
        items = consultation_repository.list(status=status)
        return ConsultationList(items=items, total=len(items))

    @app.post("/api/consultations", response_model=Consultation, status_code=201)
    def create_consultation(payload: ConsultationCreate):
        try:
            return consultation_repository.create(payload)
        except ClientNotFoundError as error:
            raise HTTPException(status_code=422, detail="客户不存在") from error

    @app.get("/api/consultations/{consultation_id}", response_model=Consultation)
    def get_consultation(consultation_id: str):
        item = consultation_repository.get(consultation_id)
        if item is None:
            raise HTTPException(status_code=404, detail="咨询不存在")
        return item

    @app.post(
        "/api/consultations/{consultation_id}/convert",
        response_model=Case,
        status_code=201,
    )
    def convert_consultation(
        consultation_id: str,
        payload: ConsultationConvertRequest | None = None,
    ):
        try:
            case = consultation_repository.convert(consultation_id, name=payload.name if payload else None)
        except ConsultationNotConvertibleError as error:
            raise HTTPException(status_code=409, detail="咨询已转案件或已关闭，不能重复转换") from error
        except CaseConflictError as error:
            raise HTTPException(status_code=409, detail="同名案件已存在，请使用其他名称") from error
        if case is None:
            raise HTTPException(status_code=404, detail="咨询不存在")
        return case

    @app.get("/api/cases/{case_id}", response_model=Case)
    def get_case(case_id: str):
        case = repository.get(case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="案件不存在")
        return case

    @app.post("/api/cases/{case_id}/open", response_model=Case)
    def open_case(case_id: str):
        try:
            case = repository.open(case_id)
        except CaseArchivedError as error:
            raise HTTPException(status_code=409, detail="案件已归档，不能作为当前工作案件打开") from error
        if case is None:
            raise HTTPException(status_code=404, detail="案件不存在")
        return case

    @app.post("/api/cases/{case_id}/archive", response_model=Case)
    def archive_case(case_id: str):
        case = repository.archive(case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="案件不存在")
        return case

    @app.get("/api/cases/{case_id}/dashboard")
    def case_dashboard(case_id: str):
        """案件概览：聚合材料、检索、摘要、审查、文书、任务、交付的统计。"""
        case = repository.get(case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="案件不存在")
        with repository.connect() as conn:

            def _count(table: str, extra: str = "") -> int:
                sql = f"SELECT COUNT(*) AS c FROM {table} WHERE case_id = ?"
                if extra:
                    sql += f" AND {extra}"
                row = conn.execute(sql, (case_id,)).fetchone()
                return row["c"] if row else 0

            materials = _count("materials")
            searches = 0  # searches 表不存在，暂时固定为 0
            summaries = _count("research_summaries")
            # research_summary_versions 表没有 case_id，需要通过 research_summaries 连接
            summaries_confirmed = conn.execute(
                """
                SELECT COUNT(*) AS c
                FROM research_summary_versions v
                JOIN research_summaries s ON v.summary_id = s.id
                WHERE s.case_id = ? AND v.status = 'confirmed'
                """,
                (case_id,),
            ).fetchone()["c"]
            reviews = _count("contract_reviews")
            # contract_review_versions 表没有 case_id，需要通过 contract_reviews 连接
            reviews_confirmed = conn.execute(
                """
                SELECT COUNT(*) AS c
                FROM contract_review_versions v
                JOIN contract_reviews c ON v.review_id = c.id
                WHERE c.case_id = ? AND v.status = 'confirmed'
                """,
                (case_id,),
            ).fetchone()["c"]
            litigation_docs = _count("litigation_documents")
            litigation_confirmed = _count(
                "litigation_documents",
                "current_version_id IS NOT NULL",
            )
            tasks_total = _count("tasks")
            tasks_running = _count("tasks", "status IN ('queued', 'running')")
            tasks_completed = _count("tasks", "status = 'completed'")
            tasks_failed = _count("tasks", "status = 'failed'")
            deliveries = _count("delivery_versions")

            # 任务类型分布
            task_types: dict[str, int] = {}
            for row in conn.execute(
                "SELECT task_type, COUNT(*) AS c FROM tasks WHERE case_id = ? GROUP BY task_type",
                (case_id,),
            ):
                task_types[row["task_type"]] = row["c"]

            # 最近 5 条任务
            recent_tasks = [
                {
                    "id": r["id"],
                    "title": r["title"],
                    "status": r["status"],
                    "task_type": r["task_type"],
                    "updated_at": r["updated_at"],
                }
                for r in conn.execute(
                    "SELECT id, title, status, task_type, updated_at FROM tasks WHERE case_id = ? ORDER BY updated_at DESC LIMIT 5",
                    (case_id,),
                )
            ]

        return {
            "case": case.model_dump(),
            "stats": {
                "materials": materials,
                "searches": searches,
                "summaries": summaries,
                "summaries_confirmed": summaries_confirmed,
                "reviews": reviews,
                "reviews_confirmed": reviews_confirmed,
                "litigation_docs": litigation_docs,
                "litigation_confirmed": litigation_confirmed,
                "tasks_total": tasks_total,
                "tasks_running": tasks_running,
                "tasks_completed": tasks_completed,
                "tasks_failed": tasks_failed,
                "deliveries": deliveries,
            },
            "task_types": task_types,
            "recent_tasks": recent_tasks,
        }

    @app.get("/api/tasks", response_model=TaskList)
    def list_tasks(case_id: str | None = Query(default=None)):
        items = task_service.repository.list(case_id=case_id)
        return TaskList(items=items, total=len(items), demo_enabled=enable_task_demo)

    @app.get("/api/tasks/{task_id}", response_model=TaskDetail)
    def get_task(task_id: str):
        try:
            return task_service.repository.get_detail(task_id)
        except (TaskNotFoundError, TaskStateError) as error:
            raise_task_error(error)

    @app.post("/api/tasks/{task_id}/cancel", response_model=Task)
    def cancel_task(task_id: str):
        try:
            return task_service.cancel(task_id)
        except (TaskNotFoundError, TaskStateError) as error:
            raise_task_error(error)

    @app.post("/api/tasks/{task_id}/retry", response_model=Task)
    async def retry_task(task_id: str, payload: TaskRetry | None = None):
        try:
            scope = payload.scope if payload else None
            if scope is not None:
                task = task_service.repository.get(task_id)
                if task.task_type == "search":
                    scope = search_handler.normalize_retry(task.case_id, task.input_snapshot, scope)
                elif task.task_type == "summarize":
                    scope = summary_handler.normalize_retry(scope)
                elif task.task_type == "agent_review":
                    scope = agent_review_handler.normalize_retry(scope)
            return await task_service.retry(task_id, scope=scope)
        except (SearchValidationError, SummaryValidationError, ContractReviewValidationError) as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        except (TaskNotFoundError, CaseArchivedError, TaskStateError) as error:
            raise_task_error(error)

    @app.get("/api/tasks/{task_id}/stream")
    async def stream_task(task_id: str):
        """SSE 流式推送任务进度事件，任务终态后关闭连接。"""

        async def event_generator():
            last_progress = -1
            while True:
                try:
                    detail = task_service.repository.get_detail(task_id)
                except (TaskNotFoundError, TaskStateError):
                    yield f"data: {json.dumps({'type': 'error', 'message': '任务不存在'})}\n\n"
                    return
                progress_changed = (detail.progress or 0) != last_progress
                status_terminal = detail.status in (
                    "completed",
                    "partial",
                    "failed",
                    "cancelled",
                )
                if progress_changed or status_terminal:
                    last_progress = detail.progress or 0
                    yield f"data: {json.dumps(detail.model_dump(), ensure_ascii=False)}\n\n"
                if status_terminal:
                    return
                await asyncio.sleep(0.5)

        return StreamingResponse(event_generator(), media_type="text/event-stream")

    if enable_task_demo:

        @app.post("/api/demo/tasks", response_model=Task, status_code=201)
        async def create_demo_task(payload: DemoTaskCreate):
            try:
                return await task_service.create_task(
                    case_id=payload.case_id,
                    task_type="demo",
                    title="隔离演示任务",
                    input_snapshot={
                        "outcome": payload.outcome,
                        "delay_ms": payload.delay_ms,
                    },
                )
            except (TaskCaseNotFoundError, CaseArchivedError, TaskStateError) as error:
                raise_task_error(error)

    # 分发版通过 SLP_FRONTEND_DIST 指定前端路径；开发版使用默认相对路径
    frontend_dist = (
        Path(os.environ.get("SLP_FRONTEND_DIST", ""))
        if os.environ.get("SLP_FRONTEND_DIST")
        else Path(__file__).resolve().parents[1] / "frontend" / "dist"
    )
    if frontend_dist.exists():
        assets = frontend_dist / "assets"
        if assets.exists():
            app.mount("/assets", StaticFiles(directory=assets), name="assets")

        @app.get("/", include_in_schema=False)
        def index():
            html_path = frontend_dist / "index.html"
            if internal_token:
                # 把内部 token 注入页面，前端 api.ts 从 meta 标签读取并随请求携带。
                # 跨源页面受同源策略限制读不到这份 HTML，token 不会泄露给第三方站点。
                html = html_path.read_text(encoding="utf-8")
                html = html.replace(
                    "</head>",
                    f'<meta name="slp-token" content="{internal_token}"></head>',
                    1,
                )
                return HTMLResponse(html)
            return FileResponse(html_path)
    else:

        @app.get("/", include_in_schema=False)
        def index():
            return {"name": "SLP 法律工作台 API", "status": "ok"}

    return app


app = create_app()
