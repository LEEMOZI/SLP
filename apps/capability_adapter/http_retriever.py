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
        self._law_search_url = _LAW_SEARCH_URL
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

    async def search_law(self, question: str, top_k: int = 8) -> tuple[list[dict], dict]:
        """调用 law-search HTTP endpoint 检索法律法规。

        Returns:
            (results, timing) where results is list of hit dicts
        """
        client = await self._get_client()
        token = self._law_token
        if not token:
            raise RuntimeError(
                f"law-search token not found at {_LAW_SEARCH_TOKEN_FILE}. "
                "Please run `slp token law-search` to generate it."
            )

        try:
            response = await client.post(
                self._law_search_url,
                json={"question": question, "limit": top_k},
                headers={"Authorization": f"Bearer {token}"},
            )
            response.raise_for_status()
            data = response.json()

            results = data.get("results", [])
            timing = {
                "latency_ms": data.get("latency_ms", 0),
                "status": data.get("status", "unknown"),
            }
            return results, timing
        except httpx.HTTPStatusError as e:
            raise RuntimeError(f"law-search HTTP error {e.response.status_code}: {e.response.text}")
        except httpx.RequestError as e:
            raise RuntimeError(f"law-search request failed: {e}")

    async def search_and_rerank(self, question: str, top_k: int = 8) -> tuple[list[dict], dict]:
        """调用 law-search HTTP endpoint 检索法律法规（同步接口）。

        Returns:
            (results, timing) where results is list of hit dicts
        """
        return await self.search_law(question, top_k)

    async def search_cases(self, question: str, top_k: int = 6) -> tuple[list[dict], dict]:
        """调用 judgment-search HTTP endpoint 检索案例。

        Returns:
            (results, timing) where results is list of hit dicts
        """
        client = await self._get_client()
        token = self._judgment_token
        if not token:
            raise RuntimeError(
                f"judgment-search token not found at {_JUDGMENT_SEARCH_TOKEN_FILE}. "
                "Please run `slp token judgment-search` to generate it."
            )

        try:
            response = await client.post(
                self._judgment_search_url,
                json={"question": question, "limit": top_k},
                headers={"Authorization": f"Bearer {token}"},
            )
            response.raise_for_status()
            data = response.json()

            results = data.get("results", [])
            timing = {
                "latency_ms": data.get("latency_ms", 0),
                "status": data.get("status", "unknown"),
            }
            return results, timing
        except httpx.HTTPStatusError as e:
            raise RuntimeError(f"judgment-search HTTP error {e.response.status_code}: {e.response.text}")
        except httpx.RequestError as e:
            raise RuntimeError(f"judgment-search request failed: {e}")

    async def search_reference(self, question: str, top_k: int = 6) -> tuple[list[dict], dict]:
        """调用 law-search HTTP endpoint 检索业务参考。

        Returns:
            (results, timing) where results is list of hit dicts
        """
        client = await self._get_client()
        token = self._law_token
        if not token:
            raise RuntimeError(
                f"law-search token not found at {_LAW_SEARCH_TOKEN_FILE}. "
                "Please run `slp token law-search` to generate it."
            )

        try:
            response = await client.post(
                self._law_search_url,
                json={"question": question, "limit": top_k},
                headers={"Authorization": f"Bearer {token}"},
            )
            response.raise_for_status()
            data = response.json()

            results = data.get("results", [])
            timing = {
                "latency_ms": data.get("latency_ms", 0),
                "status": data.get("status", "unknown"),
            }
            return results, timing
        except httpx.HTTPStatusError as e:
            raise RuntimeError(f"law-search reference HTTP error {e.response.status_code}: {e.response.text}")
        except httpx.RequestError as e:
            raise RuntimeError(f"law-search reference request failed: {e}")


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
