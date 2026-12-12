"""MCP 服务与 Skill 配置：数据库持久化 + 共享文件供能力适配器读取。"""

from __future__ import annotations

import json
import os
import shutil
import uuid
from pathlib import Path
from typing import Any

import httpx

from .cases import utc_now
from .db import connect as db_connect

SETTINGS_KEY = "agents"
TRANSPORTS = ("stdio", "streamable-http", "sse")
MAX_ITEMS = 50
MAX_PROMPT_CHARS = 20_000

BUILTIN_SKILLS: list[dict[str, Any]] = [
    {
        "id": "skill-citation-check",
        "name": "引用可核验",
        "description": "每个法律结论必须对应到已检索到的来源，不得虚构法条。",
        "prompt": "所有法律结论必须能对应到输入材料或检索来源；没有依据时明确写「现有材料未覆盖」，不得编造法条、案号或事实。",
        "enabled": False,
        "builtin": True,
    },
    {
        "id": "skill-risk-levels",
        "name": "风险分级",
        "description": "合同审查按高危 / 中等 / 提示三级输出，并给出可替换条款。",
        "prompt": "合同审查风险必须分为高危、中等、提示三级；每条风险给出条款位置、后果、修改方向和可直接替换的条款文本。",
        "enabled": False,
        "builtin": True,
    },
    {
        "id": "skill-pleading-structure",
        "name": "诉讼文书结构",
        "description": "起诉状、答辩状、代理词按规范结构输出，事实与请求一一对应。",
        "prompt": "诉讼文书必须结构完整；诉讼请求逐项列明，事实与理由按时间顺序展开，每项请求都能在事实与法律依据中找到支撑。",
        "enabled": False,
        "builtin": True,
    },
]


def config_file_path() -> Path:
    override = os.getenv("SLP_AGENT_CONFIG_FILE", "").strip()
    if override:
        return Path(override)
    return Path.home() / ".slp-workbench" / "agents.json"


def _clean_text(value: Any, limit: int = 4000) -> str:
    return str(value or "").strip()[:limit]


def _clean_map(value: Any) -> dict[str, str]:
    if isinstance(value, str):
        result: dict[str, str] = {}
        for line in value.splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, raw = line.split("=", 1)
            if key.strip():
                result[key.strip()] = raw.strip()
        return result
    if not isinstance(value, dict):
        return {}
    return {
        str(key).strip(): str(item).strip()
        for key, item in value.items()
        if str(key).strip() and isinstance(item, (str, int, float))
    }


