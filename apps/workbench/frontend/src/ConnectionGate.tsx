/** 启动连接自检：连不上后端时给出可操作的连接设置，而不是白屏。 */

import { useEffect, useState, type ReactNode } from 'react';
import { apiBase, isTauri, loadConnection, persistConnection, probeConnection } from './connection';
import './ConnectionGate.css';

interface Props {
  children: ReactNode;
}

type Status = 'checking' | 'ready' | 'failed';

export default function ConnectionGate({ children }: Props) {
  const [status, setStatus] = useState<Status>('checking');
  const [message, setMessage] = useState('');
  const [config, setConfig] = useState(loadConnection());
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const error = await probeConnection(loadConnection());
      if (cancelled) return;
      if (error) {
        setMessage(error);
        setStatus('failed');
      } else {
        setStatus('ready');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleRetry() {
    setTesting(true);
    setStatus('checking');
    const error = await probeConnection(config);
    setTesting(false);
    if (error) {
      setMessage(error);
      setStatus('failed');
      return;
    }
    try {
      await persistConnection(config);
      window.location.reload();
    } catch {
      setMessage('无法保存连接配置，请检查本机存储权限');
      setStatus('failed');
    }
  }

  if (status === 'ready') {
    return <>{children}</>;
  }

  if (status === 'checking') {
    return (
      <div className="gate-screen">
        <div className="gate-card gate-card-checking">
          <div className="gate-spinner" aria-hidden="true" />
          <p>正在连接后端…</p>
          <small>{apiBase() || '本机'}</small>
        </div>
      </div>
    );
  }

  return (
    <div className="gate-screen">
      <section className="gate-card">
        <header className="gate-head">
          <span className="gate-badge">SLP</span>
          <h1>无法连接后端</h1>
          <p className="gate-error">{message}</p>
        </header>

        {!isTauri() && (
          <p className="gate-hint">
            当前在浏览器中运行，请确认本地后端已启动（默认 127.0.0.1:8780）。
          </p>
        )}

        {isTauri() && config.mode === 'local' && message.includes('令牌') && (
          <p className="gate-hint">
            若终端里还开着开发预览（start.sh），它会占用 8780 并启用内部令牌。请先退出开发服务，再点「测试并进入」；仍失败则 Cmd+Q 完全退出本应用后重新打开。
          </p>
        )}

        <div className="gate-modes">
          <label className={`gate-mode ${config.mode === 'local' ? 'active' : ''}`}>
            <input
              type="radio"
              checked={config.mode === 'local'}
              onChange={() => setConfig(prev => ({ ...prev, mode: 'local' }))}
            />
            <span>本机后端</span>
            <small>127.0.0.1:8780</small>
          </label>
          <label className={`gate-mode ${config.mode === 'remote' ? 'active' : ''}`}>
            <input
              type="radio"
              checked={config.mode === 'remote'}
              onChange={() => setConfig(prev => ({ ...prev, mode: 'remote' }))}
            />
            <span>远程后端</span>
            <small>Mac Studio · Tailscale</small>
          </label>
        </div>

        {config.mode === 'remote' && (
          <>
            <label className="gate-field">
              <span>后端地址</span>
              <input
                className="text-input"
                placeholder="http://studio.tailnet:8780"
                value={config.remoteBase}
                onChange={event => setConfig(prev => ({ ...prev, remoteBase: event.target.value, token: '' }))}
              />
            </label>
            <label className="gate-field">
              <span>访问令牌</span>
              <input
                className="text-input"
                type="password"
                placeholder="远程模式必填，与服务端 SLP_WORKBENCH_TOKEN 一致"
                value={config.token}
                onChange={event => setConfig(prev => ({ ...prev, token: event.target.value }))}
              />
            </label>
          </>
        )}

        <button
          className="btn-primary gate-submit"
          type="button"
          onClick={() => void handleRetry()}
          disabled={testing || (config.mode === 'remote' && (!config.remoteBase.trim() || !config.token.trim()))}
        >
          {testing ? '连接中…' : '测试并进入'}
        </button>
      </section>
    </div>
  );
}
