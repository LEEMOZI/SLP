import os
import sys
import threading
from pathlib import Path
from typing import Any

_DEFAULT_RETRIEVER = None
_RETRIEVER_LOCK = threading.Lock()

# HTTP 检索配置
_LAW_SEARCH_URL = os.environ.get("SLP_LAW_SEARCH_URL", "http://127.0.0.1:8765/search")
_JUDGMENT_SEARCH_URL = os.environ.get("SLP_JUDGMENT_SEARCH_URL", "http://127.0.0.1:8766/search")
_LAW_SEARCH_TOKEN_FILE = os.environ.get(
    "SLP_LAW_SEARCH_TOKEN_FILE", str(Path.home() / ".slp" / "tokens" / "law-search.token")
)
_JUDGMENT_SEARCH_TOKEN_FILE = os.environ.get(
    "SLP_JUDGMENT_SEARCH_TOKEN_FILE", str(Path.home() / ".slp" / "tokens" / "judgment-search.token")
)


def _load_token(token_file: str) -> str | None:
    """从文件加载 token，失败返回 None。"""
    try:
        return Path(token_file).read_text().strip()
    except Exception:
        return None


def _local_law_root() -> Path:
    return Path(__file__).resolve().parents[2] / "MCP" / "law-search"


def get_default_retriever() -> Any:
    global _DEFAULT_RETRIEVER
    if _DEFAULT_RETRIEVER is None:
        with _RETRIEVER_LOCK:
            if _DEFAULT_RETRIEVER is None:
                # 显式配置 HTTP 地址，或打包后本地源码目录不存在时，走 HTTP 模式
                law_url = os.environ.get("SLP_LAW_SEARCH_URL")
                law_root_path = _local_law_root()
                if law_url or not (law_root_path / "core").exists():
                    # HTTP 模式：返回 HTTP retriever
                    try:
                        from .http_retriever import HTTPRetriever
                    except ImportError:
                        import sys as sys_import

                        # 尝试从 apps 目录导入
                        if "apps" not in sys_import.path:
                            sys_import.path.insert(0, str(Path(__file__).resolve().parents[1]))
                        import capability_adapter.http_retriever

                        HTTPRetriever = capability_adapter.http_retriever.HTTPRetriever
                    _DEFAULT_RETRIEVER = HTTPRetriever()
                else:
                    # 本地模式：进程内 import
                    law_root = str(law_root_path)
                    if law_root not in sys.path:
                        sys.path.insert(0, law_root)
                    from core.retrieval_service import get_retriever

                    _DEFAULT_RETRIEVER = get_retriever()
    return _DEFAULT_RETRIEVER


def _first_text(item: dict[str, Any], metadata: dict[str, Any], names: list[str]) -> str:
    for name in names:
        value = item.get(name)
        if value is None:
            value = metadata.get(name)
        if value is not None and str(value).strip():
            return str(value).strip()
    return ""


def _locator(item: dict[str, Any], metadata: dict[str, Any]) -> dict[str, Any]:
    existing = item.get("locator")
    if isinstance(existing, dict):
        return dict(existing)
    locator = {}
    article = _first_text(item, metadata, ["article", "citation_article"])
    page = item.get("page")
    if page is None or page == "":
        page = metadata.get("page_number")
    section = _first_text(item, metadata, ["section", "chapter", "heading"])
    if article:
        locator["article"] = article
    if page is not None and page != "":
        locator["page"] = page
    if section:
        locator["section"] = section
    return locator


def _source_ref(item: dict[str, Any], metadata: dict[str, Any]) -> dict[str, Any]:
    existing = item.get("source_ref")
    if isinstance(existing, dict):
        return dict(existing)
    if existing is not None and str(existing).strip():
        return {"id": str(existing)}
    for key in ("chunk_id", "document_id", "id"):
        value = metadata.get(key)
        if value is not None and str(value).strip():
            return {key: str(value)}
    return {}


