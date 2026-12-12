"""Agent Runtime 可调参数：持久化、默认值与环境变量兼容。

存储复用 workbench.db 的 app_settings 表（key=agent_runtime），不改 migrations.py。
运行时通过模块级缓存读取，保存设置后无需重启即可影响后续模型调用/审批门。
"""

from __future__ import annotations

import json
import os
import sqlite3
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from ..cases import utc_now
from ..db import connect as db_connect

SETTINGS_KEY = "agent_runtime"

StructuredMode = Literal["auto", "json_schema", "json_object", "prompt"]


class AgentRuntimeSettings(BaseModel):
    model_config = ConfigDict(extra="ignore")

    structured_mode: StructuredMode = "prompt"
    schema_repair_attempts: int = Field(default=1, ge=0, le=2)
    validation_repair_attempts: int = Field(default=1, ge=0, le=2)
    require_approval: bool = True
    max_clause_chars: int = Field(default=40000, ge=8000, le=80000)
    max_facts_chars: int = Field(default=50000, ge=8000, le=80000)
    law_search_limit: int = Field(default=8, ge=1, le=20)
    contract_review_max_tokens: int = Field(default=8000, ge=1000, le=16000)
    litigation_draft_max_tokens: int = Field(default=12000, ge=1000, le=16000)


def _env_int(name: str, default: int, low: int, high: int) -> int:
    try:
        value = int(os.getenv(name, str(default)))
    except ValueError:
        return default
    return max(low, min(value, high))


def defaults_from_env() -> AgentRuntimeSettings:
    mode = os.getenv("SLP_AGENT_STRUCTURED_MODE", "prompt").strip().lower()
    if mode not in {"auto", "json_schema", "json_object", "prompt"}:
        mode = "prompt"
    return AgentRuntimeSettings(
        structured_mode=mode,  # type: ignore[arg-type]
        schema_repair_attempts=_env_int("SLP_AGENT_SCHEMA_REPAIR_ATTEMPTS", 1, 0, 2),
        validation_repair_attempts=_env_int("SLP_AGENT_VALIDATION_REPAIR_ATTEMPTS", 1, 0, 2),
        require_approval=os.getenv("SLP_AGENT_REQUIRE_APPROVAL", "1").strip() != "0",
        max_clause_chars=_env_int("SLP_AGENT_MAX_CLAUSE_CHARS", 40000, 8000, 80000),
        max_facts_chars=_env_int("SLP_AGENT_MAX_FACTS_CHARS", 50000, 8000, 80000),
        law_search_limit=_env_int("SLP_AGENT_LAW_SEARCH_LIMIT", 8, 1, 20),
        contract_review_max_tokens=_env_int("SLP_AGENT_CONTRACT_MAX_TOKENS", 8000, 1000, 16000),
        litigation_draft_max_tokens=_env_int("SLP_AGENT_LITIGATION_MAX_TOKENS", 12000, 1000, 16000),
    )


class AgentRuntimeSettingsRepository:
    def __init__(self, db_path: Path | str) -> None:
        self.db_path = Path(db_path)

    def _read_stored(self) -> dict[str, Any]:
        try:
            with db_connect(self.db_path) as connection:
                row = connection.execute(
                    "SELECT value FROM app_settings WHERE key = ?",
                    (SETTINGS_KEY,),
                ).fetchone()
        except sqlite3.OperationalError:
            return {}
        if row is None:
            return {}
        try:
            parsed = json.loads(row["value"])
        except (TypeError, ValueError):
            return {}
        return parsed if isinstance(parsed, dict) else {}

    def load(self) -> AgentRuntimeSettings:
        values = defaults_from_env().model_dump()
        stored = self._read_stored()
        if stored:
            values.update({key: value for key, value in stored.items() if key in values})
        try:
            return AgentRuntimeSettings.model_validate(values)
        except ValueError:
            return defaults_from_env()

    def save(self, payload: dict[str, Any]) -> AgentRuntimeSettings:
        current = self.load()
        values = current.model_dump()
        for key in AgentRuntimeSettings.model_fields:
            if key in payload and payload[key] is not None:
                values[key] = payload[key]
        settings = AgentRuntimeSettings.model_validate(values)
        with db_connect(self.db_path) as connection:
            connection.execute(
                """
                INSERT INTO app_settings(key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (SETTINGS_KEY, json.dumps(settings.model_dump(), ensure_ascii=False), utc_now()),
            )
        return settings

    def reset(self) -> AgentRuntimeSettings:
        try:
            with db_connect(self.db_path) as connection:
                connection.execute("DELETE FROM app_settings WHERE key = ?", (SETTINGS_KEY,))
        except sqlite3.OperationalError:
            pass
        return defaults_from_env()


_repository: AgentRuntimeSettingsRepository | None = None
_cache: AgentRuntimeSettings = defaults_from_env()


def configure_agent_runtime_settings(db_path: Path | str) -> AgentRuntimeSettings:
    global _repository, _cache
    _repository = AgentRuntimeSettingsRepository(db_path)
    _cache = _repository.load()
    return _cache


def get_agent_runtime_settings() -> AgentRuntimeSettings:
    return _cache


def load_agent_runtime_settings() -> AgentRuntimeSettings:
    if _repository is None:
        return defaults_from_env()
    return _repository.load()


def save_agent_runtime_settings(payload: dict[str, Any]) -> AgentRuntimeSettings:
    global _cache
    if _repository is None:
        raise RuntimeError("Agent Runtime 设置尚未初始化")
    _cache = _repository.save(payload)
    return _cache


def reset_agent_runtime_settings() -> AgentRuntimeSettings:
    global _cache
    if _repository is None:
        _cache = defaults_from_env()
        return _cache
    _cache = _repository.reset()
    return _cache
