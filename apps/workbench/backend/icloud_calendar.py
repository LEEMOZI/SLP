"""iCloud 日历同步：把期限推送为全天事件（CalDAV）。

约束：
- 只做 SLP → iCloud 单向推送，UID 固定为 slp-deadline-<id>@slp.local，重复同步幂等
- 需要 Apple ID 的「App 专用密码」，不能用账号密码
- 不读取 iCloud 端修改（双向同步涉及冲突策略，二期）
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from .cases import utc_now
from .db import connect as db_connect

SETTINGS_KEY = "icloud"
DAV_URL = "https://caldav.icloud.com"
DEFAULT_CALENDAR = "SLP 期限"


def _loads(raw: Any) -> dict[str, Any]:
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    try:
        parsed = json.loads(raw)
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


class ICloudError(Exception):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class ICloudCalendar:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    # ---------- 配置 ----------
    def load(self) -> dict[str, Any]:
        with db_connect(self.db_path) as connection:
            row = connection.execute("SELECT value FROM app_settings WHERE key = ?", (SETTINGS_KEY,)).fetchone()
        stored = _loads(row["value"] if row else None)
        return {
            "enabled": bool(stored.get("enabled")),
            "apple_id": str(stored.get("apple_id") or ""),
            "password": str(stored.get("password") or ""),
            "calendar_name": str(stored.get("calendar_name") or DEFAULT_CALENDAR),
            "last_sync_at": stored.get("last_sync_at"),
        }

    def save(self, payload: dict[str, Any]) -> dict[str, Any]:
        current = self.load()
        clean = {key: value for key, value in payload.items() if not (isinstance(value, str) and not value.strip())}
        merged = {
            "enabled": bool(clean.get("enabled", current["enabled"])),
            "apple_id": str(clean.get("apple_id") or current["apple_id"]),
            "password": str(clean.get("password") or current["password"]),
            "calendar_name": str(clean.get("calendar_name") or current["calendar_name"]),
            "last_sync_at": current["last_sync_at"],
        }
        with db_connect(self.db_path) as connection:
            connection.execute(
                """
                INSERT INTO app_settings(key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (SETTINGS_KEY, json.dumps(merged, ensure_ascii=False), utc_now()),
            )
        return merged

    def public_view(self) -> dict[str, Any]:
        config = self.load()
        password = config["password"]
        return {
            "enabled": config["enabled"],
            "apple_id": config["apple_id"],
            "calendar_name": config["calendar_name"],
            "password_set": bool(password),
            "password_hint": ("*" * max(len(password) - 4, 0) + password[-4:]) if password else "",
            "last_sync_at": config["last_sync_at"],
        }

    # ---------- DAV ----------
    def _calendar(self, config: dict[str, Any]):
        if not config["apple_id"] or not config["password"]:
            raise ICloudError("请先填写 Apple ID 与 App 专用密码", status_code=422)
        try:
            import caldav  # 延迟导入，避免未安装时影响其他功能
        except ImportError as error:  # pragma: no cover
            raise ICloudError("缺少 caldav 依赖，请先安装", status_code=503) from error

        try:
            client = caldav.DAVClient(
                url=DAV_URL,
                username=config["apple_id"],
                password=config["password"],
            )
            principal = client.principal()
            calendars = principal.calendars()
        except Exception as error:  # caldav 抛出的异常类型不统一
            raise ICloudError(f"无法连接 iCloud 日历：{error}", status_code=502) from error

        for calendar in calendars:
            try:
                if calendar.name == config["calendar_name"]:
                    return calendar
            except Exception:
                continue

        try:
            return principal.make_calendar(name=config["calendar_name"])
        except Exception as error:
            raise ICloudError(f"创建日历失败：{error}", status_code=502) from error

    def test(self) -> dict[str, Any]:
        config = self.load()
        calendar = self._calendar(config)
        try:
            name = calendar.name
        except Exception:
            name = config["calendar_name"]
        return {"ok": True, "calendar": name}

    def _deadlines(self) -> list[dict[str, Any]]:
        with db_connect(self.db_path) as connection:
            rows = connection.execute(
                """
                SELECT d.id, d.title, d.due_date, d.assignee, d.deadline_type,
                       c.name AS case_name
                FROM deadlines d JOIN cases c ON c.id = d.case_id
                WHERE d.is_completed = 0
                ORDER BY d.due_date
                """
            ).fetchall()
        return [dict(row) for row in rows]

    @staticmethod
    def _build_event(row: dict[str, Any]) -> tuple[str, str]:
        from icalendar import Calendar, Event

        due = date.fromisoformat(str(row["due_date"])[:10])
        uid = f"slp-deadline-{row['id']}@slp.local"

        calendar = Calendar()
        calendar.add("prodid", "-//SLP//Legal Workbench//CN")
        calendar.add("version", "2.0")

        event = Event()
        event.add("uid", uid)
        event.add("summary", str(row["title"]))
        event.add("dtstart", due)
        event.add("dtend", due + timedelta(days=1))
        description = [f"案件：{row['case_name']}"]
        if row.get("assignee"):
            description.append(f"负责人：{row['assignee']}")
        if row.get("deadline_type"):
            description.append(f"类型：{row['deadline_type']}")
        description.append(f"SLP 期限 ID：{row['id']}")
        event.add("description", "\n".join(description))
        event.add("transp", "TRANSPARENT")
        calendar.add_component(event)
        return uid, calendar.to_ical().decode("utf-8")

    def sync(self) -> dict[str, Any]:
        config = self.load()
        if not config["enabled"]:
            raise ICloudError("iCloud 同步未启用", status_code=422)

        calendar = self._calendar(config)
        synced = 0
        failed: list[str] = []

        for row in self._deadlines():
            uid, ical = self._build_event(row)
            try:
                existing = calendar.event_by_uid(uid)
            except Exception:
                existing = None

            try:
                if existing is not None:
                    existing.data = ical
                    existing.save()
                else:
                    calendar.save_event(ical)
                synced += 1
            except Exception:
                failed.append(uid)

        config["last_sync_at"] = utc_now()
        self.save(config)

        return {
            "synced": synced,
            "failed": failed,
            "calendar": config["calendar_name"],
            "last_sync_at": config["last_sync_at"],
        }
