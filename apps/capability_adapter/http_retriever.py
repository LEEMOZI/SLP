"""HTTP retriever for capability_adapter - uses law-search/judgment-search HTTP endpoints."""

import asyncio
import os
from pathlib import Path

import httpx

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


class HTTPRetriever:
    """HTTP retriever that calls law-search and judgment-search HTTP endpoints."""

    def __init__(self):
        self._law_search_url = (
            os.getenv("SLP_LAW_SEARCH_URL", _LAW_SEARCH_URL).rstrip("/").removesuffix("/search") + "/search"
        )
        self._judgment_search_url = _JUDGMENT_SEARCH_URL
        self._law_token = _load_token(_LAW_SEARCH_TOKEN_FILE)
        self._judgment_token = _load_token(_JUDGMENT_SEARCH_TOKEN_FILE)
        self._client: httpx.AsyncClient | None = None
        self._loop: asyncio.AbstractEventLoop | None = None

    async def _get_client(self) -> httpx.AsyncClient:
        current_loop = asyncio.get_running_loop()
        # 如果 loop 改变了，需要重新创建 client
        if self._client is None or self._loop is not current_loop:
            if self._client is not None:
                await self._client.aclose()
            self._client = httpx.AsyncClient(timeout=60.0)
            self._loop = current_loop
        return self._client

    async def close(self):
        if self._client:
            await self._client.aclose()
            self._client = None

    async def _search(self, source: str, question: str, limit: int) -> tuple[list[dict], dict]:
        if not self._law_token:
            raise RuntimeError("缺少法检凭据")
        client = await self._get_client()
        response = await client.post(
            self._law_search_url,
            json={"source": source, "question": question, "limit": limit},
            headers={"Authorization": f"Bearer {self._law_token}"},
        )
        response.raise_for_status()
        data = response.json()
        if data.get("source") != source or data.get("status") != "success" or not isinstance(data.get("results"), list):
            raise RuntimeError("法检服务返回来源不一致或检索失败")
        return data["results"], {"latency_ms": data.get("latency_ms", 0), "status": "success"}

    async def search_law(self, question: str, top_k: int = 8):
        return await self._search("law", question, top_k)

    async def search_and_rerank(self, question: str, top_k: int = 8):
        return await self.search_law(question, top_k)

    async def search_cases(self, question: str, top_k: int = 6):
        return await self._search("guiding_cases", question, top_k)

    async def search_reference(self, question: str, top_k: int = 6):
        return await self._search("reference", question, top_k)


# 同步包装器（供现有代码调用）
class SyncHTTPRetriever:
    """同步包装的 HTTP retriever。"""

    def __init__(self):
        self._http_retriever = HTTPRetriever()

    def search_law(self, question: str, top_k: int = 8) -> tuple[list[dict], dict]:
        return asyncio.get_event_loop().run_until_complete(self._http_retriever.search_law(question, top_k))

    def search_cases(self, question: str, top_k: int = 6) -> tuple[list[dict], dict]:
        return asyncio.get_event_loop().run_until_complete(self._http_retriever.search_cases(question, top_k))

    def search_reference(self, question: str, top_k: int = 6) -> tuple[list[dict], dict]:
        return asyncio.get_event_loop().run_until_complete(self._http_retriever.search_reference(question, top_k))

    def close(self):
        asyncio.get_event_loop().run_until_complete(self._http_retriever.close())
