"""案内助手：基于给定来源作答，强制引用。

约束：
- 只使用传入的 sources，不自行检索、不编造
- 输出必须是 JSON：{"answer": "...", "citations": ["S1", ...]}
- citations 只保留确实存在于 sources 的编号
"""

from __future__ import annotations

import json
import re
from typing import Any

import httpx
from pydantic import BaseModel, Field

from .agents import skills_prompt
from .summarizer import SummarySettings
from .usage_log import record_model_usage

MAX_SOURCE_CHARS = 1500
MAX_SOURCES = 12


class AssistantError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class AssistantSource(BaseModel):
    source_id: str = Field(min_length=1, max_length=128)
    title: str = ""
    text: str = ""
    locator: dict[str, Any] = Field(default_factory=dict)
    source_label: str = ""


class AssistantRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    sources: list[AssistantSource] = Field(default_factory=list)
    quality: bool = False


SYSTEM_PROMPT = (
    "你是一名中国执业律师助理。只能依据用户提供的【来源】回答，"
    "不得引入来源之外的事实或法条。"
    "若来源不足以回答，必须直接说明「现有来源不足以回答」，不要推测。"
    "输出必须是 JSON，格式为 "
    '{"answer": "回答正文", "citations": ["S1", "S2"]}。'
    "citations 只能使用来源中出现的编号；回答中的每个结论都要能对应到某个编号。"
)


def _extract_json(text: str) -> dict[str, Any] | None:
    """模型可能包裹代码块或前置说明，取第一个 JSON 对象。"""
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.S)
    candidate = fenced.group(1) if fenced else None
    if candidate is None:
        start = text.find("{")
        end = text.rfind("}")
        if start == -1 or end <= start:
            return None
        candidate = text[start : end + 1]
    try:
        parsed = json.loads(candidate)
    except ValueError:
        return None
    return parsed if isinstance(parsed, dict) else None


def build_prompt(payload: AssistantRequest) -> str:
    lines: list[str] = ["【来源】"]
    for index, source in enumerate(payload.sources[:MAX_SOURCES], start=1):
        label = source.source_label or source.title or "未命名来源"
        body = (source.text or "").strip()[:MAX_SOURCE_CHARS]
        lines.append(f"S{index}｜{label}｜{body}")
    lines.append("")
    lines.append(f"【问题】{payload.question}")
    lines.append("")
    lines.append("请按指定 JSON 格式作答。")
    return "\n".join(lines)


class AssistantGenerator:
    def __init__(
        self,
        settings: SummarySettings,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.settings = settings
        self.transport = transport

    async def _call_llm(self, prompt: str, *, quality: bool) -> str:
        if not self.settings.openai_configured:
            raise AssistantError("not_configured", "助手模型未配置", status_code=503)
        try:
            async with httpx.AsyncClient(trust_env=False, transport=self.transport) as client:
                response = await client.post(
                    f"{self.settings.openai_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.openai_api_key}"},
                    json={
                        "model": self.settings.model_for(quality),
                        "messages": [
                            {"role": "system", "content": SYSTEM_PROMPT + skills_prompt()},
                            {"role": "user", "content": prompt},
                        ],
                        "temperature": 0.1,
                        "max_tokens": 1600,
                    },
                    timeout=httpx.Timeout(self.settings.timeout_s, connect=5.0),
                )
                response.raise_for_status()
                data = response.json()
                record_model_usage(
                    task="assistant",
                    requested_model=self.settings.model_for(quality),
                    actual_model=data.get("model") if isinstance(data.get("model"), str) else None,
                    usage=data.get("usage"),
                    profile_id=self.settings.profile_id,
                    profile_name=self.settings.profile_name,
                    profile_kind=self.settings.profile_kind,
                    base_url=self.settings.openai_base_url,
                )
        except httpx.HTTPError as error:
            raise AssistantError("model_unavailable", "助手模型暂不可用", status_code=503) from error
        except ValueError as error:
            raise AssistantError("invalid_response", "助手模型返回内容无法解析", status_code=502) from error

        try:
            return data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as error:
            raise AssistantError("invalid_response", "助手模型返回结构异常", status_code=502) from error

    async def generate(self, payload: AssistantRequest) -> dict[str, Any]:
        if not payload.sources:
            return {
                "answer": "",
                "citations": [],
                "source_count": 0,
                "warning": "本案暂无可引用的来源，助手不会在没有依据时作答。",
            }

        content = await self._call_llm(build_prompt(payload), quality=payload.quality)
        parsed = _extract_json(content or "")
        if parsed is None:
            raise AssistantError("invalid_response", "助手未返回可解析的结构化结果", status_code=502)

        answer = str(parsed.get("answer") or "").strip()
        raw_citations = parsed.get("citations") or []
        if not isinstance(raw_citations, list):
            raw_citations = []

        # 把 S1/S2 映射回 source_id，并剔除不存在的编号
        allowed: dict[str, str] = {
            f"S{index}": source.source_id for index, source in enumerate(payload.sources[:MAX_SOURCES], start=1)
        }
        citations: list[str] = []
        for token in raw_citations:
            key = str(token).strip().upper()
            source_id = allowed.get(key)
            if source_id and source_id not in citations:
                citations.append(source_id)

        warning = ""
        if not answer:
            warning = "助手未给出有效回答。"
        elif not citations:
            warning = "本次回答未提供可核验的引用，请谨慎采用。"

        return {
            "answer": answer,
            "citations": citations,
            "source_count": min(len(payload.sources), MAX_SOURCES),
            "warning": warning,
        }
