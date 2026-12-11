/** 设置页：服务状态一行四列，其余三项一行；图标即可触发检查更新 */

import { useEffect, useState } from 'react';
import { api } from './api';
import ModelSettingsCard from './ModelSettingsCard';
import ICloudCard from './ICloudCard';
import { IconPlug, IconRefresh, IconDrive, IconInfo, IconGear } from './icons';
import './SettingsView.css';

interface ServiceInfo {
  name: string;
  label: string;
  status: string;
  detail: string;
  latency_ms: number;
}

interface Props {
  services: ServiceInfo[];
  onNotify: (message: string, isError?: boolean) => void;
  checkingHealth: boolean;
  onRecheck: () => void;
  onCheckUpdate: () => Promise<void> | void;
  notice: string;
  error: string;
  onDismiss: () => void;
}

export default function SettingsView({
  services,
  onNotify,
  checkingHealth,
  onRecheck,
  onCheckUpdate,
  notice,
  error,
  onDismiss,
}: Props) {
  const [version, setVersion] = useState('');
  const [metaError, setMetaError] = useState('');
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const meta = await api.getMeta();
        if (!cancelled) setVersion(meta.version);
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

  const handleUpdateClick = async () => {
    if (updating) return;
    setUpdating(true);
    try {
      await onCheckUpdate();
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="settings-page">
      <header className="settings-page-head">
        <h1 className="page-heading">
          <IconGear size={20} />
          设置
        </h1>
        <p>服务连通性、版本更新与本地数据管理</p>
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

      {/* 其余三项：一行三列 */}
      <div className="settings-row">
        <section className="settings-card settings-card-update">
          <div className="settings-card-head">
            <button
              className={`settings-card-icon as-button ${updating ? 'busy' : ''}`}
              type="button"
              onClick={() => void handleUpdateClick()}
              disabled={updating}
              title="点击检查更新"
              aria-label="检查更新"
            >
              {updating ? <span className="settings-spinner" aria-hidden="true" /> : <IconRefresh size={18} />}
            </button>
            <div className="settings-card-heading">
              <h2>软件更新</h2>
              <p>点击图标检查新版本</p>
            </div>
          </div>

          <div className="settings-kv">
            <span>当前版本</span>
            <strong>{version ? `v${version}` : metaError || '读取中…'}</strong>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <span className="settings-card-icon" aria-hidden="true">
              <IconDrive size={18} />
            </span>
            <div className="settings-card-heading">
              <h2>数据与备份</h2>
              <p>本地数据目录</p>
            </div>
          </div>

          <div className="settings-kv">
            <span>数据目录</span>
            <code>~/.slp-workbench</code>
          </div>
          <p className="settings-hint">
            数据全部保存在本机。备份与恢复尚未接入界面，当前请手动复制该目录。
          </p>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <span className="settings-card-icon" aria-hidden="true">
              <IconInfo size={18} />
            </span>
            <div className="settings-card-heading">
              <h2>关于</h2>
              <p>版本与构建</p>
            </div>
          </div>

          <div className="settings-kv">
            <span>应用版本</span>
            <strong>{version ? `v${version}` : '—'}</strong>
          </div>
          <div className="settings-kv">
            <span>构建类型</span>
            <strong>本地开发版</strong>
          </div>
        </section>
      </div>

      <ModelSettingsCard onNotify={onNotify} />
      <ICloudCard onNotify={onNotify} />
    </div>
  );
}
