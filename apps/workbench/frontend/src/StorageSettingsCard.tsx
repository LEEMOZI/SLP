/** 设置页：数据目录、自动/手动备份与备份位置（本地 + 远程） */

import { useEffect, useState } from 'react';
import { confirm, open } from '@tauri-apps/plugin-dialog';
import { relaunch } from '@tauri-apps/plugin-process';
import { api } from './api';
import { isTauri } from './connection';
import { IconArchive, IconClock, IconDrive, IconFolder } from './icons';
import './SettingsView.css';

interface BackupSettings {
  local_dir: string;
  auto_enabled: boolean;
  remote_enabled: boolean;
  remote_kind: 'nas' | 'cloud' | 'other';
  remote_dir: string;
}

interface StorageSettings {
  data_dir: string;
  data_dir_next: string;
  env_override: boolean;
  backup: BackupSettings;
}

type Busy = 'data' | 'backup' | 'manual' | null;

function describeError(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function StorageSettingsCard() {
  const [settings, setSettings] = useState<StorageSettings | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [locationOpen, setLocationOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await api.getStorageSettings();
        if (!cancelled) setSettings(data);
      } catch (cause) {
        if (!cancelled) {
          setMessage({ text: `读取存储设置失败：${describeError(cause)}`, error: true });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!locationOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLocationOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [locationOpen]);

  const pickDirectory = async (defaultPath: string, title: string): Promise<string | null> => {
    if (!isTauri()) {
      setMessage({ text: '请在桌面应用中使用系统目录选择器', error: true });
      return null;
    }
    try {
      const picked = await open({ directory: true, multiple: false, title, defaultPath });
      return typeof picked === 'string' ? picked : null;
    } catch (cause) {
      setMessage({ text: `打开目录选择器失败：${describeError(cause)}`, error: true });
      return null;
    }
  };

  const changeDataDir = async () => {
    if (!settings || busy || settings.env_override) return;
    const picked = await pickDirectory(settings.data_dir, '选择数据目录');
    if (!picked) return;

    const accepted = isTauri()
      ? await confirm('将把当前数据复制到新目录，并在重启应用后使用；原目录会保留。是否继续？', {
          title: '更改数据目录',
          kind: 'warning',
          okLabel: '迁移并重启',
          cancelLabel: '取消',
        })
      : window.confirm('将把当前数据复制到新目录，并在重启应用后使用；原目录会保留。是否继续？');
    if (!accepted) return;

    setBusy('data');
    setMessage(null);
    try {
      const result = await api.changeStorageDataDir(picked);
      setSettings(current =>
        current
          ? { ...current, data_dir: result.data_dir, data_dir_next: result.data_dir }
          : current,
      );
      if (!result.restart_required) {
        setMessage({ text: '数据目录未变化', error: false });
        return;
      }
      setMessage({
        text: result.copied ? '数据已迁移，正在重启应用…' : '已切换数据目录，正在重启应用…',
        error: false,
      });
      try {
        await relaunch();
      } catch {
        setMessage({ text: '数据已迁移，请手动重启应用生效', error: false });
      }
    } catch (cause) {
      setMessage({ text: `更改数据目录失败：${describeError(cause)}`, error: true });
    } finally {
      setBusy(null);
    }
  };

  const saveBackup = async (patch: Partial<BackupSettings>) => {
    if (!settings || busy) return;
    const next = { ...settings.backup, ...patch };
    setBusy('backup');
    setMessage(null);
    try {
      const result = await api.saveStorageBackup(next);
      setSettings(current => (current ? { ...current, backup: result.backup } : current));
      setMessage({ text: '备份设置已保存', error: false });
    } catch (cause) {
      setMessage({ text: `保存备份设置失败：${describeError(cause)}`, error: true });
    } finally {
      setBusy(null);
    }
  };

  const toggleAutoBackup = async () => {
    if (!settings) return;
    await saveBackup({ auto_enabled: !settings.backup.auto_enabled });
  };

  const runManualBackup = async () => {
    if (!settings || busy) return;
    setBusy('manual');
    setMessage(null);
    try {
      const result = await api.createStorageBackup();
      setMessage({
        text: `备份完成：${result.name}（${formatBytes(result.size_bytes)}）${
          result.remote
            ? '，已复制到远程位置'
            : result.remote_error
              ? `；${result.remote_error}`
              : ''
        }`,
        error: false,
      });
    } catch (cause) {
      setMessage({ text: `手动备份失败：${describeError(cause)}`, error: true });
    } finally {
      setBusy(null);
    }
  };

  const pickLocalBackupDir = async () => {
    if (!settings) return;
    const picked = await pickDirectory(settings.backup.local_dir, '选择本地备份目录');
    if (picked) await saveBackup({ local_dir: picked });
  };

  const toggleRemote = async (enabled: boolean) => {
    if (!settings) return;
    if (!enabled) {
      await saveBackup({ remote_enabled: false });
      return;
    }
    if (!settings.backup.remote_dir) {
      const picked = await pickDirectory(settings.backup.local_dir, '选择远程备份目录');
      if (!picked) return;
      await saveBackup({ remote_enabled: true, remote_dir: picked });
      return;
    }
    await saveBackup({ remote_enabled: true });
  };

  const pickRemoteDir = async () => {
    if (!settings) return;
    const picked = await pickDirectory(
      settings.backup.remote_dir || settings.backup.local_dir,
      '选择远程备份目录',
    );
    if (picked) await saveBackup({ remote_dir: picked, remote_enabled: true });
  };

  return (
    <section className="settings-card settings-card-storage">
      <div className="settings-card-head">
        <span className="settings-card-icon" aria-hidden="true">
          <IconDrive size={18} />
        </span>
        <div className="settings-card-heading">
          <h2>数据与备份</h2>
        </div>
        {busy && <span className="settings-spinner" aria-label="正在保存" />}
      </div>

      {!settings ? (
        <div className="settings-empty">{message?.error ? '读取存储设置失败' : '读取中…'}</div>
      ) : (
        <>
          <div className="settings-kv settings-storage-row">
            <span>数据目录</span>
            <div className="settings-storage-value">
              <code title={settings.data_dir}>{settings.data_dir}</code>
              <button
                className="settings-folder-btn"
                type="button"
                onClick={() => void changeDataDir()}
                disabled={settings.env_override || busy !== null}
                title={settings.env_override ? '数据目录由环境变量指定' : '选择数据目录'}
                aria-label="选择数据目录"
              >
                <IconFolder size={15} />
              </button>
            </div>
          </div>

          <div className="settings-backup-row">
            <span className="settings-backup-label">数据备份</span>
            <div className="settings-backup-actions" role="group" aria-label="数据备份操作">
              <button
                type="button"
                className={`settings-backup-action ${settings.backup.auto_enabled ? 'active' : ''}`}
                onClick={() => void toggleAutoBackup()}
                aria-pressed={settings.backup.auto_enabled}
                disabled={busy !== null}
                title="每天自动备份一次"
              >
                <IconClock size={14} />
                自动备份
                <span className="settings-backup-state">
                  {settings.backup.auto_enabled ? '开' : '关'}
                </span>
              </button>
              <button
                type="button"
                className="settings-backup-action"
                onClick={() => void runManualBackup()}
                disabled={busy !== null}
              >
                {busy === 'manual' ? (
                  <span className="settings-spinner" aria-hidden="true" />
                ) : (
                  <IconArchive size={14} />
                )}
                手动备份
              </button>
              <button
                type="button"
                className="settings-backup-action"
                onClick={() => setLocationOpen(true)}
                disabled={busy !== null}
              >
                <IconFolder size={14} />
                备份位置
              </button>
            </div>
          </div>

          {settings.data_dir_next !== settings.data_dir && (
            <p className="settings-storage-status">
              数据目录将在重启后切换为 {settings.data_dir_next}
            </p>
          )}
          {settings.env_override && (
            <p className="settings-storage-status">当前数据目录由环境变量指定，界面修改不会生效。</p>
          )}
        </>
      )}
      {message && (
        <p className={`settings-storage-status ${message.error ? 'bad' : 'ok'}`}>{message.text}</p>
      )}

      {locationOpen && settings && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !busy) setLocationOpen(false);
          }}
        >
          <section
            className="dialog storage-location-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="backup-location-title"
          >
            <div className="dialog-heading">
              <div>
                <span className="eyebrow">BACKUP DESTINATION</span>
                <h2 id="backup-location-title">备份位置</h2>
              </div>
              <button
                className="icon-button"
                type="button"
                onClick={() => setLocationOpen(false)}
                disabled={busy !== null}
                aria-label="关闭"
              >
                ×
              </button>
            </div>

            <div className="storage-location-body">
              <div className="settings-kv settings-storage-row">
                <span>本地备份目录</span>
                <div className="settings-storage-value">
                  <code title={settings.backup.local_dir}>{settings.backup.local_dir}</code>
                  <button
                    className="settings-folder-btn"
                    type="button"
                    onClick={() => void pickLocalBackupDir()}
                    disabled={busy !== null}
                    title="选择本地备份目录"
                    aria-label="选择本地备份目录"
                  >
                    <IconFolder size={15} />
                  </button>
                </div>
              </div>

              <label className="settings-remote-toggle">
                <input
                  type="checkbox"
                  checked={settings.backup.remote_enabled}
                  onChange={event => void toggleRemote(event.target.checked)}
                  disabled={busy !== null}
                />
                <span>同时备份到远程设备</span>
              </label>

              {settings.backup.remote_enabled && (
                <div className="settings-remote-config">
                  <div className="settings-remote-row">
                    <span className="settings-remote-label">设备类型</span>
                    <select
                      className="settings-remote-select"
                      value={settings.backup.remote_kind}
                      onChange={event =>
                        void saveBackup({
                          remote_kind: event.target.value as BackupSettings['remote_kind'],
                        })
                      }
                      disabled={busy !== null}
                      aria-label="远程设备类型"
                    >
                      <option value="nas">NAS</option>
                      <option value="cloud">网盘</option>
                      <option value="other">其他</option>
                    </select>
                  </div>
                  <div className="settings-remote-row">
                    <span className="settings-remote-label">远程目录</span>
                    <div className="settings-storage-value">
                      <code title={settings.backup.remote_dir}>
                        {settings.backup.remote_dir || '未选择'}
                      </code>
                      <button
                        className="settings-folder-btn"
                        type="button"
                        onClick={() => void pickRemoteDir()}
                        disabled={busy !== null}
                        title="选择远程备份目录"
                        aria-label="选择远程备份目录"
                      >
                        <IconFolder size={15} />
                      </button>
                    </div>
                  </div>
                  <button
                    className="settings-link settings-remote-credentials"
                    type="button"
                    disabled
                  >
                    配置远程凭据（即将支持）
                  </button>
                </div>
              )}

              <p className="settings-hint">
                {settings.backup.remote_enabled
                  ? 'NAS 请先挂载到本机，网盘请选择同步文件夹；凭据与自动同步将在后续版本提供。'
                  : '本地备份始终保留；可开启 NAS / 网盘等远程备份。'}
              </p>
              {message && (
                <p className={`settings-storage-status ${message.error ? 'bad' : 'ok'}`}>
                  {message.text}
                </p>
              )}
            </div>

            <div className="dialog-actions">
              <button
                className="btn-primary"
                type="button"
                onClick={() => setLocationOpen(false)}
                disabled={busy !== null}
              >
                完成
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
