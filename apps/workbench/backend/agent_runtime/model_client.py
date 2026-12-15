"""SLP 模型路由客户端：所有 Agent 模型调用统一经过 capability adapter。

工作台不持有模型 API Key，也不直接连接 LM Studio；
adapter 负责传输模式、模型选择与 JSON 提取，工作台负责 Pydantic 校验与修复重试。
"""

from __future__ import annotations

import json
from typing import Any

from pydantic import BaseModel, ValidationError

from .errors import AgentConfigurationError, AgentStructuredOutputError
from .settings import get_agent_runtime_settings

_VALID_MODES = {"auto", "json_schema", "json_object", "prompt"}


def _format_validation_error(error: ValidationError) -> str:
    messages = []
    for item in error.errors()[:10]:
        location = ".".join(str(part) for part in item.get("loc", ())) or "(root)"
        messages.append(f"{location}: {item.get('msg', 'invalid')}")
    return "；".join(messages)


class AgentModelClient:
    def __init__(
        self,
        gateway: Any,
        *,
        mode: str | None = None,
        max_repair_attempts: int | None = None,
        max_tokens: int = 8000,
    ) -> None:
        self.gateway = gateway
        self.mode_override = mode
        if mode is not None and mode not in _VALID_MODES:
            raise AgentConfigurationError("SLP_AGENT_STRUCTURED_MODE 配置无效")
        self.repair_override = None if max_repair_attempts is None else max(0, min(max_repair_attempts, 2))
        self.max_tokens = max_tokens

    async def generate(
        self,
        *,
        task: str,
        schema: type[BaseModel],
        messages: list[dict[str, str]],
        model_role: str = "default",
        max_tokens: int | None = None,
        temperature: float = 0.1,
        model: str | None = None,
    ) -> tuple[BaseModel, dict[str, Any]]:
        """调用模型并返回通过 schema 校验的对象；失败时最多做有限次修复重试。"""
        if not messages:
            raise AgentConfigurationError("Agent 模型调用缺少消息")
        conversation = [dict(message) for message in messages]
        schema_json = schema.model_json_schema()
        settings = get_agent_runtime_settings()
        mode = self.mode_override or settings.structured_mode
        repair_attempts = settings.schema_repair_attempts if self.repair_override is None else self.repair_override

        for attempt in range(repair_attempts + 1):
            response = await self.gateway.generate_structured(
                {
                    "task": task,
                    "messages": conversation,
                    "json_schema": schema_json,
                    "mode": mode,
                    "model_role": model_role,
                    "model": model,
                    "max_tokens": max_tokens or self.max_tokens,
                    "temperature": temperature,
                }
            )
            data = response.get("data") if isinstance(response, dict) else None
            try:
                parsed = schema.model_validate(data)
                return parsed, response
            except ValidationError as error:
                if attempt >= repair_attempts:
                    raise AgentStructuredOutputError(
                        f"模型输出未通过 {schema.__name__} 校验：{_format_validation_error(error)}"
                    ) from error
                conversation = [
                    *conversation,
                    {
                        "role": "assistant",
                        "content": json.dumps(data, ensure_ascii=False) if isinstance(data, dict) else "{}",
                    },
                    {
                        "role": "user",
                        "content": (
                            "上一次输出未通过 SLP 数据契约校验。请只修正下列问题，"
                            "重新返回一个完整 JSON 对象，不要解释："
                            f"{_format_validation_error(error)}"
                        ),
                    },
                ]
        raise AgentStructuredOutputError(f"模型输出未通过 {schema.__name__} 校验")
