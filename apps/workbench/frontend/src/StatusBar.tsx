/** 窗口底部状态栏：连接状态 / 服务指示灯 / 主题切换 */

import { useEffect, useRef, useState } from 'react';
import type { ServiceHealth } from './types';
import { isTauri, activeConnection } from './connection';
import { useThemeMode, type ThemeMode } from './hooks/useThemeMode';
import { IconGlobe, IconMonitor, IconMoon, IconPlug, IconSun } from './icons';
import './StatusBar.css';

interface Props {
  services: ServiceHealth[];
  checkingHealth: boolean;
  connected: boolean;
  onOpenSettings: () => void;
  onRecheck: () => void;
}

const THEME_OPTIONS: Array<{
  mode: ThemeMode;
  label: string;
  hint: string;
}> = [
  { mode: 'light', label: '亮色', hint: '始终使用浅色界面' },
  { mode: 'dark', label: '暗色', hint: '始终使用深色界面' },
  { mode: 'system', label: '系统', hint: '自动跟随系统切换' },
];

function ThemeIcon({ mode, size = 14 }: { mode: ThemeMode; size?: number }) {
  if (mode === 'light') return <IconSun size={size} />;
  if (mode === 'dark') return <IconMoon size={size} />;
  return <IconMonitor size={size} />;
}

export default function StatusBar({
  services,
  checkingHealth,
  connected,
  onOpenSettings,
  onRecheck,
}: Props) {
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const { mode, setMode } = useThemeMode();

  const config = activeConnection();
  const remote = isTauri() && config.mode === 'remote';
  const base = remote ? config.remoteBase || '未配置远程地址' : '127.0.0.1:8780';
  const healthy = services.filter(item => item.status === 'healthy').length;
  const state = checkingHealth ? 'pending' : connected ? 'ok' : 'bad';
  const stateText = checkingHealth ? '检测中' : connected ? '已连接' : '未连接';
  const activeThemeLabel =
    THEME_OPTIONS.find(option => option.mode === mode)?.label ?? '系统';

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(event.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setThemeMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [themeMenuOpen]);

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
            {remote ? '远程' : '本机'} · {stateText}{connected && services.length > 0 ? ' · ' + healthy + '/' + services.length : ''}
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

      <div className="statusbar-right" ref={themeMenuRef}>
        <button
          type="button"
          className={`statusbar-theme ${themeMenuOpen ? 'open' : ''}`}
          onClick={() => setThemeMenuOpen(open => !open)}
          aria-label={`切换界面主题，当前：${activeThemeLabel}`}
          aria-haspopup="menu"
          aria-expanded={themeMenuOpen}
          title={`界面主题：${activeThemeLabel}（点击切换）`}
        >
          <ThemeIcon mode={mode} />
        </button>
        {themeMenuOpen && (
          <div className="statusbar-theme-menu" role="menu" aria-label="界面主题">
            {THEME_OPTIONS.map(option => (
              <button
                key={option.mode}
                type="button"
                role="menuitemradio"
                aria-checked={mode === option.mode}
                className={`statusbar-theme-option ${mode === option.mode ? 'active' : ''}`}
                onClick={() => {
                  setMode(option.mode);
                  setThemeMenuOpen(false);
                }}
              >
                <span className="statusbar-theme-option-icon" aria-hidden="true">
                  <ThemeIcon mode={option.mode} size={15} />
                </span>
                <span className="statusbar-theme-option-text">
                  <strong>{option.label}</strong>
                  <small>{option.hint}</small>
                </span>
                {mode === option.mode && (
                  <span className="statusbar-theme-check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </footer>
  );
}
