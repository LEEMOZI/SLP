import hmac
import json
import os
from contextvars import ContextVar
from copy import copy
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, constr, Field, StrictInt

from apps.model_policy import local_endpoint, MODEL_PATHS, revision

from . import parser as parser_module
from .assistant import (
    AssistantError,
    AssistantGenerator,
    AssistantRequest,
)
from .judgments import (
    BlobReader,
    InvalidSourceReference,
    JudgmentEngine,
    SourceNotFound,
    SourceUnavailable,
)
from .litigation_generator import (
    LitigationGenerationError,
    LitigationGenerator,
    LitigationRequest,
)
from .parser import MaterialParser, PARSER_VERSION, ParserLimits
from .retrieval import search as retrieval_search
from .review_generator import (
    ReviewGenerationError,
    ReviewGenerator,
    ReviewRequest,
)
from .structured import (
    StructuredGenerationError,
    StructuredGenerator,
    StructuredRequest,
)
from .summarizer import (
    SummaryGenerationError,
    SummaryGenerator,
    SummaryRequest,
    SummarySettings,
)

APP_VERSION = "0.6.2"


def _default_material_root() -> str:
    """优先跟随工作台的数据目录设置，避免切换数据目录后解析不到材料。"""
    try:
        config = json.loads((Path.home() / ".slp-workbench" / "storage.json").read_text(encoding="utf-8"))
        data_dir = config.get("data_dir")
        if isinstance(data_dir, str) and data_dir.strip():
            return str(Path(data_dir).expanduser() / "files" / "cases")
    except (OSError, ValueError):
        pass
    return "~/.slp-workbench/dev/files/cases"


def _default_judgment_db_dir(module_root: Path) -> Path:
    """裁判文书库约 267GB，不进分发包：开发环境直接读仓库目录，
    打包后的适配器再按常用位置查找（可用 SLP_JUDGMENT_DB_DIR 显式覆盖）。"""
    candidates = [
        module_root / "MCP" / "judgment-search" / "data" / "judgments",
        Path.home() / ".slp-workbench" / "judgments",
    ]
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return candidates[0]


