/** H2 提醒：前端提醒服务 */

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { sendNotification, requestPermission } from "@tauri-apps/plugin-notification";
import { useEffect, useState } from "react";
import { Deadline } from "./types";

export interface ReminderState {
  unreadCount: number;
  reminders: Deadline[];
  lastCheckAt: string | null;
}

/**
 * 检查系统通知权限
 */
export async function checkNotificationPermission(): Promise<boolean> {
  const permission = await requestPermission();
  return permission === "granted";
}

/**
 * 发送系统通知
 */
export async function sendSystemNotification(title: string, body: string): Promise<boolean> {
  try {
    await sendNotification({
      title,
      body,
    });
    return true;
  } catch (error) {
    console.error("[Reminder] Failed to send notification:", error);
    return false;
  }
}

/**
 * 获取未读提醒数量
 */
export async function getUnreadRemindersCount(): Promise<number> {
  try {
    const count = await invoke<number>("plugin:reminders|get_unread_count");
    return count;
  } catch (error) {
    console.error("[Reminder] Failed to get unread count:", error);
    return 0;
  }
}

/**
 * 获取提醒列表
 */
export async function getReminders(): Promise<Deadline[]> {
  try {
    const reminders = await invoke<Deadline[]>("plugin:reminders|get_reminders");
    return reminders;
  } catch (error) {
    console.error("[Reminder] Failed to get reminders:", error);
    return [];
  }
}

/**
 * Hook: 使用提醒服务
 */
export function useReminderService() {
  const [state, setState] = useState<ReminderState>({
    unreadCount: 0,
    reminders: [],
    lastCheckAt: null,
  });

  useEffect(() => {
    // 初始化时获取未读数量
    getUnreadRemindersCount().then((count) => {
      setState((prev) => ({ ...prev, unreadCount: count }));
    });

    // 监听后端事件
    const unlisten = listen<Record<string, unknown>>("slp-reminders-changed", (event) => {
      const payload = event.payload;
      setState((prev) => ({
        ...prev,
        unreadCount: (payload.count as number) || 0,
      }));
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  return {
    unreadCount: state.unreadCount,
    reminders: state.reminders,
    refresh: async () => {
      const count = await getUnreadRemindersCount();
      const reminders = await getReminders();
      setState({ unreadCount: count, reminders, lastCheckAt: new Date().toISOString() });
    },
  };
}

/**
 * 检查并发送临期期限提醒（每小时调用一次）
 */
export async function checkRemindersAndNotify(): Promise<void> {
  try {
    await invoke("plugin:reminders|check_and_notify");
  } catch (error) {
    console.error("[Reminder] Failed to check reminders:", error);
  }
}

/**
 * 初始化提醒服务（应用启动时调用）
 */
export async function initReminderService(): Promise<void> {
  try {
    await invoke("plugin:reminders|init");
  } catch (error) {
    console.error("[Reminder] Failed to init reminder service:", error);
  }
}