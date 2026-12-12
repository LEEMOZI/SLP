"""Agent 工具层：只暴露 SLP 授权能力，不允许模型直接访问文件系统或外部服务。"""

from __future__ import annotations

import re
from typing import Any

from ..contract_reviews import ContractReviewDetail, ContractReviewRepository
from ..integrations import CapabilityError
from .schemas import LegalAuthority
from .settings import get_agent_runtime_settings

_ARTICLE_NO_RE = re.compile(r"第[0-9一二三四五六七八九十百千两]+条")
_LAW_NAME_RE = re.compile(r"《([^《》]{2,60})》")


def build_law_query(contract_text: str, contract_type: str = "", focus_points: str = "") -> str:
    parts: list[str] = []
    if contract_type.strip():
        parts.append(f"{contract_type.strip()}合同 相关法律规定")
    if focus_points.strip():
        parts.append(_ARTICLE_NO_RE.sub(" ", focus_points.strip()[:300]))
    if contract_text.strip():
        parts.append(_ARTICLE_NO_RE.sub(" ", contract_text.strip()[:400]))
    return " ".join(part.strip() for part in parts if part.strip()).strip()


def build_legal_query(facts: str, claims: str = "", doc_type_label: str = "法律文书") -> str:
    parts: list[str] = []
    if doc_type_label.strip():
        parts.append(f"{doc_type_label.strip()} 相关法律规定")
    if claims.strip():
        parts.append(_ARTICLE_NO_RE.sub(" ", claims.strip()[:300]))
    if facts.strip():
        parts.append(_ARTICLE_NO_RE.sub(" ", facts.strip()[:400]))
    return " ".join(part.strip() for part in parts if part.strip()).strip()


def _first_text(item: dict[str, Any], metadata: dict[str, Any], names: list[str]) -> str:
    for name in names:
        value = item.get(name)
        if value is None:
            value = metadata.get(name)
        if value is not None and str(value).strip():
            return str(value).strip()
    return ""


def parse_authorities(result: dict[str, Any], limit: int = 8) -> list[LegalAuthority]:
    authorities: list[LegalAuthority] = []
    items = result.get("items") or result.get("results")
    if not isinstance(items, list):
        return authorities

    for item in items:
        if not isinstance(item, dict):
            continue
        metadata = item.get("metadata") if isinstance(item.get("metadata"), dict) else {}
        locator = item.get("locator") if isinstance(item.get("locator"), dict) else {}
        title = _first_text(item, metadata, ["title", "document_title", "law_name"])
        law_name = _first_text(item, metadata, ["law_name", "document_title"])
        if not law_name:
            match = _LAW_NAME_RE.search(title)
            law_name = match.group(1).strip() if match else title[:60]
        content = _first_text(item, metadata, ["content", "text", "excerpt"])
        article = str(locator.get("article") or metadata.get("article") or "").strip()
        if not article and content:
            match = _ARTICLE_NO_RE.search(content[:300])
            article = match.group(0).strip() if match else ""
        if not law_name and not content:
            continue
        handle = f"L{len(authorities) + 1}"
        authorities.append(
            LegalAuthority(
                handle=handle,
                law_name=law_name[:120],
                article=article[:40],
                title=(title or f"{law_name} {article}".strip())[:300],
                snippet=content[:2000],
                source_ref=item.get("source_ref") if isinstance(item.get("source_ref"), dict) else {},
                locator=locator,
                verified=bool(law_name and article),
            )
        )
        if len(authorities) >= limit:
            break
    return authorities


class AgentTools:
    """合同审查工作流可用的最小工具集。"""

    def __init__(
        self,
        reviews: ContractReviewRepository,
        gateway: Any,
        *,
        law_limit: int | None = None,
    ) -> None:
        self.reviews = reviews
        self.gateway = gateway
        self.law_limit = law_limit

    def load_review(self, review_id: str, case_id: str) -> ContractReviewDetail:
        detail = self.reviews.detail(review_id)
        if detail.review.case_id != case_id:
            raise ValueError("合同审查与任务不属于同一案件")
        return detail

    def load_contract_text(self, material_id: str, case_id: str) -> str:
        return self.reviews.resolve_material_text(material_id, case_id)

    async def search_law(self, query: str, limit: int | None = None) -> tuple[list[LegalAuthority], str]:
        if not query.strip():
            return [], "检索问题为空，本次审查未附法条来源"
        resolved_limit = (
            limit if limit is not None else (self.law_limit or get_agent_runtime_settings().law_search_limit)
        )
        try:
            result = await self.gateway.search(
                "law",
                {"query": query[:2000], "limit": resolved_limit, "filters": {}},
            )
        except CapabilityError:
            return [], "法条检索服务暂不可用，本次审查未附法条来源"
        authorities = parse_authorities(result, limit=resolved_limit)
        if not authorities:
            return [], "本次检索未命中可用法条，审查报告中的法律依据需人工核实"
        return authorities, ""