def _configured_judgment_blob_dir() -> Path | None:
    env_value = os.environ.get("SLP_JUDGMENT_BLOB_DIR", "").strip() or os.environ.get("JUDGMENT_BLOB_DIR", "").strip()
    if env_value:
        return Path(env_value).expanduser()
    config_path = Path(
        os.environ.get("SLP_JUDGMENT_STORAGE_CONFIG", "~/.slp-workbench/judgment_storage.json")
    ).expanduser()
    try:
        payload = json.loads(config_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(payload, dict):
        return None
    raw = str(payload.get("blob_dir") or payload.get("judgment_blob_dir") or "").strip()
    return Path(raw).expanduser() if raw else None


@dataclass(frozen=True)
class AdapterSettings:
    material_root: Path
    judgment_db_dir: Path
    parser_limits: ParserLimits
    judgment_blob_dir: Path | None = None
    token: str = ""
    judgment_deadline_s: float = 45.0
    summary: SummarySettings = field(default_factory=SummarySettings.from_env)

    @classmethod
    def from_env(cls) -> "AdapterSettings":
        module_root = Path(__file__).resolve().parents[2]
        deadline = _positive_float_env("SLP_JUDGMENT_SEARCH_DEADLINE_S", 45.0)
        material_env = os.environ.get("SLP_WORKBENCH_MATERIAL_ROOT", "").strip()
        return cls(
            material_root=Path(material_env or _default_material_root()).expanduser(),
            judgment_db_dir=Path(
                os.environ.get("SLP_JUDGMENT_DB_DIR", "").strip() or _default_judgment_db_dir(module_root)
            ).expanduser(),
            judgment_blob_dir=_configured_judgment_blob_dir(),
            parser_limits=ParserLimits.from_env(),
            token=os.environ.get("SLP_CAPABILITY_ADAPTER_TOKEN", ""),
            judgment_deadline_s=deadline,
        )


def _positive_float_env(name: str, default: float) -> float:
    try:
        value = float(os.environ.get(name, str(default)))
    except (TypeError, ValueError):
        return default
    return value if value > 0 else default


class ParseRequest(BaseModel):
    material_id: constr(strip_whitespace=True, min_length=1, max_length=128)
    parse_version_id: constr(strip_whitespace=True, min_length=1, max_length=128)
    path: constr(min_length=1, max_length=4096)
    sha256: constr(pattern=r"^[0-9a-fA-F]{64}$")


class SearchRequest(BaseModel):
    query: constr(strip_whitespace=True, min_length=1, max_length=2000)
    limit: StrictInt = Field(default=8, ge=1, le=50)
    filters: dict[str, Any] = Field(default_factory=dict)


class JudgmentSearchRequest(BaseModel):
    query: constr(strip_whitespace=True, min_length=1, max_length=2000)
    year_from: StrictInt | None = Field(default=None, ge=1000, le=9999)
    year_to: StrictInt | None = Field(default=None, ge=1000, le=9999)
    court: constr(strip_whitespace=True, max_length=200) = ""
    cause: constr(strip_whitespace=True, max_length=200) = ""
    limit: StrictInt = Field(default=10, ge=1, le=50)


class JudgmentSourceRequest(BaseModel):
    year: StrictInt = Field(..., ge=1000, le=9999)
    rowid: StrictInt = Field(..., ge=1)


def create_app(
    settings: AdapterSettings | None = None,
    material_parser: MaterialParser | None = None,
    retriever: Any = None,
    judgment_engine: JudgmentEngine | None = None,
    summary_generator: SummaryGenerator | None = None,
    review_generator: ReviewGenerator | None = None,
    litigation_generator: LitigationGenerator | None = None,
    structured_generator: StructuredGenerator | None = None,
) -> FastAPI:
    dynamic_model_settings = (
        settings is None
        and summary_generator is None
        and review_generator is None
        and litigation_generator is None
        and structured_generator is None
    )
    settings = settings or AdapterSettings.from_env()
    material_parser = material_parser or MaterialParser(settings.material_root, settings.parser_limits)
    judgment_engine = judgment_engine or JudgmentEngine(
        settings.judgment_db_dir,
        deadline_s=settings.judgment_deadline_s,
        blobs=BlobReader(settings.judgment_blob_dir),
    )
    summary_generator = summary_generator or SummaryGenerator(settings.summary)
    review_generator = review_generator or ReviewGenerator(settings=settings.summary, retriever=retriever)
    litigation_generator = litigation_generator or LitigationGenerator(settings=settings.summary, retriever=retriever)
    assistant_generator = AssistantGenerator(settings=settings.summary)
    structured_generator = structured_generator or StructuredGenerator(settings.summary)
    app = FastAPI(title="SLP Capability Adapter", version=APP_VERSION)
    app.state.settings = settings
    app.state.material_parser = material_parser
    app.state.retriever = retriever
    app.state.judgment_engine = judgment_engine
    app.state.summary_generator = summary_generator
    app.state.review_generator = review_generator
    app.state.litigation_generator = litigation_generator
    app.state.assistant_generator = assistant_generator
    app.state.structured_generator = structured_generator
    if hasattr(judgment_engine, "blobs"):
        app.router.on_shutdown.append(judgment_engine.blobs.close)

    pinned = ContextVar("model_settings", default=None)

    @app.middleware("http")
    async def internal_token_auth(request: Request, call_next):
        if settings.token and request.url.path.startswith("/v1/") and request.url.path != "/v1/capabilities":
            supplied = request.headers.get("X-SLP-Internal-Token", "")
            if not hmac.compare_digest(supplied, settings.token):
                return JSONResponse(status_code=401, content={"detail": "未授权"})
        if dynamic_model_settings and request.url.path in MODEL_PATHS:
            try:
                before = revision()
                target = SummarySettings.from_env()
                if request.headers.get("X-SLP-Model-Revision", before) != before or revision() != before:
                    return JSONResponse(status_code=503, content={"detail": "工作台和适配器模型配置不同步，请重试"})
                if not local_endpoint(target.openai_base_url):
                    return JSONResponse(
                        status_code=403, content={"detail": "案件生成只允许 Studio 本机模型，请切换本地配置"}
                    )
            except (ValueError, OSError, TypeError, AttributeError):
                return JSONResponse(status_code=503, content={"detail": "无法确认模型配置，已暂停请求"})
            scope = pinned.set(target)
            try:
                response = await call_next(request)
                response.headers["X-SLP-Model-Revision"] = before
                return response
            finally:
                pinned.reset(scope)
        return await call_next(request)

    def configured(generator):
        """固定单次请求的模型档案，其他请求刷新设置时不会改变它。"""
        if not dynamic_model_settings:
            return generator
        try:
            instance = copy(generator)
            instance.settings = pinned.get() or SummarySettings.from_env()
            return instance
        except (OSError, ValueError) as error:
            raise HTTPException(503, "无法确认模型配置，已暂停请求") from error

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, _error: RequestValidationError):
        return JSONResponse(status_code=422, content={"detail": "请求参数无效"})

    @app.exception_handler(Exception)
    async def unexpected_error(_request: Request, _error: Exception):
        return JSONResponse(status_code=500, content={"detail": "内部能力调用失败"})

    @app.get("/v1/capabilities")
    def capabilities() -> dict[str, Any]:
        sources = [
            {"id": "law", "status": "lazy"},
            {"id": "guiding_cases", "status": "lazy"},
            {"id": "reference", "status": "lazy"},
            {
                "id": "judgments",
                "status": "available" if judgment_engine._available_dbs() else "unavailable",
            },
        ]
        judgment_status = (
            judgment_engine.status()
            if hasattr(judgment_engine, "status")
            else {
                "index": {
                    "status": "available" if judgment_engine._available_dbs() else "unavailable",
                    "databases": len(judgment_engine._available_dbs()),
                },
                "fulltext": {"configured": False, "root": None, "available": False, "reason": "unknown"},
            }
        )
        return {
            "version": APP_VERSION,
            "parser": {
                "formats": ["pdf", "docx", "txt", "md"],
                "version": PARSER_VERSION,
                "ocr_available": parser_module.ocr_available(),
                "limits": settings.parser_limits.as_dict(),
            },
            "sources": sources,
            "judgments": judgment_status,
            "summary": configured(summary_generator).capability(),
            "review": configured(review_generator).capability(),
            "structured": configured(structured_generator).capability(),
        }

    @app.post("/v1/parse")
    def parse(payload: ParseRequest) -> StreamingResponse:
        def events():
            try:
                for event in material_parser.parse(
                    payload.material_id,
                    payload.parse_version_id,
                    payload.path,
                    payload.sha256,
                ):
                    yield json.dumps(event, ensure_ascii=False, allow_nan=False) + "\n"
            except Exception:
                yield (
                    json.dumps(
                        {
                            "type": "error",
                            "material_id": payload.material_id,
                            "parse_version_id": payload.parse_version_id,
                            "status": "failed",
                            "error": {
                                "code": "parse_failed",
                                "message": "材料解析失败",
                            },
                        },
                        ensure_ascii=False,
                    )
                    + "\n"
                )

        return StreamingResponse(events(), media_type="application/x-ndjson")

    def run_retrieval(source: str, payload: SearchRequest) -> dict[str, Any]:
        return retrieval_search(
            source,
            payload.query,
            limit=payload.limit,
            filters=payload.filters,
            retriever=app.state.retriever,
        )

    @app.post("/v1/search/law")
    def search_law(payload: SearchRequest) -> dict[str, Any]:
        return run_retrieval("law", payload)

    @app.post("/v1/search/guiding-cases")
    def search_guiding_cases(payload: SearchRequest) -> dict[str, Any]:
        return run_retrieval("guiding_cases", payload)

    @app.post("/v1/search/reference")
    def search_reference(payload: SearchRequest) -> dict[str, Any]:
        return run_retrieval("reference", payload)

    @app.post("/v1/search/judgments")
    def search_judgments(payload: JudgmentSearchRequest) -> dict[str, Any]:
        if payload.year_from is not None and payload.year_to is not None and payload.year_from > payload.year_to:
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "invalid_year_range",
                    "message": "起始年份不能晚于结束年份",
                },
            )
        return judgment_engine.search(
            payload.query,
            year_from=payload.year_from,
            year_to=payload.year_to,
            court=payload.court,
            cause=payload.cause,
            limit=payload.limit,
        )

    @app.post("/v1/judgments/source")
    def judgment_source(payload: JudgmentSourceRequest) -> dict[str, Any]:
        try:
            return judgment_engine.read_source(payload.year, payload.rowid)
        except InvalidSourceReference as error:
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_source_ref", "message": "来源引用无效"},
            ) from error
        except SourceNotFound as error:
            raise HTTPException(
                status_code=404,
                detail={"code": "source_not_found", "message": "来源不存在"},
            ) from error
        except SourceUnavailable as error:
            raise HTTPException(
                status_code=503,
                detail={"code": "source_unavailable", "message": str(error) or "来源暂不可用"},
            ) from error

    @app.post("/v1/summaries")
    async def generate_summary(payload: SummaryRequest):
        try:
            return await configured(summary_generator).generate(payload)
        except SummaryGenerationError as error:
            return JSONResponse(
                status_code=error.status_code,
                content={
                    "detail": {
                        "code": error.code,
                        "message": error.message,
                        "provider": payload.provider,
                    }
                },
            )

    @app.post("/v1/reviews")
    async def generate_review(payload: ReviewRequest):
        try:
            return await configured(review_generator).generate(payload)
        except ReviewGenerationError as error:
            return JSONResponse(
                status_code=error.status_code,
                content={
                    "detail": {
                        "code": error.code,
                        "message": error.message,
                    }
                },
            )

    @app.post("/v1/assistant")
    async def run_assistant(payload: AssistantRequest):
        try:
            return await configured(assistant_generator).generate(payload)
        except AssistantError as error:
            return JSONResponse(
                status_code=error.status_code,
                content={"detail": {"code": error.code, "message": error.message}},
            )

    @app.post("/v1/agent/structured")
    async def generate_structured(payload: StructuredRequest):
        try:
            return await configured(structured_generator).generate(payload)
        except StructuredGenerationError as error:
            return JSONResponse(
                status_code=error.status_code,
                content={
                    "detail": {
                        "code": error.code,
                        "message": error.message,
                    }
                },
            )

    @app.post("/v1/litigation")
    async def generate_litigation(payload: LitigationRequest):
        try:
            return await configured(litigation_generator).generate(payload)
        except LitigationGenerationError as error:
            return JSONResponse(
                status_code=error.status_code,
                content={
                    "detail": {
                        "code": error.code,
                        "message": error.message,
                    }
                },
            )

    return app


app = create_app()
