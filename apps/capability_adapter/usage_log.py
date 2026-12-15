"""模型调用用量记录：追加写入共享 JSONL，供工作台用量页面统计。"""

from __future__ import annotations

import json
import os
from datetime import datetime, UTC
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

_PROVIDER_HOSTS = (
    ("api.openai.com", "OpenAI"),
    ("api.deepseek.com", "DeepSeek"),
    ("dashscope.aliyuncs.com", "通义千问"),
    ("api.moonshot.cn", "Kimi"),
    ("open.bigmodel.cn", "智谱 GLM"),
    ("api.anthropic.com", "Anthropic"),
    ("generativelanguage.googleapis.com", "Google Gemini"),
)


def usage_log_path() -> Path:
    override = os.getenv("SLP_USAGE_LOG_FILE", "").strip()
    if override:
        return Path(override).expanduser()
    data_dir = os.getenv("SLP_WORKBENCH_DATA_DIR", "").strip() or str(Path.home() / ".slp-workbench" / "dev")
    return Path(data_dir).expanduser() / "model_usage.jsonl"


def _int(value: Any) -> int:
    try:
        return max(0, int(value or 0))
    except (TypeError, ValueError):
        return 0


def provider_label(profile_name: str, base_url: str, profile_kind: str) -> str:
    name = (profile_name or "").strip()
    if name:
        return name
    host = (urlparse(base_url or "").hostname or "").lower()
    for domain, label in _PROVIDER_HOSTS:
        if host == domain or host.endswith(f".{domain}"):
            return label
    if host in {"127.0.0.1", "localhost", "::1"} or profile_kind == "local":
        return "本地模型"
    return host or ("云端模型" if profile_kind == "cloud" else "模型服务")


def record_model_usage(
    *,
    task: str,
    requested_model: str,
    usage: Any,
    profile_id: str = "",
    profile_name: str = "",
    profile_kind: str = "",
    base_url: str = "",
    actual_model: str | None = None,
) -> None:
    if not isinstance(usage, dict):
        return
    prompt_tokens = _int(usage.get("prompt_tokens", usage.get("input_tokens")))
    completion_tokens = _int(usage.get("completion_tokens", usage.get("output_tokens")))
    total_tokens = _int(usage.get("total_tokens")) or prompt_tokens + completion_tokens
    if total_tokens <= 0:
        return
    cached_tokens = 0
    for key in ("prompt_tokens_details", "input_tokens_details"):
        details = usage.get(key)
        if isinstance(details, dict):
            cached_tokens = _int(details.get("cached_tokens"))
            if cached_tokens:
                break
    event = {
        "timestamp": datetime.now(UTC).isoformat(),
        "task": task or "model",
        "profile_id": profile_id or "",
        "provider": provider_label(profile_name, base_url, profile_kind),
        "profile_kind": profile_kind
        or ("local" if provider_label(profile_name, base_url, profile_kind) == "本地模型" else "cloud"),
        "model": (actual_model or requested_model or "未知模型").strip(),
        "requested_model": (requested_model or "").strip(),
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens": total_tokens,
        "cached_tokens": cached_tokens,
    }
    try:
        path = usage_log_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(event, ensure_ascii=False) + "\n")
    except OSError:
        # 用量统计写入失败不影响模型调用主流程
        pass
