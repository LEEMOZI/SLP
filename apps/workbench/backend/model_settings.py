"""模型配置：支持多个本地 / 云端模型档案，数据库持久化 + 共享配置文件。

兼容旧版 {mode, local, cloud} 结构；新版在本机维护 profiles 列表与 active_id，
并把当前激活档案同步写入共享 model_config.json，供 capability_adapter 读取。
"""

from __future__ import annotations

import json
import os
import tempfile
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

PROFILE_DEFAULTS: dict[str, dict[str, str]] = {
    "local": {"id": "local-default", "name": "LM Studio 本地"},
    "cloud": {"id": "cloud-default", "name": "OpenAI"},
}

MODES = ("local", "cloud")


def config_file_path() -> Path:
    override = os.getenv("SLP_MODEL_CONFIG_FILE", "").strip()
    if override:
        return Path(override)
    return Path.home() / ".slp-workbench" / "model_config.json"


def _normalize_profile(
    mode: str,
    payload: dict[str, Any] | None,
    *,
    fallback_id: str | None = None,
    fallback_name: str | None = None,
) -> dict[str, Any]:
    source = payload if isinstance(payload, dict) else {}
    merged: dict[str, Any] = dict(DEFAULTS[mode])
    for key in ("base_url", "model", "quality_model", "api_key"):
        value = source.get(key)
        if isinstance(value, str) and value.strip():
            merged[key] = value.strip()
    timeout = source.get("timeout_s")
    if isinstance(timeout, (int, float)) and timeout > 0:
        merged["timeout_s"] = int(timeout)
    profile_id = str(source.get("id") or fallback_id or PROFILE_DEFAULTS[mode]["id"]).strip()
    name = str(source.get("name") or fallback_name or PROFILE_DEFAULTS[mode]["name"]).strip()
    return {
        "id": profile_id or PROFILE_DEFAULTS[mode]["id"],
        "name": name or PROFILE_DEFAULTS[mode]["name"],
        "kind": mode,
        **merged,
    }


def _active_profile(state: dict[str, Any]) -> dict[str, Any]:
    active_id = state.get("active_id")
    return next(
        (profile for profile in state["profiles"] if profile["id"] == active_id),
        state["profiles"][0],
    )


def _compat_for_kind(state: dict[str, Any], kind: str) -> dict[str, Any]:
    active = _active_profile(state)
    if active["kind"] == kind:
        selected = active
    else:
        selected = next((profile for profile in state["profiles"] if profile["kind"] == kind), None)
        if selected is None:
            selected = _normalize_profile(kind, None)
    return dict(selected)


def _sync_compat(state: dict[str, Any]) -> dict[str, Any]:
    active = _active_profile(state)
    state["active_id"] = active["id"]
    state["mode"] = active["kind"]
    state["local"] = _compat_for_kind(state, "local")
    state["cloud"] = _compat_for_kind(state, "cloud")
    return state


