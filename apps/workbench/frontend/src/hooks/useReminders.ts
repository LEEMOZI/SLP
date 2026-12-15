import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useReminderNotifications } from '../useReminderNotifications';

export function useReminders() {
  const [remindersCount, setRemindersCount] = useState<number>(0);

  const loadReminders = useCallback(async () => {
    try {
      const result = await api.getUnreadRemindersCount();
      setRemindersCount(result.count);
    } catch {
      // 提醒计数失败不阻塞其他操作
    }
  }, []);

  useEffect(() => {
    void loadReminders();
  }, [loadReminders]);

  useReminderNotifications(true, setRemindersCount);

  return { remindersCount, setRemindersCount };
}
