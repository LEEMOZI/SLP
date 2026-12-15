import { useEffect } from 'react';
import { api } from './api';
import { notifySystem } from './notifications';

const NOTIFIED_COUNT_KEY = 'slp-reminders-notified-count';
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

function readNotifiedCount(): number {
  const raw = window.localStorage.getItem(NOTIFIED_COUNT_KEY);
  if (raw === null) return 0;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function useReminderNotifications(
  enabled: boolean,
  onCountChange?: (count: number) => void,
): void {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const checkAndRefresh = async () => {
      try {
        await api.checkAndNotify();
      } catch {
        // 检查失败不阻塞后续计数刷新
      }
      try {
        const result = await api.getUnreadRemindersCount();
        if (cancelled) return;
        onCountChange?.(result.count);
        if (result.count > readNotifiedCount()) {
          void notifySystem('期限提醒', '您有新的期限提醒，请打开工作台查看');
          window.localStorage.setItem(NOTIFIED_COUNT_KEY, String(result.count));
        }
      } catch {
        // 提醒计数失败不阻塞其他操作
      }
    };

    void checkAndRefresh();
    const timer = window.setInterval(() => void checkAndRefresh(), CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled, onCountChange]);
}