def _normalize_state(payload: dict[str, Any]) -> dict[str, Any]:
    payload = payload if isinstance(payload, dict) else {}
    profiles: list[dict[str, Any]] = []
    raw_profiles = payload.get("profiles")
    if isinstance(raw_profiles, list) and raw_profiles:
        seen: set[str] = set()
        for index, item in enumerate(raw_profiles):
            if not isinstance(item, dict):
                continue
            mode = item.get("kind") if item.get("kind") in MODES else "local"
            base_id = str(item.get("id") or f"{mode}-{index + 1}").strip()
            profile_id = base_id
            suffix = 2
            while profile_id in seen:
                profile_id = f"{base_id}-{suffix}"
                suffix += 1
            seen.add(profile_id)
            profiles.append(
                _normalize_profile(
                    mode,
                    item,
                    fallback_id=profile_id,
                    fallback_name=str(item.get("name") or ("本地模型" if mode == "local" else "云端模型")),
                )
            )

    if not profiles:
        if "local" not in payload and "cloud" not in payload and "base_url" in payload:
            profiles = [
                _normalize_profile("local", payload, fallback_id="local-default", fallback_name="LM Studio 本地"),
                _normalize_profile("cloud", None, fallback_id="cloud-default", fallback_name="OpenAI"),
            ]
            legacy_mode = "local"
        else:
            legacy_mode = payload.get("mode") if payload.get("mode") in MODES else "local"
            profiles = [
                _normalize_profile(
                    "local",
                    payload.get("local"),
                    fallback_id="local-default",
                    fallback_name="LM Studio 本地",
                ),
                _normalize_profile(
                    "cloud",
                    payload.get("cloud"),
                    fallback_id="cloud-default",
                    fallback_name="OpenAI",
                ),
            ]
    else:
        legacy_mode = payload.get("mode") if payload.get("mode") in MODES else None

    active_id = payload.get("active_id") if isinstance(payload.get("active_id"), str) else None
    active = next((profile for profile in profiles if profile["id"] == active_id), None)
    if active is None and legacy_mode:
        active = next((profile for profile in profiles if profile["kind"] == legacy_mode), None)
    if active is None:
        active = profiles[0]
    return _sync_compat(
        {
            "active_id": active["id"],
            "mode": active["kind"],
            "profiles": profiles,
        }
    )


