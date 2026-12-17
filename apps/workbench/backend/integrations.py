import json
import os
from collections.abc import AsyncGenerator
from typing import Any

import httpx

from apps.model_policy import MODEL_PATHS, revision


async def bind_model_revision(request: httpx.Request):
    if request.url.path in MODEL_PATHS:
        request.headers["X-SLP-Model-Revision"] = revision()


# R1 安全项 10：/api/capabilities 白名单脱敏——只放行前端所需键，
# 上游新增的路径、环境变量、调试字段一律不出网。
_CAPABILITY_TOP_KEYS = {"version", "parser", "sources", "summary", "review", "structured"}
_CAPABILITY_PARSER_KEYS = {"formats", "version", "ocr_available", "limits"}


def sanitize_capabilities(payload: Any) -> dict[str, Any]:
    if not isinstance(payload, dict):
        return {}
    clean: dict[str, Any] = {key: value for key, value in payload.items() if key in _CAPABILITY_TOP_KEYS}
    parser = clean.get("parser")
    if isinstance(parser, dict):
        clean["parser"] = {key: value for key, value in parser.items() if key in _CAPABILITY_PARSER_KEYS}
    return clean


class CapabilityError(Exception):
    pass


class CapabilityGateway:
    def __init__(
        self,
        base_url: str | None = None,
        token: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.base_url = (base_url or os.getenv("SLP_CAPABILITY_ADAPTER_URL", "http://127.0.0.1:8790")).rstrip("/")
        resolved_token = os.getenv("SLP_CAPABILITY_ADAPTER_TOKEN", "") if token is None else token
        self.client = httpx.AsyncClient(
            base_url=self.base_url,
            trust_env=False,
            event_hooks={"request": [bind_model_revision]},
            headers={"X-SLP-Internal-Token": resolved_token} if resolved_token else {},
            timeout=httpx.Timeout(300.0, connect=5.0),
            transport=transport,
        )

    async def capabilities(self) -> dict[str, Any]:
        try:
            response = await self.client.get("/v1/capabilities")
            response.raise_for_status()
            return response.json()
        except (httpx.HTTPError, ValueError) as error:
            raise CapabilityError("能力适配服务暂不可用") from error

    async def parse_events(self, payload: dict[str, Any]) -> AsyncGenerator[dict[str, Any], None]:
        try:
            async with self.client.stream("POST", "/v1/parse", json=payload) as response:
                if response.status_code != 200:
                    await response.aread()
                    raise CapabilityError("材料解析服务请求失败")
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    event = json.loads(line)
                    if not isinstance(event, dict):
                        raise CapabilityError("材料解析服务返回了无效事件")
                    yield event
        except CapabilityError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            raise CapabilityError("材料解析服务连接中断") from error

    async def search(self, source: str, payload: dict[str, Any]) -> dict[str, Any]:
        paths = {
            "law": "/v1/search/law",
            "guiding_cases": "/v1/search/guiding-cases",
            "reference": "/v1/search/reference",
            "judgments": "/v1/search/judgments",
        }
        if source not in paths:
            raise ValueError(f"未知检索来源：{source}")
        try:
            response = await self.client.post(paths[source], json=payload)
            response.raise_for_status()
            result = response.json()
            if not isinstance(result, dict):
                raise CapabilityError("检索服务返回了无效结果")
            return result
        except CapabilityError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            raise CapabilityError("检索服务暂不可用") from error

    async def generate_summary(self, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            response = await self.client.post("/v1/summaries", json=payload)
            if response.status_code != 200:
                message = "摘要生成服务请求失败"
                try:
                    detail = response.json().get("detail")
                    if isinstance(detail, dict) and isinstance(detail.get("message"), str):
                        message = detail["message"]
                except (ValueError, AttributeError):
                    pass
                raise CapabilityError(message)
            result = response.json()
            if not isinstance(result, dict):
                raise CapabilityError("摘要生成服务返回了无效结果")
            return result
        except CapabilityError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            raise CapabilityError("摘要生成服务暂不可用") from error

    async def assistant(self, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            response = await self.client.post("/v1/assistant", json=payload)
            if response.status_code != 200:
                message = "助手服务请求失败"
                try:
                    detail = response.json().get("detail")
                    if isinstance(detail, dict) and isinstance(detail.get("message"), str):
                        message = detail["message"]
                except (ValueError, AttributeError):
                    pass
                raise CapabilityError(message)
            result = response.json()
            if not isinstance(result, dict):
                raise CapabilityError("助手服务返回了无效结果")
            return result
        except CapabilityError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            raise CapabilityError("助手服务暂不可用") from error

    async def generate_structured(self, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            response = await self.client.post("/v1/agent/structured", json=payload)
            if response.status_code != 200:
                message = "结构化生成服务请求失败"
                try:
                    detail = response.json().get("detail")
                    if isinstance(detail, dict) and isinstance(detail.get("message"), str):
                        message = detail["message"]
                except (ValueError, AttributeError):
                    pass
                raise CapabilityError(message)
            result = response.json()
            if not isinstance(result, dict) or not isinstance(result.get("data"), dict):
                raise CapabilityError("结构化生成服务返回了无效结果")
            return result
        except CapabilityError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            raise CapabilityError("结构化生成服务暂不可用") from error

    async def judgment_source(self, year: int, rowid: int) -> dict[str, Any]:
        try:
            response = await self.client.post("/v1/judgments/source", json={"year": year, "rowid": rowid})
            response.raise_for_status()
            return response.json()
        except (httpx.HTTPError, ValueError) as error:
            raise CapabilityError("裁判文书原文暂不可用") from error

    async def generate_review(self, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            response = await self.client.post("/v1/reviews", json=payload)
            if response.status_code != 200:
                message = "合同审查服务请求失败"
                try:
                    detail = response.json().get("detail")
                    if isinstance(detail, dict) and isinstance(detail.get("message"), str):
                        message = detail["message"]
                except (ValueError, AttributeError):
                    pass
                raise CapabilityError(message)
            result = response.json()
            if not isinstance(result, dict):
                raise CapabilityError("合同审查服务返回了无效结果")
            return result
        except CapabilityError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            raise CapabilityError("合同审查服务暂不可用") from error

    async def generate_litigation(self, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            response = await self.client.post("/v1/litigation", json=payload)
            if response.status_code != 200:
                message = "诉讼文书生成服务请求失败"
                try:
                    detail = response.json().get("detail")
                    if isinstance(detail, dict) and isinstance(detail.get("message"), str):
                        message = detail["message"]
                except (ValueError, AttributeError):
                    pass
                raise CapabilityError(message)
            result = response.json()
            if not isinstance(result, dict):
                raise CapabilityError("诉讼文书生成服务返回了无效结果")
            return result
        except CapabilityError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            raise CapabilityError("诉讼文书生成服务暂不可用") from error

    async def close(self) -> None:
        await self.client.aclose()
