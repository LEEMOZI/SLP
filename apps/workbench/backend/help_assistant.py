"""帮助页咨询：就 SLP 的使用提问，可选本地 / 云端模型作答。

与案内助手不同：这里不检索案件资料，只回答「怎么用 SLP」。
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import httpx

from .model_settings import ModelSettingsRepository

SYSTEM_PROMPT = """你是 SLP 法律工作台的使用助手。只回答与 SLP 使用相关的问题，
包括模块用途、操作步骤、常见故障排查（服务不可用、解析失败、模型未配置、连接白屏等）。

约束：
1. 不确定就说明需要查看哪一处界面或日志，不要编造不存在的按钮或功能。
2. 涉及法律实体问题时，提醒用户以具体案件资料为准，本助手不提供法律意见。
3. 回答用简体中文，步骤化、简短，避免长篇大论。"""

MODULE_HINTS = {
    "local": "本地模型",
    "remote": "云端模型",
}


class HelpAssistantError(Exception):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class HelpAssistant:
    def __init__(self, db_path: Path) -> None:
        self.settings = ModelSettingsRepository(db_path)

    def _profile(self, mode: str) -> dict[str, Any]:
        state = self.settings.load()
        key = "local" if mode == "local" else "cloud"
        return state[key]

    async def ask(self, question: str, mode: str = "local") -> dict[str, Any]:
        if mode not in ("local", "remote"):
            raise HelpAssistantError("mode 只能是 local 或 remote", status_code=422)
        text = (question or "").strip()
        if not text:
            raise HelpAssistantError("问题不能为空", status_code=422)

        profile = self._profile(mode)
        base_url = str(profile.get("base_url") or "").rstrip("/")
        model = str(profile.get("model") or "")
        api_key = str(profile.get("api_key") or "")
        if not base_url or not model:
            raise HelpAssistantError("模型未配置：请到设置 → 模型配置填写", status_code=503)

        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{base_url}/chat/completions",
                    headers=headers,
                    json={
                        "model": model,
                        "messages": [
                            {"role": "system", "content": SYSTEM_PROMPT},
                            {"role": "user", "content": text},
                        ],
                        "temperature": 0.2,
                        "max_tokens": 800,
                    },
                    timeout=httpx.Timeout(float(profile.get("timeout_s") or 60), connect=5.0),
                )
                response.raise_for_status()
                payload = response.json()
        except httpx.HTTPError as error:
            raise HelpAssistantError(f"模型不可用：{error}", status_code=503) from error
        except ValueError as error:
            raise HelpAssistantError("模型返回内容无法解析", status_code=502) from error

        try:
            answer = payload["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as error:
            raise HelpAssistantError("模型返回结构异常", status_code=502) from error

        return {
            "answer": str(answer or "").strip(),
            "mode": MODULE_HINTS.get(mode, mode),
            "model": model,
        }
