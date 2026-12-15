import { useCallback, useEffect, useRef, useState } from 'react';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { listen } from '@tauri-apps/api/event';
import { api } from '../api';
import { isTauri } from '../connection';
import type { UpdateStatus } from '../SettingsView';

export function useAppUpdater({
  onOpenSettings,
  onInboxUnreadCount,
}: {
  onOpenSettings: () => void;
  onInboxUnreadCount: (count: number) => void;
}) {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [availableVersion, setAvailableVersion] = useState('');
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({
    phase: 'idle',
    version: '',
    received: 0,
    total: 0,
    message: '',
  });
  const pendingUpdate = useRef<Update | null>(null);

  const notifyUpdateAvailable = useCallback(
    (update: Update) => {
      const date = update.date ? new Date(update.date) : null;
      const release =
        date && !Number.isNaN(date.getTime())
          ? `，发布时间 ${date.toLocaleString('zh-CN', { hour12: false })}`
          : '';
      void api
        .createInboxItem({
          kind: 'update',
          title: `发现新版本 v${update.version}`,
          body: `当前版本 v${update.currentVersion}，可更新至 v${update.version}${release}。请前往设置 → 关于查看。`,
          ref_type: 'update',
          ref_id: update.version,
          priority: 'normal',
        })
        .then(() => api.getInboxUnreadCount())
        .then(result => onInboxUnreadCount(result.count))
        .catch(() => undefined);
    },
    [onInboxUnreadCount],
  );

  const startUpdateCheck = useCallback(async () => {
    if (pendingUpdate.current) return;
    if (!isTauri()) {
      setUpdateStatus({
        phase: 'error',
        version: '',
        received: 0,
        total: 0,
        message: '浏览器预览不支持应用内更新，请在桌面应用中使用',
      });
      return;
    }
    setUpdateStatus({ phase: 'checking', version: '', received: 0, total: 0, message: '' });
    try {
      const update = await check();
      if (!update) {
        setUpdateAvailable(false);
        setAvailableVersion('');
        setUpdateStatus({ phase: 'latest', version: '', received: 0, total: 0, message: '' });
        return;
      }
      pendingUpdate.current = update;
      setUpdateAvailable(true);
      setAvailableVersion(update.version);
      notifyUpdateAvailable(update);
      setUpdateStatus({ phase: 'downloading', version: update.version, received: 0, total: 0, message: '' });

      let received = 0;
      let total = 0;
      await update.download(event => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
          setUpdateStatus(current => ({ ...current, total }));
        } else if (event.event === 'Progress') {
          received += event.data.chunkLength;
          setUpdateStatus(current => ({ ...current, received }));
        }
      });
      setUpdateStatus(current => ({
        ...current,
        phase: 'ready',
        received,
        total: total || current.total,
      }));
    } catch (cause) {
      await pendingUpdate.current?.close().catch(() => undefined);
      pendingUpdate.current = null;
      setUpdateStatus({
        phase: 'error',
        version: '',
        received: 0,
        total: 0,
        message: `检查更新失败：${cause instanceof Error ? cause.message : String(cause)}`,
      });
    }
  }, [notifyUpdateAvailable]);

  const installUpdate = useCallback(async () => {
    const update = pendingUpdate.current;
    if (!update) return;
    setUpdateStatus(current => ({ ...current, phase: 'installing' }));
    try {
      await update.install();
      await relaunch();
    } catch (cause) {
      pendingUpdate.current = null;
      setUpdateStatus({
        phase: 'error',
        version: update.version,
        received: 0,
        total: 0,
        message: `安装失败：${cause instanceof Error ? cause.message : String(cause)}`,
      });
    }
  }, []);

  const openUpdatePanel = useCallback(() => {
    onOpenSettings();
    void startUpdateCheck();
  }, [onOpenSettings, startUpdateCheck]);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    void listen('slp-check-update', () => {
      openUpdatePanel();
    }).then(fn => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [openUpdatePanel]);

  // 定时静默检查更新，供关于卡片与状态栏显示可更新提示
  const refreshUpdateAvailability = useCallback(async () => {
    if (!isTauri() || pendingUpdate.current) return;
    try {
      const update = await check();
      if (update) {
        setUpdateAvailable(true);
        setAvailableVersion(update.version);
        notifyUpdateAvailable(update);
        await update.close();
      } else {
        setUpdateAvailable(false);
        setAvailableVersion('');
      }
    } catch {
      // 忽略静默检查错误
    }
  }, [notifyUpdateAvailable]);

  useEffect(() => {
    if (!isTauri()) return;
    void refreshUpdateAvailability();
    const timer = window.setInterval(
      () => void refreshUpdateAvailability(),
      30 * 60 * 1000,
    );
    return () => window.clearInterval(timer);
  }, [refreshUpdateAvailability]);

  return {
    updateAvailable,
    availableVersion,
    updateStatus,
    startUpdateCheck,
    installUpdate,
    openUpdatePanel,
  };
}
