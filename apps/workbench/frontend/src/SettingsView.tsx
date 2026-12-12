/** 设置页：服务状态一行四列；服务连接；数据与备份、关于各一项 */

import { useEffect, useState } from 'react';
import { api } from './api';
import ConnectionSettingsCard from './ConnectionSettingsCard';
import StorageSettingsCard from './StorageSettingsCard';
import { IconPlug, IconRefresh, IconUpgrade, IconInfo, IconGear } from './icons';
import './SettingsView.css';

interface ServiceInfo {
  name: string;
  label: string;
  status: string;
  detail: string;
  latency_ms: number;
}

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'installing'
  | 'latest'
  | 'error';

export interface UpdateStatus {
  phase: UpdatePhase;
  version: string;
  received: number;
  total: number;
  message: string;
}

interface Props {
  services: ServiceInfo[];
  onNotify: (message: string, isError?: boolean) => void;
  checkingHealth: boolean;
  onRecheck: () => void;
  onCheckUpdate: () => Promise<void> | void;
  onInstallUpdate: () => Promise<void> | void;
  updateStatus: UpdateStatus;
  availableVersion: string;
  updateAvailable: boolean;
  notice: string;
  error: string;
  onDismiss: () => void;
}

function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatReleaseDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

export default function SettingsView({
  services,
  onNotify,
  checkingHealth,
  onRecheck,
  onCheckUpdate,
  onInstallUpdate,
  updateStatus,
  availableVersion,
  updateAvailable,
  notice,
  error,
  onDismiss,
}: Props) {
  const [version, setVersion] = useState('');
  const [releasedAt, setReleasedAt] = useState('');
  const [metaError, setMetaError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const meta = await api.getMeta();
        if (!cancelled) {
          setVersion(meta.version);
          setReleasedAt(meta.released_at ?? '');
        }
      } catch {
        if (!cancelled) setMetaError('版本读取失败');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const healthy = services.filter(item => item.status === 'healthy').length;
  const allHealthy = services.length > 0 && healthy === services.length;

  const busy =
    updateStatus.phase === 'checking' ||
    updateStatus.phase === 'downloading' ||
    updateStatus.phase === 'installing' ||
    updateStatus.phase === 'ready';
  const progress =
    updateStatus.total > 0
      ? Math.min(100, Math.round((updateStatus.received / updateStatus.total) * 100))
      : null;

  const renderUpdateStatus = () => {
    switch (updateStatus.phase) {
      case 'checking':
        return <div className="settings-update-line">正在检查更新…</div>;
      case 'downloading':
        return (
          <>
            <div className="settings-update-line">
              <span>正在下载 v{updateStatus.version}…</span>
              <span className="settings-update-pct">
                {progress !== null ? `${progress}%` : formatBytes(updateStatus.received)}
              </span>
            </div>
            <div className={`settings-progress ${progress === null ? 'indeterminate' : ''}`}>
              <span style={progress !== null ? { width: `${progress}%` } : undefined} />
            </div>
            <div className="settings-update-meta">
              {updateStatus.total > 0
                ? `${formatBytes(updateStatus.received)} / ${formatBytes(updateStatus.total)}`
                : '正在获取下载大小…'}
            </div>
          </>
        );
      case 'ready':
        return (
          <>
            <div className="settings-update-line">
              <span>新版本 v{updateStatus.version} 已下载</span>
            </div>
            <p className="settings-update-note">安装完成后应用将自动重启。</p>
            <div className="settings-update-actions">
              <button className="btn-primary" type="button" onClick={() => void onInstallUpdate()}>
                安装并重启
              </button>
            </div>
          </>
        );
      case 'installing':
        return (
          <>
            <div className="settings-update-line">正在安装更新…</div>
            <div className="settings-progress indeterminate">
              <span />
            </div>
            <p className="settings-update-note">应用即将自动重启。</p>
          </>
        );
      case 'latest':
        return (
          <div className="settings-update-line">
            <span>当前已是最新版本</span>
            <span className="settings-update-badge">已是最新</span>
          </div>
        );
      case 'error':
        return <div className="settings-update-line">{updateStatus.message || '检查更新失败'}</div>;
      default:
        return availableVersion ? (
          <div className="settings-update-line">
            可更新至 v{availableVersion}，点击版本号后的刷新图标下载
          </div>
        ) : null;
    }
  };

  return (
    <div className="settings-page">
      <header className="settings-page-head">
        <h1 className="page-heading">
          <IconGear size={20} />
          设置
        </h1>
        <p>服务连通性、服务连接、版本更新与本地数据管理</p>
      </header>

      {(notice || error) && (
        <div className={`settings-banner ${error ? 'error' : 'success'}`}>
          <span>{error || notice}</span>
          <button type="button" onClick={onDismiss} aria-label="关闭提示">×</button>
        </div>
      )}

      {/* 服务状态：一行四列 */}
      <section className="settings-card settings-card-services">
        <div className="settings-card-head">
          <span className="settings-card-icon" aria-hidden="true">
            <IconPlug size={18} />
          </span>
          <div className="settings-card-heading">
            <h2>服务状态</h2>
            <p>本地检索与模型服务的连通性</p>
          </div>
          <span className={`settings-pill ${allHealthy ? 'ok' : 'warn'}`}>
            {services.length > 0 ? `${healthy}/${services.length} 正常` : '未检查'}
          </span>
          <button
            className="settings-link"
            type="button"
            onClick={onRecheck}
            disabled={checkingHealth}
          >
            {checkingHealth ? '检查中…' : '重新检查'}
          </button>
        </div>

        <div className="service-row-grid">
          {services.length === 0 && <div className="settings-empty">暂无服务信息</div>}
          {services.map(service => (
            <div className="service-tile" key={service.name} title={service.detail}>
              <div className="service-tile-top">
                <span className={`service-dot ${service.status === 'healthy' ? 'ok' : 'bad'}`} />
                <span className="service-tile-name">{service.label}</span>
              </div>
              <div className="service-tile-code">{service.name}</div>
              <div className="service-tile-foot">
                <span className="service-tile-latency">{service.latency_ms} ms</span>
                <span className={`service-tile-status ${service.status === 'healthy' ? 'ok' : 'bad'}`}>
                  {service.status === 'healthy' ? '正常' : '不可用'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <ConnectionSettingsCard />

      {/* 数据与备份、关于（含软件更新） */}
      <div className="settings-row">
        <StorageSettingsCard />

        <section className="settings-card settings-card-about">
          <div className="settings-card-head">
            <span className="settings-card-icon" aria-hidden="true">
              <IconInfo size={18} />
            </span>
            <div className="settings-card-heading">
              <h2>关于</h2>
            </div>
          </div>

          <div className="settings-kv">
            <span>应用版本</span>
            <div className="settings-version-value">
              <strong>{version ? `v${version}` : metaError || '读取中…'}</strong>
              <button
                className={`settings-update-btn ${busy ? 'busy' : ''} ${updateAvailable ? 'has-update' : ''}`}
                type="button"
                onClick={() => void onCheckUpdate()}
                disabled={busy}
                title={updateAvailable ? '发现新版本，点击更新' : '检查更新'}
                aria-label="检查软件更新"
              >
                {updateStatus.phase === 'checking' ||
                updateStatus.phase === 'downloading' ||
                updateStatus.phase === 'installing' ? (
                  <span className="settings-spinner" aria-hidden="true" />
                ) : updateAvailable ? (
                  <IconUpgrade size={14} />
                ) : (
                  <IconRefresh size={14} />
                )}
              </button>
            </div>
          </div>
          <div className="settings-kv">
            <span>发布日期</span>
            <strong>{releasedAt ? formatReleaseDate(releasedAt) : '—'}</strong>
          </div>

          {(updateStatus.phase !== 'idle' || availableVersion) && (
            <div className={`settings-update-box ${updateStatus.phase}`} role="status" aria-live="polite">
              {renderUpdateStatus()}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