def _normalize_result(item: dict[str, Any], rank: int, source: str) -> dict[str, Any]:
    metadata = item.get("metadata") if isinstance(item.get("metadata"), dict) else {}
    content = _first_text(item, metadata, ["content", "document", "text"])
    excerpt = _first_text(item, metadata, ["excerpt", "summary"]) or content[:500]
    law_name = _first_text(item, metadata, ["law_name", "document_title"])
    article = _first_text(item, metadata, ["article", "citation_article"])
    title = _first_text(item, metadata, ["title", "case_name", "document_title"])
    if law_name and law_name not in title:
        title = (law_name + " " + article).strip()
    if not title:
        title = {
            "law": "法律法规",
            "guiding_cases": "指导案例",
            "reference": "业务参考",
        }[source]
    source_label = (
        _first_text(
            item,
            metadata,
            ["source_label", "source_document", "document_title", "law_name"],
        )
        or {
            "law": "法律法规库",
            "guiding_cases": "指导案例库",
            "reference": "业务参考库",
        }[source]
    )
    score = item.get("rerank_score", item.get("score"))
    try:
        score = float(score) if score is not None else None
    except (TypeError, ValueError):
        score = None
    return {
        "title": title,
        "source_label": source_label,
        "excerpt": excerpt,
        "content": content,
        "hit_reason": _first_text(item, metadata, ["hit_reason"]) or "向量召回并经精排命中",
        "match_type": _first_text(item, metadata, ["match_type"]) or "semantic",
        "rank": rank,
        "score": score,
        "locator": _locator(item, metadata),
        "source_ref": _source_ref(item, metadata),
        "metadata": dict(metadata),
    }


def _response(
    source: str,
    query: str,
    filters: dict[str, Any],
    executed_queries: list[dict[str, str]],
    coverage: dict[str, Any],
    results: list[dict[str, Any]],
    status: str = "success",
    error: dict[str, str] | None = None,
) -> dict[str, Any]:
    return {
        "source": source,
        "status": status,
        "query": query,
        "filters": filters,
        "executed_queries": executed_queries,
        "coverage": coverage,
        "results": results,
        "error": error,
    }


def search(
    source: str,
    query: str,
    limit: int = 8,
    filters: dict[str, Any] | None = None,
    retriever: Any = None,
) -> dict[str, Any]:
    filters = dict(filters or {})
    if filters:
        return _response(
            source,
            query,
            filters,
            [],
            {"status": "failed", "applied_filters": []},
            [],
            status="failed",
            error={
                "code": "unsupported_filters",
                "message": "该检索源不支持显式结构化过滤器",
            },
        )
    executed = [{"query": query, "kind": "primary", "status": "submitted"}]
    try:
        engine = retriever if retriever is not None else get_default_retriever()
        # 如果 engine 是 HTTPRetriever，需要使用 asyncio 运行异步方法
        import asyncio
        import sys as sys_module

        try:
            from .http_retriever import HTTPRetriever
        except ImportError:
            if "apps" not in sys_module.path:
                sys_module.path.insert(0, str(Path(__file__).resolve().parents[1]))
            import capability_adapter.http_retriever

            HTTPRetriever = capability_adapter.http_retriever.HTTPRetriever

        if isinstance(engine, HTTPRetriever):
            # HTTPRetriever 是异步的，需要运行协程
            http_retriever = HTTPRetriever()
            loop = asyncio.new_event_loop()
            try:
                asyncio.set_event_loop(loop)
                # 每次创建新的 HTTPRetriever 实例，避免 loop 关闭后的问题
                if source == "law":
                    items, _timing = loop.run_until_complete(http_retriever.search_and_rerank(query, top_k=limit))
                elif source == "guiding_cases":
                    items, _timing = loop.run_until_complete(http_retriever.search_cases(query, top_k=limit))
                elif source == "reference":
                    items, _timing = loop.run_until_complete(http_retriever.search_reference(query, top_k=limit))
                else:
                    raise ValueError("unknown source")
            finally:
                loop.run_until_complete(http_retriever.close())
                asyncio.set_event_loop(None)
                loop.close()
        else:
            # 本地检索器是同步的
            if source == "law":
                items, _timing = engine.search_and_rerank(query, top_k=limit)
            elif source == "guiding_cases":
                items, _timing = engine.search_cases(query, top_k=limit)
            elif source == "reference":
                items, _timing = engine.search_reference(query, top_k=limit)
            else:
                raise ValueError("unknown source")
        normalized = [
            _normalize_result(item, rank, source) for rank, item in enumerate(items, 1) if isinstance(item, dict)
        ]
        coverage = {
            "status": "completed",
            "returned": len(normalized),
            "internal_query_trace": "complete",
            "trace_limitations": [],
        }
        if source == "law":
            coverage.update(
                {
                    "internal_query_trace": "unavailable",
                    "open_query_fallback": "not_observable",
                    "trace_limitations": [
                        "现有 search_and_rerank 不暴露内部归一化、开放查询回退和扩展查询的实际执行 trace；executed_queries 仅记录适配器提交的主查询。"
                    ],
                }
            )
        return _response(source, query, filters, executed, coverage, normalized)
    except Exception:
        import logging

        logging.warning("Retrieval failed for source=%s", source)
        return _response(
            source,
            query,
            filters,
            executed,
            {"status": "failed", "returned": 0},
            [],
            status="failed",
            error={"code": "retrieval_failed", "message": "检索源暂不可用"},
        )
