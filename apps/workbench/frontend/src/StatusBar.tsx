/** 窗口底部状态栏：连接状态 / 服务指示灯 / 检查更新 */

import { useState } from 'react';
import type { ServiceHealth } from './types';
import { isTauri, loadConnection } from './connection';
import { IconGlobe, IconPlug, IconRefresh, IconUpgrade } from './icons';
import './StatusBar.css';

interface Props {
  services: ServiceHealth[];
  checkingHealth: boolean;
  connected: boolean;
  updateAvailable: boolean;
  onOpenSettings: () => void;
  onRecheck: () => void;
  onCheckUpdate: () => Promise<void> | void;
}

export default function StatusBar({
  services,
  checkingHealth,
  connected,
  updateAvailable,
  onOpenSettings,
  onRecheck,
  onCheckUpdate,
}: Props) {
  const [updating, setUpdating] = useState(false);

  const config = loadConnection();
  const remote = isTauri() && config.mode === 'remote';
  const base = remote ? config.remoteBase || '未配置远程地址' : '127.0.0.1:8780';
  const state = checkingHealth ? 'pending' : connected ? 'ok' : 'bad';
  const stateText = checkingHealth ? '检测中' : connected ? '已连接' : '未连接';

  const handleUpdate = async () => {
    if (updating) return;
    setUpdating(true);
    try {
      await onCheckUpdate();
    } finally {
      setUpdating(false);
    }
  };

  return (
    <footer className="statusbar" aria-label="状态栏">
      <div className="statusbar-left">
        <button
          type="button"
          className="statusbar-conn"
          onClick={onOpenSettings}
          title={`${remote ? '远程后端' : '本机后端'}：${base} · ${stateText}\n点击前往连接设置`}
        >
          <span className="statusbar-conn-icon" aria-hidden="true">
            {remote ? <IconGlobe size={13} /> : <IconPlug size={13} />}
          </span>
          <span className={`statusbar-dot ${state}`} aria-hidden="true" />
          <span className="statusbar-conn-text">
            {remote ? '远程' : '本机'} · {stateText}
          </span>
        </button>
      </div>

      <button
        type="button"
        className={`statusbar-center ${checkingHealth ? 'checking' : ''}`}
        aria-label="重新检查服务状态"
        title="点击重新检查服务状态"
        onClick={onRecheck}
        disabled={checkingHealth}
      >
        {services.length === 0 ? (
          <span className="statusbar-empty">{checkingHealth ? '服务检查中…' : '服务状态未知'}</span>
        ) : (
          services.map(service => (
            <span
              key={service.name}
              className={`statusbar-service ${service.status === 'healthy' ? 'ok' : 'bad'}`}
              title={`${service.label}（${service.name}）· ${
                service.status === 'healthy' ? '正常' : '不可用'
              } · ${service.latency_ms} ms\n${service.detail}`}
            >
              <span className="statusbar-dot" aria-hidden="true" />
              <span className="statusbar-service-label">{service.label}</span>
            </span>
          ))
        )}
      </button>

      <div className="statusbar-right">
        <button
          type="button"
          className={`statusbar-update ${updating ? 'busy' : ''} ${updateAvailable ? 'has-update' : ''}`}
          onClick={() => void handleUpdate()}
          disabled={updating}
          title={updateAvailable ? '发现新版本，点击更新' : '检查更新'}
          aria-label="检查更新"
        >
          {updating ? (
            <span className="statusbar-spinner" aria-hidden="true" />
          ) : updateAvailable ? (
            <IconUpgrade size={14} />
          ) : (
            <IconRefresh size={14} />
          )}
        </button>
      </div>
    </footer>
  );
}
