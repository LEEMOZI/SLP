"""统一结构化输出适配器。

模型能力差异较大，本模块按以下顺序降级：
1. response_format=json_schema（服务端明确支持时）
2. response_format=json_object
3. prompted JSON（要求模型只输出 JSON）

无论哪种模式，最终都只返回解析后的 dict；Pydantic 契约校验在工作台侧完成。
"""

from __future__ import annotations

import json
import re
from typing import Any, Literal

import httpx
from pydantic import BaseModel, Field

from .summarizer import local_reasoning_options, SummarySettings
from .usage_log import record_model_usage

StructuredMode = Literal["auto", "json_schema", "json_object", "prompt"]
SUPPORTED_MODES = ("auto", "json_schema", "json_object", "prompt")


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1, max_length=200000)


class StructuredRequest(BaseModel):
    task: str = Field(min_length=1, max_length=120)
    messages: list[ChatMessage] = Field(min_length=1, max_length=20)
    json_schema: dict[str, Any] = Field(default_factory=dict)
    mode: StructuredMode = "prompt"
    model_role: Literal["default", "quality"] = "default"
    model: str | None = Field(default=None, max_length=200)
    max_tokens: int = Field(default=4000, ge=256, le=16000)
    temperature: float = Field(default=0.1, ge=0, le=1)


class StructuredGenerationError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def _extract_json(content: str) -> dict[str, Any]:
    text = (content or "").strip()
    if not text:
        raise ValueError("empty model content")
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)

    try:
        parsed = json.loads(text)
    except ValueError:
        decoder = json.JSONDecoder()
        parsed = None
        for index, character in enumerate(text):
            if character != "{":
                continue
            try:
                candidate, _ = decoder.raw_decode(text[index:])
            except ValueError:
                continue
            if isinstance(candidate, dict):
                parsed = candidate
                break
        if parsed is None:
            raise
    if not isinstance(parsed, dict):
        raise ValueError("model content is not a JSON object")
    return parsed


def _schema_instruction(schema: dict[str, Any]) -> str:
    return (
        "你必须只输出一个 JSON 对象，不要输出 Markdown 代码块、解释或前后缀。"
        "JSON 必须符合以下 JSON Schema：\n" + json.dumps(schema, ensure_ascii=False)
    )


def _with_schema(messages: list[dict[str, str]], schema: dict[str, Any] | None) -> list[dict[str, str]]:
    if not schema:
        return messages
    instruction = _schema_instruction(schema)
    if messages and messages[0].get("role") == "system":
        return [
            {**messages[0], "content": f"{messages[0]['content']}\n\n{instruction}"},
            *messages[1:],
        ]
    return [{"role": "system", "content": instruction}, *messages]


class StructuredGenerator:
    def __init__(
        self,
        settings: SummarySettings,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.settings = settings
        self.transport = transport

    def capability(self) -> dict[str, Any]:
        return {
            "provider": "openai-compatible",
            "configured": self.settings.openai_configured,
            "modes": list(SUPPORTED_MODES),
            "default_mode": "prompt",
        }

    async def generate(self, payload: StructuredRequest) -> dict[str, Any]:
        if not self.settings.openai_configured:
            raise StructuredGenerationError(
                "structured_configuration_error",
                "真实模型配置不完整，未生成结构化结果",
                status_code=503,
            )
        if payload.mode not in SUPPORTED_MODES:
            raise StructuredGenerationError("structured_mode_invalid", "结构化输出模式无效", status_code=422)

        schema = payload.json_schema or None
        modes = self._modes_for(payload.mode, schema)
        last_status: int | None = None
        for mode in modes:
            try:
                data, actual_model = await self._call(payload, mode)
                return {
                    "ok": True,
                    "data": data,
                    "mode": mode,
                    "actual_model": actual_model,
                }
            except httpx.HTTPStatusError as error:
                last_status = error.response.status_code
                if error.response.status_code in (400, 404, 422) and mode != modes[-1]:
                    continue
                raise StructuredGenerationError(
                    "structured_generation_failed",
                    f"模型服务返回异常状态码 {error.response.status_code}",
                    status_code=502,
                ) from error
            except StructuredGenerationError as error:
                if error.code == "structured_invalid_json" and mode != modes[-1]:
                    continue
                raise
        raise StructuredGenerationError(
            "structured_generation_failed",
            f"模型服务无法完成结构化输出（最后状态码 {last_status}）",
            status_code=502,
        )

    @staticmethod
    def _modes_for(requested: str, schema: dict[str, Any] | None) -> list[str]:
        if requested != "auto":
            return [requested]
        if schema:
            return ["json_schema", "json_object", "prompt"]
        return ["json_object", "prompt"]

    async def _call(self, payload: StructuredRequest, mode: str) -> tuple[dict[str, Any], str | None]:
        messages = [message.model_dump() for message in payload.messages]
        if mode != "json_schema":
            messages = _with_schema(messages, payload.json_schema or None)

        selected_model = (payload.model or "").strip() or self.settings.model_for(payload.model_role == "quality")
        body: dict[str, Any] = {
            "model": selected_model,
            "messages": messages,
            "temperature": payload.temperature,
            "max_tokens": payload.max_tokens,
            **local_reasoning_options(self.settings.openai_base_url),
        }
        if mode == "json_schema":
            name = re.sub(r"[^A-Za-z0-9_-]+", "_", payload.task).strip("_")[:64] or "slp_structured_output"
            body["response_format"] = {
                "type": "json_schema",
                "json_schema": {
                    "name": name,
                    "schema": payload.json_schema,
                    "strict": False,
                },
            }
        elif mode == "json_object":
            body["response_format"] = {"type": "json_object"}

        try:
            async with httpx.AsyncClient(
                trust_env=False,
                timeout=httpx.Timeout(self.settings.timeout_s, connect=5.0),
                transport=self.transport,
            ) as client:
                response = await client.post(
                    f"{self.settings.openai_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.openai_api_key}"},
                    json=body,
                )
                response.raise_for_status()
                result = response.json()
            record_model_usage(
                task=payload.task or "structured",
                requested_model=selected_model,
                actual_model=result.get("model") if isinstance(result.get("model"), str) else selected_model,
                usage=result.get("usage"),
                profile_id=self.settings.profile_id,
                profile_name=self.settings.profile_name,
                profile_kind=self.settings.profile_kind,
                base_url=self.settings.openai_base_url,
            )
        except (httpx.ConnectError, httpx.TimeoutException) as error:
            raise StructuredGenerationError(
                "structured_model_unavailable",
                "模型服务不可达",
                status_code=503,
            ) from error
        except httpx.HTTPStatusError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            raise StructuredGenerationError(
                "structured_generation_failed",
                "模型服务请求或响应失败",
                status_code=502,
            ) from error

        try:
            content = result["choices"][0]["message"]["content"]
            if not isinstance(content, str):
                raise ValueError("invalid model content")
            data = _extract_json(content)
        except (KeyError, IndexError, TypeError, ValueError, json.JSONDecodeError) as error:
            raise StructuredGenerationError(
                "structured_invalid_json",
                "模型响应不是合法的 JSON 对象",
                status_code=502,
            ) from error
        actual_model = result.get("model") if isinstance(result.get("model"), str) else None
        return data, actual_model or selected_model
