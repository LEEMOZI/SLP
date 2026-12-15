"""助手页 Agent Workspace 的配置与任务历史持久化。

存储复用 workbench.db 的 app_settings（两个 JSON key），不改 migrations.py。
前端仍保留 localStorage 作为离线缓存；首次连接时把本地数据迁移到后端。
"""

from __future__ import annotations

import json
import sqlite3
import uuid
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .cases import utc_now
from .db import connect as db_connect

CONFIG_KEY = "agent_workspace_configs"
TASK_KEY = "agent_workspace_tasks"
MAX_TASKS = 100
MAX_LIST_ITEMS = 50

AGENT_IDS = {
    "smart-search",
    "law-search",
    "case-search",
    "draft",
    "revision",
    "analysis",
    "consult",
}


class AgentWorkspaceValidationError(ValueError):
    pass


class AgentWorkspaceConfig(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    mode: Literal["local", "remote"] = "local"
    model: str = Field(default="", max_length=200)
    permission: Literal["read", "confirm", "write"] = "read"
    system_prompt: str = Field(default="", alias="systemPrompt", max_length=20000)
    mcp_servers: list[str] = Field(default_factory=list, alias="mcpServers")
    skills: list[str] = Field(default_factory=list)
    knowledge: Literal["none", "case", "all"] = "case"

    @field_validator("mcp_servers", "skills")
    @classmethod
    def clean_list(cls, value: list[str]) -> list[str]:
        cleaned = [str(item).strip()[:120] for item in value if str(item).strip()]
        return cleaned[:MAX_LIST_ITEMS]


class AgentWorkspaceMessage(BaseModel):
    model_config = ConfigDict(extra="ignore", populate_by_name=True)

    role: Literal["user", "assistant"]
    content: str = Field(default="", max_length=200000)
    meta: str | None = Field(default=None, max_length=500)
    error: bool = False
    run_id: str | None = Field(default=None, alias="runId", max_length=120)
    events: list[dict[str, Any]] = Field(default_factory=list, max_length=100)
    structured: dict[str, Any] | None = None


class AgentWorkspaceTask(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    id: str = Field(min_length=1, max_length=120)
    agent_id: str = Field(alias="agentId")
    title: str = Field(default="Agent 任务", max_length=200)
    created_at: str = Field(default="", alias="createdAt")
    updated_at: str = Field(default="", alias="updatedAt")
    status: Literal["running", "done", "error"] = "done"
    messages: list[AgentWorkspaceMessage] = Field(default_factory=list, max_length=200)
    params: dict[str, str] = Field(default_factory=dict)
    case_name: str | None = Field(default=None, alias="caseName", max_length=200)

    @field_validator("agent_id")
    @classmethod
    def valid_agent(cls, value: str) -> str:
        if value not in AGENT_IDS:
            raise ValueError("未知 Agent")
        return value

    @field_validator("params")
    @classmethod
    def clean_params(cls, value: dict[str, str]) -> dict[str, str]:
        return {str(key)[:120]: str(item)[:2000] for key, item in value.items() if str(key).strip()}


class AgentWorkspaceRepository:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def _read_json(self, key: str, default: Any) -> Any:
        try:
            with db_connect(self.db_path) as connection:
                row = connection.execute(
                    "SELECT value FROM app_settings WHERE key = ?",
                    (key,),
                ).fetchone()
        except sqlite3.OperationalError:
            return default
        if row is None:
            return default
        try:
            parsed = json.loads(row["value"])
        except (TypeError, ValueError):
            return default
        return parsed if isinstance(parsed, type(default)) else default

    def _write_json(self, key: str, value: Any) -> None:
        with db_connect(self.db_path) as connection:
            connection.execute(
                """
                INSERT INTO app_settings(key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (key, json.dumps(value, ensure_ascii=False), utc_now()),
            )

    def load_configs(self) -> dict[str, dict[str, Any]]:
        raw = self._read_json(CONFIG_KEY, {})
        configs: dict[str, dict[str, Any]] = {}
        for agent_id, payload in raw.items():
            if agent_id not in AGENT_IDS or not isinstance(payload, dict):
                continue
            try:
                config = AgentWorkspaceConfig.model_validate(payload)
            except ValueError:
                continue
            configs[agent_id] = config.model_dump(by_alias=True)
        return configs

    def save_config(self, agent_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        if agent_id not in AGENT_IDS:
            raise AgentWorkspaceValidationError("未知 Agent")
        try:
            config = AgentWorkspaceConfig.model_validate(payload)
        except ValueError as error:
            raise AgentWorkspaceValidationError(str(error)) from error
        configs = self.load_configs()
        configs[agent_id] = config.model_dump(by_alias=True)
        self._write_json(CONFIG_KEY, configs)
        return configs[agent_id]

    def load_tasks(self, agent_id: str | None = None) -> list[dict[str, Any]]:
        raw = self._read_json(TASK_KEY, [])
        tasks: list[dict[str, Any]] = []
        for item in raw:
            if not isinstance(item, dict):
                continue
            try:
                task = AgentWorkspaceTask.model_validate(item)
            except ValueError:
                continue
            if agent_id and task.agent_id != agent_id:
                continue
            tasks.append(task.model_dump(by_alias=True))
        tasks.sort(key=lambda item: str(item.get("updatedAt") or ""), reverse=True)
        return tasks[:MAX_TASKS]

    def save_task(self, payload: dict[str, Any]) -> dict[str, Any]:
        raw = dict(payload)
        if not raw.get("id"):
            raw["id"] = f"agent-task-{uuid.uuid4().hex}"
        if not raw.get("createdAt"):
            raw["createdAt"] = utc_now()
        raw["updatedAt"] = raw.get("updatedAt") or utc_now()
        try:
            task = AgentWorkspaceTask.model_validate(raw)
        except ValueError as error:
            raise AgentWorkspaceValidationError(str(error)) from error
        tasks = self.load_tasks()
        serialized = task.model_dump(by_alias=True)
        next_tasks = [serialized, *[item for item in tasks if item.get("id") != serialized["id"]]]
        self._write_json(TASK_KEY, next_tasks[:MAX_TASKS])
        return serialized

    def delete_task(self, task_id: str) -> bool:
        tasks = self.load_tasks()
        next_tasks = [item for item in tasks if item.get("id") != task_id]
        if len(next_tasks) == len(tasks):
            return False
        self._write_json(TASK_KEY, next_tasks)
        return True
