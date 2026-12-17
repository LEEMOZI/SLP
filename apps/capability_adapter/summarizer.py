import json
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel, Field, field_validator

from .agents import skills_prompt
from .usage_log import record_model_usage

SUMMARY_PROVIDERS = ("builtin-extractive", "openai-compatible")

_LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


def local_reasoning_options(base_url: str) -> dict[str, Any]:
    """本地推理模型可能把 max_tokens 全部耗在思考上导致正文为空/被截断。

    对回环地址默认关闭思考；需要推理时用 SLP_LLM_REASONING_EFFORT（如 low/medium）覆盖。
    云端服务不传该参数，避免严格校验的 OpenAI 兼容接口报错。
    """
    override = os.getenv("SLP_LLM_REASONING_EFFORT", "").strip()
    if override:
        return {"reasoning_effort": override}
    host = (urlparse(base_url).hostname or "").lower()
    if host in _LOOPBACK_HOSTS:
        return {"reasoning_effort": "none"}
    return {}


class SummarySourceInput(BaseModel):
    handle: str = Field(pattern=r"^S[1-9][0-9]*$")
    title: str = Field(default="", max_length=500)
    text: str = Field(min_length=1, max_length=100000)
    locator: dict[str, Any] = Field(default_factory=dict)

    @field_validator("text")
    @classmethod
    def non_blank_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("来源文本不能为空")
        return value


class SummaryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    sources: list[SummarySourceInput] = Field(min_length=1, max_length=100)
    provider: Literal["builtin-extractive", "openai-compatible"] = "builtin-extractive"

    @field_validator("question")
    @classmethod
    def non_blank_question(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("研究问题不能为空")
        return value.strip()


class SummaryGenerationError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


# LM Studio 代理默认值（Mac Studio 本地部署）
_DEFAULT_BASE_URL = "http://127.0.0.1:1235/v1"
_DEFAULT_MODEL = "qwen4-35b-a3b"
_DEFAULT_QUALITY_MODEL = "qwen/qwen3.8-27b"
_DEFAULT_API_KEY = "lm-studio"


def _load_shared_config() -> dict:
    """读取工作台设置页写入的共享配置；按 mode 取 local / cloud 档案。"""
    raw_path = os.getenv("SLP_MODEL_CONFIG_FILE", "").strip()
    path = Path(raw_path) if raw_path else Path.home() / ".slp-workbench" / "model_config.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    if not isinstance(data, dict):
        raise ValueError("Invalid shared model configuration")
    # 新结构：{mode, local, cloud}
    if "local" in data or "cloud" in data:
        mode = data.get("mode", "local")
        if mode not in ("local", "cloud"):
            raise ValueError("Invalid model mode")
        profile = data.get(mode)
        if not isinstance(profile, dict) or not profile.get("base_url"):
            raise ValueError("Missing active model profile")
        return profile
    # 旧结构：扁平档案
    return data


@dataclass(frozen=True)
class SummarySettings:
    provider: str = "openai-compatible"
    openai_base_url: str = _DEFAULT_BASE_URL
    openai_model: str = _DEFAULT_MODEL
    openai_api_key: str = _DEFAULT_API_KEY
    quality_model: str = _DEFAULT_QUALITY_MODEL
    timeout_s: float = 180.0
    fallback_to_extractive: bool = True
    profile_id: str = ""
    profile_name: str = ""
    profile_kind: str = ""

    @classmethod
    def from_env(cls) -> "SummarySettings":
        # 优先级：内置默认 < 界面保存的共享配置 < 环境变量（便于 CI/临时覆盖）
        shared = _load_shared_config()
        base_url = shared.get("base_url") or _DEFAULT_BASE_URL
        model = shared.get("model") or _DEFAULT_MODEL
        quality = shared.get("quality_model") or _DEFAULT_QUALITY_MODEL
        api_key = shared.get("api_key") or _DEFAULT_API_KEY
        shared_timeout = shared.get("timeout_s")

        default_timeout = str(shared_timeout) if shared_timeout else "180"
        try:
            timeout = float(os.getenv("SLP_SUMMARY_OPENAI_TIMEOUT_S", default_timeout))
        except ValueError:
            timeout = 180.0
        override = os.getenv("SLP_SUMMARY_OPENAI_BASE_URL", "").strip()
        if shared and override and override.rstrip("/") != base_url.rstrip("/"):
            raise ValueError("Model endpoint conflicts with active profile")
        fallback = os.getenv("SLP_SUMMARY_FALLBACK_TO_EXTRACTIVE", "true").strip().lower()
        return cls(
            provider=os.getenv("SLP_SUMMARY_PROVIDER", "openai-compatible").strip(),
            openai_base_url=os.getenv("SLP_SUMMARY_OPENAI_BASE_URL", base_url).strip(),
            openai_model=os.getenv("SLP_SUMMARY_OPENAI_MODEL", model).strip(),
            openai_api_key=os.getenv("SLP_SUMMARY_OPENAI_API_KEY", api_key).strip(),
            quality_model=os.getenv("SLP_SUMMARY_OPENAI_QUALITY_MODEL", quality).strip(),
            timeout_s=timeout if timeout > 0 else 180.0,
            fallback_to_extractive=fallback not in ("false", "0", "no"),
            profile_id=str(shared.get("id") or ""),
            profile_name=str(shared.get("name") or ""),
            profile_kind=str(shared.get("kind") or ""),
        )

    @property
    def openai_configured(self) -> bool:
        return bool(self.openai_base_url and self.openai_model and self.openai_api_key)

    def model_for(self, quality: bool = False) -> str:
        """根据 quality 标志选择模型。"""
        if quality and self.quality_model:
            return self.quality_model
        return self.openai_model


class SummaryGenerator:
    def __init__(
        self,
        settings: SummarySettings,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if settings.provider not in SUMMARY_PROVIDERS:
            raise ValueError("SLP_SUMMARY_PROVIDER 配置无效")
        self.settings = settings
        self.transport = transport

    def capability(self) -> dict[str, Any]:
        return {
            "default_provider": self.settings.provider,
            "providers": [
                {"id": "builtin-extractive", "status": "available"},
                {
                    "id": "openai-compatible",
                    "status": "available" if self.settings.openai_configured else "unavailable",
                },
            ],
        }

    async def generate(self, payload: SummaryRequest) -> dict[str, Any]:
        if payload.provider != self.settings.provider:
            raise SummaryGenerationError(
                "summary_provider_mismatch",
                "请求生成器与服务配置不一致",
                status_code=503,
            )
        if payload.provider == "builtin-extractive":
            return self._extractive(payload)
        return await self._openai_compatible(payload)

    @staticmethod
    def _extractive(payload: SummaryRequest) -> dict[str, Any]:
        sections = [
            "规则摘录草稿（未使用模型，不构成法律结论）",
            f"研究问题：{payload.question}",
        ]
        used_handles = []
        for index, source in enumerate(payload.sources, start=1):
            text = source.text.strip()
            sentences = re.split(r"(?<=[。！？!?])", text)
            excerpt = "".join(sentences[:2]).strip()
            if len(excerpt) > 420:
                excerpt = excerpt[:420]
            title = source.title.strip() or f"来源 {source.handle}"
            sections.append(f"### {index}. {title}\n{excerpt} [[{source.handle}]]")
            used_handles.append(source.handle)
        return {
            "body": "\n\n".join(sections),
            "used_handles": used_handles,
            "provider": "builtin-extractive",
            "requested_provider": "builtin-extractive",
            "degraded": False,
            "actual_model": None,
            "warnings": ["本稿仅摘录真实来源，未进行模型归纳或外部事实补充"],
        }

    async def _openai_compatible(self, payload: SummaryRequest) -> dict[str, Any]:
        if not self.settings.openai_configured:
            raise SummaryGenerationError(
                "summary_configuration_error",
                "真实模型配置不完整，未生成摘要",
                status_code=503,
            )
        source_description = [
            {
                "handle": source.handle,
                "title": source.title,
                "text": source.text,
                "locator": source.locator,
            }
            for source in payload.sources
        ]
        messages = [
            {
                "role": "system",
                "content": (
                    "你是法律研究摘要助手。只能依据用户提供的来源，不得补充外部事实。"
                    "所有事实性归纳必须使用来源句柄，格式为 [[S1]]。"
                    "仅返回 JSON 对象：body（摘要正文）、used_handles（实际引用句柄数组）、"
                    "warnings（限制或警告字符串数组）。" + skills_prompt()
                ),
            },
            {
                "role": "user",
                "content": json.dumps(
                    {"question": payload.question, "sources": source_description},
                    ensure_ascii=False,
                ),
            },
        ]
        try:
            async with httpx.AsyncClient(
                trust_env=False,
                timeout=httpx.Timeout(self.settings.timeout_s, connect=5.0),
                transport=self.transport,
            ) as client:
                response = await client.post(
                    f"{self.settings.openai_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.openai_api_key}"},
                    json={
                        "model": self.settings.openai_model,
                        "messages": messages,
                        "temperature": 0.1,
                        **local_reasoning_options(self.settings.openai_base_url),
                    },
                )
                response.raise_for_status()
                result = response.json()
            record_model_usage(
                task="summary",
                requested_model=self.settings.openai_model,
                actual_model=result.get("model") if isinstance(result.get("model"), str) else None,
                usage=result.get("usage"),
                profile_id=self.settings.profile_id,
                profile_name=self.settings.profile_name,
                profile_kind=self.settings.profile_kind,
                base_url=self.settings.openai_base_url,
            )
            content = result["choices"][0]["message"]["content"]
            if not isinstance(content, str):
                raise ValueError("invalid model content")
            stripped = content.strip()
            if stripped.startswith("```"):
                stripped = re.sub(r"^```(?:json)?\s*|\s*```$", "", stripped)
            generated = json.loads(stripped)
            body = generated["body"]
            used_handles = generated["used_handles"]
            warnings = generated.get("warnings") or []
            if not isinstance(body, str) or not body.strip():
                raise ValueError("empty model body")
            if not isinstance(used_handles, list) or not all(isinstance(handle, str) for handle in used_handles):
                raise ValueError("invalid model handles")
            if not isinstance(warnings, list) or not all(isinstance(warning, str) for warning in warnings):
                raise ValueError("invalid model warnings")
            allowed = {source.handle for source in payload.sources}
            cited = set(re.findall(r"\[\[([^\[\]\s]{1,32})\]\]", body))
            if not cited <= allowed or not set(used_handles) <= allowed:
                raise ValueError("unknown model citation")
            actual_model = result.get("model") or self.settings.openai_model
            return {
                "body": body,
                "used_handles": used_handles,
                "provider": "openai-compatible",
                "requested_provider": "openai-compatible",
                "degraded": False,
                "actual_model": actual_model,
                "warnings": warnings,
            }
        except SummaryGenerationError:
            raise
        except (httpx.ConnectError, httpx.TimeoutException) as error:
            # 连接级故障：模型服务不可达
            if self.settings.fallback_to_extractive:
                result = self._extractive(payload)
                result["requested_provider"] = "openai-compatible"
                result["degraded"] = True
                result["warnings"].append(f"模型服务不可达（{type(error).__name__}），已降级为规则摘录")
                return result
            raise SummaryGenerationError(
                "summary_model_unavailable",
                "模型服务不可达，且未启用降级",
                status_code=503,
            ) from error
        except httpx.HTTPStatusError as error:
            if error.response.status_code >= 500 and self.settings.fallback_to_extractive:
                result = self._extractive(payload)
                result["requested_provider"] = "openai-compatible"
                result["degraded"] = True
                result["warnings"].append(f"模型服务返回 {error.response.status_code}，已降级为规则摘录")
                return result
            raise SummaryGenerationError(
                "summary_generation_failed",
                f"模型服务返回异常状态码 {error.response.status_code}",
                status_code=502,
            ) from error
        except (
            httpx.HTTPError,
            KeyError,
            IndexError,
            TypeError,
            ValueError,
            json.JSONDecodeError,
        ) as error:
            # 校验级故障：响应格式错误、引用越界等，不降级
            raise SummaryGenerationError(
                "summary_generation_failed",
                "模型响应校验失败，未降级为规则摘要",
            ) from error
