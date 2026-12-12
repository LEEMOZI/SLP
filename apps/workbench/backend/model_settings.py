"""模型配置：本地 / 云端两套档案，选项卡切换；数据库持久化 + 共享配置文件。"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import httpx

from .cases import utc_now
from .db import connect as db_connect

SETTINGS_KEY = "model"

DEFAULTS: dict[str, dict[str, Any]] = {
    "local": {
        "base_url": "http://127.0.0.1:1235/v1",
        "model": "qwen4-35b-a3b",
        "quality_model": "qwen/qwen3.8-27b",
        "api_key": "lm-studio",
        "timeout_s": 180,
    },
    "cloud": {
        "base_url": "https://api.openai.com/v1",
        "model": "gpt-4o-mini",
        "quality_model": "gpt-4o",
        "api_key": "",
        "timeout_s": 120,
    },
}

MODES = ("local", "cloud")


def config_file_path() -> Path:
    override = os.getenv("SLP_MODEL_CONFIG_FILE", "").strip()
    if override:
        return Path(override)
    return Path.home() / ".slp-workbench" / "model_config.json"


def _normalize_profile(mode: str, payload: dict[str, Any] | None) -> dict[str, Any]:
    merged = dict(DEFAULTS[mode])
    for key in ("base_url", "model", "quality_model", "api_key"):
        value = (payload or {}).get(key)
        if isinstance(value, str) and value.strip():
            merged[key] = value.strip()
    timeout = (payload or {}).get("timeout_s")
    if isinstance(timeout, (int, float)) and timeout > 0:
        merged["timeout_s"] = int(timeout)
    return merged


def _normalize_state(payload: dict[str, Any]) -> dict[str, Any]:
    """兼容旧的扁平结构（只有 base_url 等字段）→ 视为 local 档案。"""
    if "local" not in payload and "cloud" not in payload and "base_url" in payload:
        return {
            "mode": "local",
            "local": _normalize_profile("local", payload),
            "cloud": _normalize_profile("cloud", None),
        }

    mode = payload.get("mode") if payload.get("mode") in MODES else "local"
    return {
        "mode": mode,
        "local": _normalize_profile("local", payload.get("local")),
        "cloud": _normalize_profile("cloud", payload.get("cloud")),
    }


class ModelSettingsRepository:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def load(self) -> dict[str, Any]:
        with db_connect(self.db_path) as connection:
            row = connection.execute("SELECT value FROM app_settings WHERE key = ?", (SETTINGS_KEY,)).fetchone()
        stored: dict[str, Any] = {}
        if row is not None:
            try:
                stored = json.loads(row["value"])
            except (TypeError, ValueError):
                stored = {}
        if not stored:
            # 数据库尚无配置时，回退到共享文件（兼容旧版本仅写文件的情况）
            try:
                stored = json.loads(config_file_path().read_text(encoding="utf-8"))
            except (OSError, ValueError):
                stored = {}
        return _normalize_state(stored if isinstance(stored, dict) else {})

    def save(self, payload: dict[str, Any]) -> dict[str, Any]:
        current = self.load()
        merged = {
            "mode": payload.get("mode") if payload.get("mode") in MODES else current["mode"],
            "local": self._merge_profile("local", current["local"], payload.get("local")),
            "cloud": self._merge_profile("cloud", current["cloud"], payload.get("cloud")),
        }
        now = utc_now()
        with db_connect(self.db_path) as connection:
            connection.execute(
                """
                INSERT INTO app_settings(key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (SETTINGS_KEY, json.dumps(merged, ensure_ascii=False), now),
            )
        self._write_shared_file(merged)
        return merged

    @staticmethod
    def _merge_profile(mode: str, current: dict[str, Any], incoming: dict[str, Any] | None) -> dict[str, Any]:
        if not isinstance(incoming, dict):
            return current
        clean = {key: value for key, value in incoming.items() if not (isinstance(value, str) and not value.strip())}
        return _normalize_profile(mode, {**current, **clean})

    def _write_shared_file(self, state: dict[str, Any]) -> None:
        """写入适配器可读的文件：包含 mode、local、cloud 三部分。"""
        path = config_file_path()
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
        except OSError:
            pass


def public_profile(profile: dict[str, Any]) -> dict[str, Any]:
    api_key = str(profile.get("api_key") or "")
    return {
        "base_url": profile["base_url"],
        "model": profile["model"],
        "quality_model": profile["quality_model"],
        "timeout_s": profile["timeout_s"],
        "api_key_set": bool(api_key),
        "api_key_hint": ("*" * max(len(api_key) - 4, 0) + api_key[-4:]) if api_key else "",
    }


def public_state(state: dict[str, Any]) -> dict[str, Any]:
    return {
        "mode": state["mode"],
        "local": public_profile(state["local"]),
        "cloud": public_profile(state["cloud"]),
    }


def test_connection(profile: dict[str, Any], timeout: float = 5.0) -> dict[str, Any]:
    base = str(profile.get("base_url") or "").rstrip("/")
    if not base:
        return {"ok": False, "message": "未配置 base_url", "models": []}
    headers = {}
    api_key = str(profile.get("api_key") or "")
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    try:
        response = httpx.get(f"{base}/models", headers=headers, timeout=timeout)
        response.raise_for_status()
        payload = response.json()
    except httpx.HTTPError as error:
        return {"ok": False, "message": f"连接失败：{error}", "models": []}
    except ValueError:
        return {"ok": False, "message": "返回内容不是合法 JSON", "models": []}

    models = [
        item.get("id") for item in payload.get("data", []) if isinstance(item, dict) and isinstance(item.get("id"), str)
    ]
    wanted = [str(profile.get("model") or ""), str(profile.get("quality_model") or "")]
    missing = [name for name in dict.fromkeys(wanted) if name and name not in models]
    return {
        "ok": not missing,
        "message": "连接正常" if not missing else f"已连接，但缺少模型：{', '.join(missing)}",
        "models": models,
        "missing": missing,
    }
