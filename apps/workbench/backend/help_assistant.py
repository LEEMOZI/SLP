"""帮助页咨询：就 SLP 的使用提问，可选本地 / 云端模型作答。

与案内助手不同：这里不检索案件资料，只回答「怎么用 SLP」。
"""

from __future__ import annotations

import io
import shutil
import subprocess
from pathlib import Path
from typing import Any

import httpx

from apps.model_policy import local_endpoint

from .agent_settings import AgentSettingsRepository, skills_prompt
from .model_settings import ModelSettingsRepository
from .usage import append_usage_event

SYSTEM_PROMPT = """你是 SLP 的使用助手。只回答与 SLP 使用相关的问题，
包括模块用途、操作步骤、常见故障排查（服务不可用、解析失败、模型未配置、连接失败等）。

界面导航（SLP 桌面应用）：
1. 左侧一级栏：概览、案件、文件、助手、工具、联系人；底部固定「帮助」「设置」。
   概览页顶栏右侧有「＋ 新建案件」和通知铃铛。
2. 概览：最近案件、常用功能、统计与置顶案件。
3. 案件：二级栏默认「案件管理」，可按案件分类筛选；点击案件进入案件工作区。
4. 文件：材料与生成文件列表。
5. 助手：智能检索、法规检索、案例检索、文件起草、文件修改、材料分析（需先选中案件）、
   法律咨询、Agent 运行。
6. 工具：模型（本地/云端模型与 Agent 运行框架参数）、MCP、SKILL、模板库、知识库、
   期限中心、任务中心、审计日志。
7. 联系人：客户、法院、仲裁机构等分类。

常用操作：
- 合同审查：案件 → 助手 → 文件修改 → 上传或选择合同材料并创建审查 → 点击「用 Agent 审查」
  → 草稿生成后在页面或「Agent 运行」中确认或驳回。
- 法律文书起草：案件 → 助手 → 文件起草 → 新建文书 → 点击「用 Agent 起草」→ 确认或驳回草稿。
- 法规/类案检索：案件 → 助手 → 法规检索 / 案例检索。
- 修改模型或 Agent 参数：工具 → 模型。

约束：
1. 不确定就说明需要查看哪一处界面或 ~/.slp-workbench/logs/ 日志，不要编造不存在的按钮或功能。
2. 涉及具体案件的法律判断时，提醒用户以案件资料为准，本助手不提供法律意见。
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


def _extract_docx_text(content: bytes) -> str:
    try:
        import docx

        document = docx.Document(io.BytesIO(content))
        parts = [paragraph.text for paragraph in document.paragraphs]
        for table in document.tables:
            for row in table.rows:
                parts.append(" | ".join(cell.text for cell in row.cells))
        return "\n".join(parts)
    except Exception as error:  # noqa: BLE001
        raise HelpAssistantError(f"DOCX 读取失败：{error}", status_code=400) from error


def _extract_legacy_doc_text(filename: str, content: bytes) -> str:
    textutil = shutil.which("textutil")
    if not textutil and Path("/usr/bin/textutil").exists():
        textutil = "/usr/bin/textutil"
    if not textutil:
        raise HelpAssistantError(
            f"{filename}：当前系统无法解析旧版 .doc，请另存为 .docx 或 PDF 后重新上传",
            status_code=400,
        )
    try:
        result = subprocess.run(
            [textutil, "-convert", "txt", "-stdout", "-stdin"],
            input=content,
            capture_output=True,
            timeout=30,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        raise HelpAssistantError(f"DOC 读取失败：{error}", status_code=400) from error
    if result.returncode != 0:
        detail = result.stderr.decode("utf-8", errors="replace").strip() or "textutil 转换失败"
        raise HelpAssistantError(f"DOC 读取失败：{detail}", status_code=400)
    return result.stdout.decode("utf-8", errors="replace")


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
    elif suffix == ".docx" or (suffix == ".doc" and content.startswith(b"PK")):
        text = _extract_docx_text(content)
    elif suffix == ".doc":
        text = _extract_legacy_doc_text(filename, content)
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
        max_tokens: int | None = None,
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

        if not local_endpoint(base_url) and (mode == "local" or attachments or context or history or system_prompt):
            raise HelpAssistantError("带上下文或附件的对话仅允许 Studio 本机模型", status_code=403)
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

        token_limit = 800
        if max_tokens is not None:
            token_limit = max(256, min(int(max_tokens), 8192))

        try:
            async with httpx.AsyncClient(trust_env=False) as client:
                response = await client.post(
                    f"{base_url}/chat/completions",
                    headers=headers,
                    json={
                        "model": model_name,
                        "messages": messages,
                        "temperature": 0.2,
                        "max_tokens": token_limit,
                    },
                    timeout=httpx.Timeout(float(profile.get("timeout_s") or 60), connect=5.0),
                )
                response.raise_for_status()
                payload = response.json()
                append_usage_event(
                    task="help",
                    requested_model=model_name,
                    actual_model=payload.get("model") if isinstance(payload, dict) else model_name,
                    usage=payload.get("usage") if isinstance(payload, dict) else None,
                    profile_id=str(profile.get("id") or ""),
                    profile_name=str(profile.get("name") or ""),
                    profile_kind=str(profile.get("kind") or ("local" if mode == "local" else "cloud")),
                    base_url=base_url,
                )
        except httpx.HTTPError as error:
            raise HelpAssistantError(f"模型不可用：{error}", status_code=503) from error
        except ValueError as error:
            raise HelpAssistantError("模型返回内容无法解析", status_code=502) from error

        try:
            choice = payload["choices"][0]
            answer = choice["message"]["content"]
        except (KeyError, IndexError, TypeError) as error:
            raise HelpAssistantError("模型返回结构异常", status_code=502) from error

        text_answer = str(answer or "").strip()
        if not text_answer:
            finish_reason = str(choice.get("finish_reason") or "")
            raise HelpAssistantError(
                "模型未返回内容：可能模型仍在加载、输出被截断或当前模型不支持该任务"
                + (f"（finish_reason={finish_reason}）" if finish_reason else ""),
                status_code=502,
            )

        return {
            "answer": text_answer,
            "mode": MODULE_HINTS.get(mode, mode),
            "model": model_name,
        }
