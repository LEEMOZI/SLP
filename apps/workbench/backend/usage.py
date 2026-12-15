"""模型调用用量统计：读取共享 JSONL 日志并聚合汇总。"""

from __future__ import annotations

import json
import os
from collections import defaultdict
from datetime import date, datetime, timedelta, UTC
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

RANGE_CHOICES = ("7d", "30d", "90d", "all")
_TASK_LABELS = {
    "summary": "研究摘要",
    "review": "合同审查",
    "litigation": "文书起草",
    "assistant": "案内助手",
    "help": "帮助咨询",
    "structured": "Agent 结构化",
}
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


def _provider_label(profile_name: str, base_url: str, profile_kind: str) -> str:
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


def append_usage_event(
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
    provider = _provider_label(profile_name, base_url, profile_kind)
    event = {
        "timestamp": datetime.now(UTC).isoformat(),
        "task": task or "model",
        "profile_id": profile_id or "",
        "provider": provider,
        "profile_kind": profile_kind or ("local" if provider == "本地模型" else "cloud"),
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
        pass


def _event_time(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone()


def load_usage_events(path: Path | None = None) -> list[dict[str, Any]]:
    target = path or usage_log_path()
    if not target.exists():
        return []
    events: list[dict[str, Any]] = []
    try:
        for line in target.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                payload = json.loads(line)
            except ValueError:
                continue
            if not isinstance(payload, dict):
                continue
            if _event_time(payload.get("timestamp")) is None:
                continue
            payload["prompt_tokens"] = _int(payload.get("prompt_tokens"))
            payload["completion_tokens"] = _int(payload.get("completion_tokens"))
            payload["total_tokens"] = _int(payload.get("total_tokens")) or (
                payload["prompt_tokens"] + payload["completion_tokens"]
            )
            payload["cached_tokens"] = _int(payload.get("cached_tokens"))
            events.append(payload)
    except OSError:
        return []
    return events


def _task_label(task: str) -> str:
    if task.startswith("workspace_agent"):
        return "Agent 任务"
    return _TASK_LABELS.get(task, task or "其他")


def summarize_usage(events: list[dict[str, Any]], range_key: str = "30d") -> dict[str, Any]:
    range_key = range_key if range_key in RANGE_CHOICES else "30d"
    today = date.today()
    day_windows = {"7d": 7, "30d": 30, "90d": 90}
    parsed: list[tuple[datetime, date, dict[str, Any]]] = []
    for event in events:
        stamp = _event_time(event.get("timestamp"))
        if stamp is None:
            continue
        parsed.append((stamp, stamp.date(), event))

    if range_key in day_windows:
        days = day_windows[range_key]
        start_day = today - timedelta(days=days - 1)
        scoped = [item for item in parsed if item[1] >= start_day]
    else:
        start_day = min((item[1] for item in parsed), default=today)
        if (today - start_day).days > 365:
            start_day = today - timedelta(days=365)
        scoped = parsed

    prompt_total = sum(item[2]["prompt_tokens"] for item in scoped)
    completion_total = sum(item[2]["completion_tokens"] for item in scoped)
    cached_total = sum(item[2]["cached_tokens"] for item in scoped)
    total_tokens = sum(item[2]["total_tokens"] for item in scoped)
    requests = len(scoped)
    active_days = len({item[1] for item in scoped})
    distinct_models = {str(item[2].get("model") or "未知模型") for item in scoped}

    daily_map: dict[str, dict[str, int]] = defaultdict(
        lambda: {"requests": 0, "prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}
    )
    for _, day, event in scoped:
        bucket = daily_map[day.isoformat()]
        bucket["requests"] += 1
        bucket["prompt_tokens"] += event["prompt_tokens"]
        bucket["completion_tokens"] += event["completion_tokens"]
        bucket["total_tokens"] += event["total_tokens"]

    daily: list[dict[str, Any]] = []
    if scoped or range_key != "all":
        start = min(start_day, today)
        chart_start = max(start, today - timedelta(days=365))
        cursor = chart_start
        while cursor <= today:
            key = cursor.isoformat()
            bucket = daily_map.get(
                key,
                {"requests": 0, "prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
            )
            daily.append({"date": key, **bucket})
            cursor += timedelta(days=1)

    models_map: dict[tuple[str, str], dict[str, Any]] = {}
    for _, _, event in scoped:
        model = str(event.get("model") or "未知模型")
        provider = str(event.get("provider") or "未知来源")
        key = (model, provider)
        row = models_map.get(key)
        if row is None:
            row = {
                "model": model,
                "provider": provider,
                "profile_kind": str(event.get("profile_kind") or "local"),
                "requests": 0,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
                "last_used": str(event.get("timestamp") or ""),
            }
            models_map[key] = row
        row["requests"] += 1
        row["prompt_tokens"] += event["prompt_tokens"]
        row["completion_tokens"] += event["completion_tokens"]
        row["total_tokens"] += event["total_tokens"]
        if str(event.get("timestamp") or "") > row["last_used"]:
            row["last_used"] = str(event.get("timestamp") or "")
    models = sorted(models_map.values(), key=lambda item: item["total_tokens"], reverse=True)

    providers_map: dict[str, dict[str, Any]] = {}
    for _, _, event in scoped:
        provider = str(event.get("provider") or "未知来源")
        row = providers_map.setdefault(
            provider,
            {"provider": provider, "requests": 0, "total_tokens": 0, "models": set()},
        )
        row["requests"] += 1
        row["total_tokens"] += event["total_tokens"]
        row["models"].add(str(event.get("model") or "未知模型"))
    providers = [
        {
            "provider": row["provider"],
            "requests": row["requests"],
            "total_tokens": row["total_tokens"],
            "model_count": len(row["models"]),
        }
        for row in sorted(providers_map.values(), key=lambda item: item["total_tokens"], reverse=True)
    ]

    tasks_map: dict[str, dict[str, Any]] = {}
    for _, _, event in scoped:
        label = _task_label(str(event.get("task") or "model"))
        row = tasks_map.setdefault(
            label,
            {"task": label, "requests": 0, "prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
        )
        row["requests"] += 1
        row["prompt_tokens"] += event["prompt_tokens"]
        row["completion_tokens"] += event["completion_tokens"]
        row["total_tokens"] += event["total_tokens"]
    tasks = sorted(tasks_map.values(), key=lambda item: item["total_tokens"], reverse=True)

    return {
        "range": range_key,
        "summary": {
            "requests": requests,
            "prompt_tokens": prompt_total,
            "completion_tokens": completion_total,
            "total_tokens": total_tokens,
            "cached_tokens": cached_total,
            "active_days": active_days,
            "model_count": len(distinct_models),
            "avg_tokens_per_request": round(total_tokens / requests) if requests else 0,
        },
        "daily": daily,
        "models": models,
        "providers": providers,
        "tasks": tasks,
    }