def _unique_profile_id(kind: str, profiles: list[dict[str, Any]]) -> str:
    used = {profile["id"] for profile in profiles}
    if PROFILE_DEFAULTS[kind]["id"] not in used:
        return PROFILE_DEFAULTS[kind]["id"]
    index = 2
    while f"{kind}-{index}" in used:
        index += 1
    return f"{kind}-{index}"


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
        payload = payload if isinstance(payload, dict) else {}
        current = self.load()
        profiles = [dict(profile) for profile in current["profiles"]]
        existing_by_id = {profile["id"]: profile for profile in profiles}

        if isinstance(payload.get("profiles"), list):
            incoming: list[dict[str, Any]] = []
            used_ids: set[str] = set()
            for item in payload["profiles"]:
                if not isinstance(item, dict):
                    continue
                profile_id = str(item.get("id") or "").strip()
                existing = existing_by_id.get(profile_id)
                if existing is not None:
                    mode = item.get("kind") if item.get("kind") in MODES else existing["kind"]
                    clean = {
                        key: value
                        for key, value in item.items()
                        if key not in {"id", "kind", "api_key"} and not (isinstance(value, str) and not value.strip())
                    }
                    merged = {**existing, **clean, "id": existing["id"], "kind": mode}
                    raw_key = item.get("api_key")
                    if isinstance(raw_key, str) and raw_key.strip():
                        merged["api_key"] = raw_key.strip()
                    incoming.append(
                        _normalize_profile(
                            mode,
                            merged,
                            fallback_id=existing["id"],
                            fallback_name=existing["name"],
                        )
                    )
                    used_ids.add(existing["id"])
                else:
                    mode = item.get("kind") if item.get("kind") in MODES else "local"
                    new_id = profile_id or _unique_profile_id(mode, [*profiles, *incoming])
                    suffix = 2
                    base_id = new_id
                    while new_id in used_ids:
                        new_id = f"{base_id}-{suffix}"
                        suffix += 1
                    incoming.append(
                        _normalize_profile(
                            mode,
                            {**item, "id": new_id},
                            fallback_id=new_id,
                            fallback_name=str(item.get("name") or ("本地模型" if mode == "local" else "云端模型")),
                        )
                    )
                    used_ids.add(new_id)
            if incoming:
                profiles = incoming

        # 兼容旧版 {local: {...}} / {cloud: {...}} 局部更新
        for mode in MODES:
            incoming_profile = payload.get(mode)
            if not isinstance(incoming_profile, dict):
                continue
            target_index = next(
                (
                    index
                    for index, profile in enumerate(profiles)
                    if profile["kind"] == mode and profile["id"] == current["active_id"]
                ),
                None,
            )
            if target_index is None:
                target_index = next((index for index, profile in enumerate(profiles) if profile["kind"] == mode), None)
            if target_index is None:
                profiles.append(
                    _normalize_profile(
                        mode,
                        incoming_profile,
                        fallback_id=PROFILE_DEFAULTS[mode]["id"],
                        fallback_name=PROFILE_DEFAULTS[mode]["name"],
                    )
                )
                continue
            clean = {
                key: value
                for key, value in incoming_profile.items()
                if key not in {"id", "kind", "name"} and not (isinstance(value, str) and not value.strip())
            }
            profiles[target_index] = _normalize_profile(
                mode,
                {**profiles[target_index], **clean},
                fallback_id=profiles[target_index]["id"],
                fallback_name=profiles[target_index]["name"],
            )

        if not profiles:
            profiles = _normalize_state({})["profiles"]

        active_id = current["active_id"]
        active = next((profile for profile in profiles if profile["id"] == active_id), None)
        requested_active = payload.get("active_id")
        if isinstance(requested_active, str) and requested_active.strip():
            active = next((profile for profile in profiles if profile["id"] == requested_active.strip()), active)
        elif payload.get("mode") in MODES:
            active = next((profile for profile in profiles if profile["kind"] == payload["mode"]), active)
        if active is None:
            active = profiles[0]

        merged_state = _sync_compat(
            {
                "active_id": active["id"],
                "mode": active["kind"],
                "profiles": profiles,
            }
        )
        now = utc_now()
        with db_connect(self.db_path) as connection:
            connection.execute(
                """
                INSERT INTO app_settings(key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (SETTINGS_KEY, json.dumps(merged_state, ensure_ascii=False), now),
            )
            self._write_shared_file(merged_state)
        return merged_state

    def _write_shared_file(self, state: dict[str, Any]) -> None:
        """写入适配器可读的文件：包含 mode/local/cloud 与激活档案信息。"""
        path = config_file_path()
        payload = {
            "mode": state["mode"],
            "active_id": state["active_id"],
            "local": state["local"],
            "cloud": state["cloud"],
        }
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as output:
            staging = Path(output.name)
            try:
                output.write(json.dumps(payload, ensure_ascii=False).encode("utf-8"))
                output.flush()
                os.fsync(output.fileno())
                os.replace(staging, path)
            finally:
                staging.unlink(missing_ok=True)


def public_profile(profile: dict[str, Any]) -> dict[str, Any]:
    api_key = str(profile.get("api_key") or "")
    return {
        "id": profile.get("id") or "",
        "name": profile.get("name") or "",
        "kind": profile.get("kind") or "local",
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
        "active_id": state["active_id"],
        "local": public_profile(state["local"]),
        "cloud": public_profile(state["cloud"]),
        "profiles": [public_profile(profile) for profile in state["profiles"]],
    }


def resolve_test_profile(state: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    """解析测试连接使用的档案：支持 profile_id、内联新档案与旧版 mode/profile。"""
    mode = payload.get("mode") if payload.get("mode") in MODES else state["mode"]
    override = payload.get("profile") if isinstance(payload.get("profile"), dict) else None
    profile_id = str(payload.get("profile_id") or "").strip()
    base: dict[str, Any] | None = None
    if profile_id:
        base = next((profile for profile in state["profiles"] if profile["id"] == profile_id), None)
    if base is None:
        kind = override.get("kind") if isinstance(override, dict) and override.get("kind") in MODES else None
        base = dict(DEFAULTS[kind or mode]) if override and (kind or "base_url" in override) else dict(state[mode])
    if override:
        clean = {key: value for key, value in override.items() if not (isinstance(value, str) and not value.strip())}
        base = {**base, **clean}
    return base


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
