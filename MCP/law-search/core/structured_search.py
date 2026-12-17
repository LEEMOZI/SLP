"""Typed routing shared by Studio's /search and the distribution contract test."""

from typing import Any

SOURCES = {"law": "search_and_rerank", "guiding_cases": "search_cases", "reference": "search_reference"}


LIBRARIES = {"law": "law_library", "guiding_cases": "case_library", "reference": "reference_library"}


def search(engine: Any, source: str, question: str, limit: int) -> dict:
    if not isinstance(source, str) or source not in SOURCES:
        raise ValueError("Invalid source")
    if type(limit) is not int or not 1 <= limit <= 20 or not question.strip():
        raise ValueError("Invalid search input")
    items, _ = getattr(engine, SOURCES[source])(question.strip(), top_k=limit)
    results = []
    for rank, item in enumerate(items[:limit], 1):
        hit = {
            key: item[key]
            for key in (
                "title",
                "case_name",
                "law_name",
                "article",
                "content",
                "document",
                "text",
                "source_label",
                "source_ref",
                "locator",
                "score",
                "rerank_score",
                "excerpt",
                "page",
            )
            if key in item
        }
        metadata = item.get("metadata") or {}
        library = metadata.get("library")
        if library and library != LIBRARIES[source]:
            raise ValueError("Index library does not match request")
        if library and metadata.get("file_hash") and metadata.get("chunk_index") not in (None, ""):
            hit["source_ref"] = {
                "library": library,
                "file_hash": metadata["file_hash"],
                "chunk_index": str(metadata["chunk_index"]),
            }
            locator = dict(hit.get("locator") or {})
            for field, key in (("page", "page_number"), ("article", "citation_article")):
                value = metadata.get(key)
                if value not in (None, "", "None"):
                    locator.setdefault(field, value)
            locator["section"] = "chunk:" + str(metadata["chunk_index"])
            hit["locator"] = locator
        hit["metadata"] = {
            key: metadata.get(key, item.get(key))
            for key in (
                "chunk_id",
                "document_id",
                "id",
                "page_number",
                "section",
                "law_name",
                "article",
                "document_title",
                "case_name",
            )
            if metadata.get(key, item.get(key)) is not None
        }
        hit["rank"] = rank
        results.append(hit)
    return {
        "source": source,
        "status": "success",
        "query": question,
        "results": results,
        "filters": {},
        "executed_queries": [{"query": question, "kind": "primary", "status": "submitted"}],
        "coverage": {"status": "completed", "returned": len(results)},
    }
