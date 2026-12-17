import React from 'react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';

import ConnectionGate from './ConnectionGate';
import { isTauri, saveConnection, setSessionToken } from './connection';
import { initializeTheme } from './hooks/useThemeMode';
import './styles.css';
import './theme.css';
import './theme-tokens.css';

async function bootstrap() {
  initializeTheme();
  if (isTauri()) {
    document.documentElement.classList.add('is-tauri');
    try {
      setSessionToken(await invoke<string>('local_session_token').catch(() => ''));
      const saved = await invoke<{ mode?: string; remoteBase?: string; token?: string } | null>(
        'read_connection_config',
      );
      if (saved?.mode === 'local') {
        saveConnection({ mode: 'local', remoteBase: saved.remoteBase || '', token: saved.token || '' });
      } else if (saved?.mode === 'remote' && saved.remoteBase?.trim() && saved.token?.trim()) {
        saveConnection({
          mode: 'remote',
          remoteBase: saved.remoteBase.trim(),
          token: saved.token.trim(),
        });
      }
    } catch {
      // 旧版桌面端没有该命令时保持 localStorage 配置
    }
  }
  const { default: App } = await import('./App');
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ConnectionGate>
        <App />
      </ConnectionGate>
    </StrictMode>,
  );
}

void bootstrap();
