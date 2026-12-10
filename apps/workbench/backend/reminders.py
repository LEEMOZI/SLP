"""H2 提醒：临期期限检查服务"""

from __future__ import annotations

import threading
import time
from datetime import datetime, timedelta

from .database import get_connection


class ReminderService:
    """提醒服务：每小时检查临期期限并发送通知"""

    def __init__(self):
        self._running = False
        self._thread: threading.Thread | None = None
        self._last_check_date: str | None = None
        self._last_check_hour: int | None = None

    def start(self):
        """启动提醒服务（后台线程）"""
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(target=self._run_loop, daemon=True)
        self._thread.start()

    def stop(self):
        """停止提醒服务"""
        self._running = False
        if self._thread:
            self._thread.join(timeout=5)
            self._thread = None

    def _run_loop(self):
        """运行检查循环（每小时检查一次）"""
        while self._running:
            try:
                self._check_and_notify()
            except Exception as e:
                print(f"[Reminder] Check error: {e}")
            # 等待到下一小时（精确到整点）
            now = datetime.now()
            next_hour = (now + timedelta(hours=1)).replace(minute=0, second=0, microsecond=0)
            sleep_seconds = (next_hour - now).total_seconds()
            time.sleep(min(sleep_seconds, 3600))  # 最多等 1 小时

    def _check_and_notify(self):
        """检查并发送临期期限提醒"""
        today = datetime.now().date()
        today_str = today.isoformat()

        # 检查是否已在此日期检查过
        if self._last_check_date == today_str:
            return

        # 检查是否已在此小时检查过
        current_hour = now.hour
        if self._last_check_date == today_str and self._last_check_hour == current_hour:
            return

        # 获取所有未完成且未逾期的期限
        deadlines = self._get_deadlines_to_remind()

        for deadline in deadlines:
            due_date = datetime.fromisoformat(deadline["due_date"]).date()
            days_until_due = (due_date - today).days

            # T-30/T-7/T-1 天窗口
            if days_until_due in [30, 7, 1]:
                self._send_reminder(deadline, days_until_due)

        # 更新最后检查时间
        self._last_check_date = today_str
        self._last_check_hour = current_hour

    def _get_deadlines_to_remind(self) -> list[dict]:
        """获取需要提醒的期限列表"""
        with get_connection() as connection:
            rows = connection.execute(
                """
                SELECT * FROM deadlines 
                WHERE completed = 0 
                AND due_date >= date('now')
                ORDER BY due_date ASC
                """
            ).fetchall()
        return [dict(row) for row in rows]

    def _send_reminder(self, deadline: dict, days_until_due: int):
        """发送单个期限提醒"""
        # TODO: 调用 Tauri 通知 API
        # 这里先打印日志
        title = f"期限提醒：{deadline['title']}"
        message = f"距离截止还有 {days_until_due} 天"
        print(f"[Reminder] {title}: {message}")

        # TODO: 调用 tauri-plugin-notification 发送系统通知
        # self._notify_system(title, message)

        # TODO: 更新 Sidebar 徽标（通过事件总线）
        # self._emit_event("slp-reminders-changed", {"count": self._count_unread_reminders()})

    def _count_unread_reminders(self) -> int:
        """计算未读提醒数量"""
        with get_connection() as connection:
            row = connection.execute(
                """
                SELECT COUNT(*) as count FROM deadlines 
                WHERE completed = 0 
                AND due_date >= date('now')
                """
            ).fetchone()
        return row["count"] if row else 0


# 全局单例
reminder_service = ReminderService()
