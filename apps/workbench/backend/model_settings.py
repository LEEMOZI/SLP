"""本地模型配置：数据库持久化 + 共享配置文件（供能力适配器读取）。"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import httpx

from .cases import utc_now
from .db import connect as db_connect

SETTINGS_KEY = "model"

DEFAULTS: dict[str, Any] = {
    "base_url": "http://127.0.0.1:1235/v1",
    "model": "qwen4-35b-a3b",
    "quality_model": "qwen/qwen3.8-27b",
    "api_key": "local-model",
    "timeout_s": 180,
}


def config_file_path() -> Path:
    """适配器与工作台共用的模型配置文件。"""
    override = os.getenv("SLP_MODEL_CONFIG_FILE", "").strip()
    if override:
        return Path(override)
    return Path.home() / ".slp-workbench" / "model_config.json"


def _normalize(payload: dict[str, Any]) -> dict[str, Any]:
    merged = dict(DEFAULTS)
    for key in ("base_url", "model", "quality_model", "api_key"):
        value = payload.get(key)
        if isinstance(value, str) and value.strip():
            merged[key] = value.strip()
    timeout = payload.get("timeout_s")
    if isinstance(timeout, (int, float)) and timeout > 0:
        merged["timeout_s"] = int(timeout)
    return merged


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
        return _normalize(stored if isinstance(stored, dict) else {})

    def save(self, payload: dict[str, Any]) -> dict[str, Any]:
        # 空白值视为「不修改」：先剔除，再与既有配置合并，避免打回默认
        clean = {key: value for key, value in payload.items() if not (isinstance(value, str) and not value.strip())}
        config = _normalize({**self.load(), **clean})
        now = utc_now()
        with db_connect(self.db_path) as connection:
            connection.execute(
                """
                INSERT INTO app_settings(key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (SETTINGS_KEY, json.dumps(config, ensure_ascii=False), now),
            )
        self._write_shared_file(config)
        return config

    def _write_shared_file(self, config: dict[str, Any]) -> None:
        path = config_file_path()
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")
        except OSError:
            # 写共享文件失败不应让保存整体失败；界面会提示测试连接结果
            pass


def public_view(config: dict[str, Any]) -> dict[str, Any]:
    """对外返回时隐藏密钥明文。"""
    api_key = str(config.get("api_key") or "")
    return {
        "base_url": config["base_url"],
        "model": config["model"],
        "quality_model": config["quality_model"],
        "timeout_s": config["timeout_s"],
        "api_key_set": bool(api_key),
        "api_key_hint": ("*" * max(len(api_key) - 4, 0) + api_key[-4:]) if api_key else "",
    }


def test_connection(config: dict[str, Any]) -> dict[str, Any]:
    """探测 {base_url}/models，并报告目标模型是否存在。"""
    base = str(config.get("base_url") or "").rstrip("/")
    if not base:
        return {"ok": False, "message": "未配置 base_url", "models": []}
    headers = {}
    api_key = str(config.get("api_key") or "")
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    try:
        response = httpx.get(f"{base}/models", headers=headers, timeout=5.0)
        response.raise_for_status()
        payload = response.json()
    except httpx.HTTPError as error:
        return {"ok": False, "message": f"连接失败：{error}", "models": []}
    except ValueError:
        return {"ok": False, "message": "返回内容不是合法 JSON", "models": []}

    models = [
        item.get("id") for item in payload.get("data", []) if isinstance(item, dict) and isinstance(item.get("id"), str)
    ]
    wanted = [str(config.get("model") or ""), str(config.get("quality_model") or "")]
    missing = [name for name in dict.fromkeys(wanted) if name and name not in models]
    return {
        "ok": not missing,
        "message": "连接正常" if not missing else f"已连接，但缺少模型：{', '.join(missing)}",
        "models": models,
        "missing": missing,
    }
