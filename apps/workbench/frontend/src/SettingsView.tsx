/** 设置页：分组卡片 + 图标 + 真实版本信息 */

import { useEffect, useState } from 'react';
import { api } from './api';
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
  servicesCheckedAt?: string | null;
  checkingHealth: boolean;
  onRecheck: () => void;
  onCheckUpdate: () => void;
  notice: string;
  error: string;
  onDismiss: () => void;
}

const SECTIONS = [
  { id: 'services', icon: '🔌', title: '服务状态', desc: '本地检索与模型服务的连通性' },
  { id: 'update', icon: '🔄', title: '软件更新', desc: '检查并安装新版本' },
  { id: 'data', icon: '💾', title: '数据与备份', desc: '本地数据目录与备份策略' },
  { id: 'about', icon: 'ℹ️', title: '关于', desc: '版本与构建信息' },
] as const;

export default function SettingsView({
  services,
  checkingHealth,
  onRecheck,
  onCheckUpdate,
  notice,
  error,
  onDismiss,
}: Props) {
  const [version, setVersion] = useState('');
  const [metaError, setMetaError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const meta = await api.getMeta();
        if (!cancelled) setVersion(meta.version);
      } catch {
        if (!cancelled) setMetaError('版本信息读取失败');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const healthy = services.filter(item => item.status === 'healthy').length;

  return (
    <div className="settings-page">
      <header className="settings-page-head">
        <h1>设置</h1>
        <p>服务连通性、版本更新与本地数据管理</p>
      </header>

      {(notice || error) && (
        <div className={`settings-banner ${error ? 'error' : 'success'}`}>
          <span>{error || notice}</span>
          <button type="button" onClick={onDismiss} aria-label="关闭提示">×</button>
        </div>
      )}

      <section className="settings-card">
        <div className="settings-card-head">
          <span className="settings-card-icon" aria-hidden="true">{SECTIONS[0].icon}</span>
          <div className="settings-card-heading">
            <h2>{SECTIONS[0].title}</h2>
            <p>{SECTIONS[0].desc}</p>
          </div>
          <span className={`settings-pill ${healthy === services.length && services.length > 0 ? 'ok' : 'warn'}`}>
            {services.length > 0 ? `${healthy}/${services.length} 正常` : '未检查'}
          </span>
        </div>

        <ul className="service-list">
          {services.length === 0 && <li className="settings-empty">暂无服务信息</li>}
          {services.map(service => (
            <li className="service-row" key={service.name}>
              <span className={`service-dot ${service.status === 'healthy' ? 'ok' : 'bad'}`} />
              <div className="service-row-main">
                <div className="service-row-title">
                  {service.label}
                  <code className="service-row-name">{service.name}</code>
                </div>
                <div className="service-row-detail" title={service.detail}>{service.detail}</div>
              </div>
              <span className="service-row-latency">{service.latency_ms} ms</span>
              <span className={`service-row-status ${service.status === 'healthy' ? 'ok' : 'bad'}`}>
                {service.status === 'healthy' ? '正常' : '不可用'}
              </span>
            </li>
          ))}
        </ul>

        <div className="settings-card-actions">
          <button className="btn-secondary" type="button" onClick={onRecheck} disabled={checkingHealth}>
            {checkingHealth ? '正在检查…' : '重新检查'}
          </button>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <span className="settings-card-icon" aria-hidden="true">{SECTIONS[1].icon}</span>
          <div className="settings-card-heading">
            <h2>{SECTIONS[1].title}</h2>
            <p>{SECTIONS[1].desc}</p>
          </div>
        </div>

        <div className="settings-kv">
          <span>当前版本</span>
          <strong>{version ? `v${version}` : metaError || '读取中…'}</strong>
        </div>

        <div className="settings-card-actions">
          <button className="btn-primary" type="button" onClick={onCheckUpdate}>
            检查更新
          </button>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <span className="settings-card-icon" aria-hidden="true">{SECTIONS[2].icon}</span>
          <div className="settings-card-heading">
            <h2>{SECTIONS[2].title}</h2>
            <p>{SECTIONS[2].desc}</p>
          </div>
          <span className="settings-pill muted">即将上线</span>
        </div>

        <div className="settings-kv">
          <span>数据目录</span>
          <code>~/.slp-workbench</code>
        </div>
        <p className="settings-hint">
          数据全部保存在本机。备份与恢复尚未接入界面；当前请手动复制上述目录。
        </p>

        <div className="settings-card-actions">
          <button className="btn-secondary" type="button" disabled>备份数据</button>
          <button className="btn-secondary" type="button" disabled>恢复数据</button>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <span className="settings-card-icon" aria-hidden="true">{SECTIONS[3].icon}</span>
          <div className="settings-card-heading">
            <h2>{SECTIONS[3].title}</h2>
            <p>{SECTIONS[3].desc}</p>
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
  );
}
