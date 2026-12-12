"""帮助页咨询：就 SLP 的使用提问，可选本地 / 云端模型作答。

与案内助手不同：这里不检索案件资料，只回答「怎么用 SLP」。
"""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any

import httpx

from .agent_settings import AgentSettingsRepository, skills_prompt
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


def extract_attachment_text(filename: str, content: bytes) -> str:
    """从上传文件提取可读文本；不支持的类型只保留文件名说明。"""
    suffix = Path(filename).suffix.lower()
    text = ""
    if suffix in {".txt", ".md", ".markdown", ".csv", ".json", ".log", ".xml", ".html", ".htm"}:
        text = content.decode("utf-8", errors="replace")
    elif suffix == ".pdf":
        try:
            import pypdfium2 as pdfium

            document = pdfium.PdfDocument(content)
            text = "\n".join((document[index].get_textpage().get_text_range() or "") for index in range(len(document)))
        except Exception as error:  # noqa: BLE001 - 第三方解析异常统一转为可读错误
            raise HelpAssistantError(f"PDF 读取失败：{error}", status_code=400) from error
    elif suffix == ".docx":
        try:
            import docx

            document = docx.Document(io.BytesIO(content))
            parts = [paragraph.text for paragraph in document.paragraphs]
            for table in document.tables:
                for row in table.rows:
                    parts.append(" | ".join(cell.text for cell in row.cells))
            text = "\n".join(parts)
        except Exception as error:  # noqa: BLE001
            raise HelpAssistantError(f"DOCX 读取失败：{error}", status_code=400) from error
    else:
        return f"（{filename}：该格式暂不支持文本提取，仅记录文件名）"

    text = text.strip()
    if not text:
        return f"（{filename}：未提取到可读文本）"
    return text[:12_000]


class HelpAssistant:
    def __init__(self, db_path: Path) -> None:
        self.settings = ModelSettingsRepository(db_path)
        self.agents = AgentSettingsRepository(db_path)

    def _profile(self, mode: str) -> dict[str, Any]:
        state = self.settings.load()
        key = "local" if mode == "local" else "cloud"
        return state[key]

    async def ask(
        self,
        question: str,
        mode: str = "local",
        model: str | None = None,
        history: list[dict[str, Any]] | None = None,
        attachments: list[dict[str, Any]] | None = None,
        system_prompt: str | None = None,
        context: str | None = None,
    ) -> dict[str, Any]:
        if mode not in ("local", "remote"):
            raise HelpAssistantError("mode 只能是 local 或 remote", status_code=422)
        text = (question or "").strip()
        if not text:
            raise HelpAssistantError("问题不能为空", status_code=422)

        profile = self._profile(mode)
        base_url = str(profile.get("base_url") or "").rstrip("/")
        model_name = str(model or profile.get("model") or "").strip()
        api_key = str(profile.get("api_key") or "")
        if not base_url or not model_name:
            raise HelpAssistantError("模型未配置：请到管理 → 模型配置填写", status_code=503)

        base_prompt = (system_prompt or SYSTEM_PROMPT).strip()
        if context:
            base_prompt = f"{base_prompt}\n\n任务上下文：\n{context.strip()[:6000]}"
        messages: list[dict[str, str]] = [
            {
                "role": "system",
                "content": base_prompt + skills_prompt(self.agents.enabled_skills()),
            }
        ]
        history_items = history if isinstance(history, list) else []
        for item in history_items[-12:]:
            if not isinstance(item, dict):
                continue
            role = item.get("role")
            content = item.get("content")
            if role in ("user", "assistant") and isinstance(content, str) and content.strip():
                messages.append({"role": role, "content": content.strip()[:4000]})

        blocks = []
        attachment_items = attachments if isinstance(attachments, list) else []
        for item in attachment_items[:5]:
            if not isinstance(item, dict):
                continue
            name = str(item.get("name") or "附件")
            body = str(item.get("text") or "").strip()
            if body:
                blocks.append(f"【附件：{name}】\n{body[:12_000]}")
        user_text = text
        if blocks:
            user_text = f"{text}\n\n附件内容如下：\n\n" + "\n\n".join(blocks)
        messages.append({"role": "user", "content": user_text})

        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{base_url}/chat/completions",
                    headers=headers,
                    json={
                        "model": model_name,
                        "messages": messages,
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
            "model": model_name,
        }
