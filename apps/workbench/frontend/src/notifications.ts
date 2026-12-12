import { isTauri } from './connection';

/**
 * 桌面端系统通知；浏览器预览 / 未授权时静默返回 false。
 * 只由用户主动触发的动作调用，避免启动时弹窗骚扰。
 */
export async function notifySystem(title: string, body: string): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const {
      isPermissionGranted,
      requestPermission,
      sendNotification,
    } = await import('@tauri-apps/plugin-notification');
    let granted = await isPermissionGranted();
    if (!granted) {
      granted = (await requestPermission()) === 'granted';
    }
    if (!granted) return false;
    sendNotification({ title, body });
    return true;
  } catch {
    return false;
  }
}