def normalize_server(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    name = _clean_text(raw.get("name"), 120)
    if not name:
        return None
    transport = str(raw.get("transport") or "stdio")
    if transport not in TRANSPORTS:
        transport = "stdio"
    args_raw = raw.get("args")
    if isinstance(args_raw, str):
        args = [line.strip() for line in args_raw.splitlines() if line.strip()]
    elif isinstance(args_raw, list):
        args = [str(item).strip() for item in args_raw if str(item).strip()]
    else:
        args = []
    server_id = _clean_text(raw.get("id"), 120) or f"mcp-{uuid.uuid4().hex[:12]}"
    return {
        "id": server_id,
        "name": name,
        "description": _clean_text(raw.get("description"), 1000),
        "transport": transport,
        "command": _clean_text(raw.get("command"), 1000),
        "args": args[:50],
        "url": _clean_text(raw.get("url"), 2000),
        "env": _clean_map(raw.get("env")),
        "headers": _clean_map(raw.get("headers")),
        "enabled": bool(raw.get("enabled", True)),
    }


def normalize_skill(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    name = _clean_text(raw.get("name"), 120)
    prompt = _clean_text(raw.get("prompt"), MAX_PROMPT_CHARS)
    if not name or not prompt:
        return None
    return {
        "id": _clean_text(raw.get("id"), 120) or f"skill-{uuid.uuid4().hex[:12]}",
        "name": name,
        "description": _clean_text(raw.get("description"), 1000),
        "prompt": prompt,
        "enabled": bool(raw.get("enabled", True)),
        "builtin": bool(raw.get("builtin", False)),
    }


def _normalize_state(payload: Any) -> dict[str, Any]:
    raw = payload if isinstance(payload, dict) else {}
    servers = [
        server
        for item in (raw.get("mcp_servers") if isinstance(raw.get("mcp_servers"), list) else [])
        if (server := normalize_server(item)) is not None
    ][:MAX_ITEMS]
    stored_skills = raw.get("skills") if isinstance(raw.get("skills"), list) else []
    by_id = {skill["id"]: skill for item in stored_skills if (skill := normalize_skill(item)) is not None}
    skills: list[dict[str, Any]] = []
    for builtin in BUILTIN_SKILLS:
        saved = by_id.pop(builtin["id"], None)
        merged = {**builtin, **(saved or {}), "builtin": True}
        skills.append(merged)
    skills.extend(list(by_id.values())[: max(MAX_ITEMS - len(skills), 0)])
    return {"mcp_servers": servers, "skills": skills}


class AgentSettingsRepository:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def load(self) -> dict[str, Any]:
        with db_connect(self.db_path) as connection:
            row = connection.execute("SELECT value FROM app_settings WHERE key = ?", (SETTINGS_KEY,)).fetchone()
        stored: Any = {}
        if row is not None:
            try:
                stored = json.loads(row["value"])
            except (TypeError, ValueError):
                stored = {}
        if not stored:
            try:
                stored = json.loads(config_file_path().read_text(encoding="utf-8"))
            except (OSError, ValueError):
                stored = {}
        return _normalize_state(stored)

    def save_servers(self, servers: Any) -> dict[str, Any]:
        state = self.load()
        state["mcp_servers"] = servers
        return self._save(state)

    def save_skills(self, skills: Any) -> dict[str, Any]:
        state = self.load()
        state["skills"] = skills
        return self._save(state)

    def _save(self, state: dict[str, Any]) -> dict[str, Any]:
        normalized = _normalize_state(state)
        now = utc_now()
        with db_connect(self.db_path) as connection:
            connection.execute(
                """
                INSERT INTO app_settings(key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (SETTINGS_KEY, json.dumps(normalized, ensure_ascii=False), now),
            )
        path = config_file_path()
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(normalized, ensure_ascii=False, indent=2), encoding="utf-8")
        except OSError:
            pass
        return normalized

    def enabled_skills(self) -> list[dict[str, Any]]:
        return [skill for skill in self.load()["skills"] if skill["enabled"] and skill["prompt"].strip()]

    def enabled_servers(self) -> list[dict[str, Any]]:
        return [server for server in self.load()["mcp_servers"] if server["enabled"]]


def skills_prompt(skills: list[dict[str, Any]]) -> str:
    active = [skill for skill in skills if skill.get("enabled") and str(skill.get("prompt") or "").strip()]
    if not active:
        return ""
    lines = ["", "【启用技能】以下要求与系统规则同时生效，冲突时以系统规则为准："]
    for skill in active:
        lines.append(f"- {skill['name']}：{skill['prompt']}")
    return "\n".join(lines)


def test_server(raw: Any) -> dict[str, Any]:
    server = normalize_server(raw)
    if server is None:
        return {"ok": False, "message": "请先填写服务名称"}
    if server["transport"] == "stdio":
        command = server["command"]
        if not command:
            return {"ok": False, "message": "stdio 服务需要填写启动命令"}
        executable = command if Path(command).expanduser().exists() else shutil.which(command)
        if not executable:
            return {"ok": False, "message": f"未找到启动命令：{command}"}
        return {"ok": True, "message": "启动命令可用；任务运行时可建立 MCP 连接"}
    url = server["url"]
    if not url:
        return {"ok": False, "message": "远程服务需要填写 URL"}
    try:
        response = httpx.get(
            url,
            headers={**server["headers"], "Accept": "application/json, text/event-stream"},
            timeout=5.0,
            follow_redirects=True,
        )
    except httpx.HTTPError as error:
        return {"ok": False, "message": f"连接失败：{error}"}
    if response.status_code == 401:
        return {"ok": True, "message": "服务可达，但需要鉴权（请检查请求头）"}
    if response.status_code >= 500:
        return {"ok": False, "message": f"服务返回 {response.status_code}"}
    return {"ok": True, "message": f"服务可达（HTTP {response.status_code}）"}
