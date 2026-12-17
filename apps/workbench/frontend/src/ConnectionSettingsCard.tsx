/** 设置页连接配置：文件夹式选项卡 + 两行紧凑参数 */

import { useEffect, useRef, useState } from 'react';
import {
  inspectConnection,
  isTauri,
  loadConnection,
  persistConnection,
  type ConnectionConfig,
  type ConnectionInfo,
  type ConnectionMode,
} from './connection';
import { IconActivity, IconCheck, IconGlobe, IconPen } from './icons';

type Result = { ok: boolean; message: string };

const NORMAL_LATENCY_MS = 1000;

function displayHostPort(raw: string): string {
  if (!raw.trim()) return '未配置';
  try {
    const url = new URL(raw.includes('://') ? raw : `http://${raw}`);
    const port = url.port || (url.protocol === 'https:' ? '443' : '80');
    return `${url.hostname}:${port}`;
  } catch {
    return raw.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  }
}

function hostLabel(raw: string): string {
  if (!raw.trim()) return '未配置';
  try {
    const url = new URL(raw.includes('://') ? raw : `http://${raw}`);
    return url.hostname || '未配置';
  } catch {
    return raw.replace(/^https?:\/\//, '').replace(/[/:].*$/, '') || '未配置';
  }
}

export default function ConnectionSettingsCard() {
  const [config, setConfig] = useState(loadConnection());
  const [testing, setTesting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [tested, setTested] = useState(false);
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [localInfo, setLocalInfo] = useState<ConnectionInfo | null>(null);
  const [remoteInfo, setRemoteInfo] = useState<ConnectionInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState<ConnectionMode | null>(null);
  const revision = useRef(0);
  const packaged = isTauri();

  const patch = (changes: Partial<typeof config>) => {
    if (applying) return;
    revision.current++;
    setInfoLoading(null);
    setConfig(current => ({ ...current, ...changes }));
    setTested(false);
    setResult(null);
    if ('remoteBase' in changes || 'token' in changes) {
      setRemoteInfo(null);
    }
  };

  const canConnect =
    config.mode === 'local' ||
    (config.remoteBase.trim() !== '' && (config.token.trim() !== '' || !packaged));

  async function refreshInfo(target: ConnectionMode, targetConfig: ConnectionConfig) {
    if (target === 'remote' && !targetConfig.remoteBase.trim()) {
      setRemoteInfo(null);
      return;
    }
    setInfoLoading(target);
    const snapshot = revision.current;
    const info = await inspectConnection(targetConfig);
    if (snapshot !== revision.current) return;
    if (target === 'local') setLocalInfo(info);
    else setRemoteInfo(info);
    setInfoLoading(null);
  }

  useEffect(() => {
    void refreshInfo('local', { ...config, mode: 'local' });
    if (config.mode === 'remote' && config.remoteBase.trim()) {
      void refreshInfo('remote', config);
    }
    // 仅在首次挂载时探测
  }, []);

  useEffect(() => {
    if (
      config.mode === 'remote' &&
      packaged &&
      config.remoteBase.trim() &&
      config.token.trim() &&
      !remoteInfo &&
      infoLoading !== 'remote'
    ) {
      void refreshInfo('remote', config);
    }
    // 切换到远程时按需探测一次
  }, [config.mode]);

  async function test() {
    if (!canConnect) return;
    setTesting(true);
    setResult(null);
    const snapshot = ++revision.current;
    setInfoLoading(null);
    setTested(false);
    const info = await inspectConnection(config);
    if (snapshot !== revision.current) {
      setTesting(false);
      return;
    }
    setTested(info.ok);
    setResult({
      ok: info.ok,
      message: info.ok ? '连接测试成功，可以点击应用' : info.message,
    });
    if (config.mode === 'local') setLocalInfo(info);
    else setRemoteInfo(info);
    setTesting(false);
  }

  async function apply() {
    if (!tested) return;
    setApplying(true);
    try {
      await persistConnection(config);
    } catch {
      setApplying(false);
      setResult({ ok: false, message: '连接未保存，请检查本机存储权限' });
      return;
    }
    setResult({
      ok: true,
      message: config.mode === 'remote' ? '远程连接已应用，正在重新加载…' : '本地连接已应用，正在重新加载…',
    });
    window.setTimeout(() => window.location.reload(), 450);
  }

  const info = config.mode === 'local' ? localInfo : remoteInfo;
  const infoIsLoading = infoLoading === config.mode;
  const device =
    info?.device || (config.mode === 'local' ? '本机' : hostLabel(config.remoteBase));
  const address =
    config.mode === 'local' ? '127.0.0.1:8780' : displayHostPort(config.remoteBase);
  const status = infoIsLoading ? '检测中…' : info ? (info.ok ? '已连接' : '未连接') : '未检测';
  const statusClass = infoIsLoading ? 'pending' : info?.ok ? 'ok' : info ? 'bad' : '';
  const latency = info?.latencyMs ? `${info.latencyMs} ms` : '—';
  const latencyClass =
    infoIsLoading || !info
      ? ''
      : info.ok && info.latencyMs <= NORMAL_LATENCY_MS
        ? 'ok'
        : 'bad';

  return (
    <section className="settings-card connection-card">
      <div className="connection-head">
        <span className="settings-card-icon" aria-hidden="true">
          <IconGlobe size={18} />
        </span>
        <h2 title={info?.ok ? `工作台后端 v${info.version}` : undefined}>服务连接</h2>
        <div className="connection-folder-tabs" role="tablist" aria-label="连接方式">
          {([
            ['local', '本地连接'],
            ['remote', '远程连接'],
          ] as Array<[ConnectionMode, string]>).map(([tabMode, label]) => (
            <button
              key={tabMode}
              type="button"
              role="tab"
              aria-selected={config.mode === tabMode}
              className={`connection-folder-tab ${config.mode === tabMode ? 'active' : ''}`}
              onClick={() => patch({ mode: tabMode })}
              disabled={tabMode === 'remote' && !packaged}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="connection-folder-body">
        <div className="connection-param-row">
          <div className="connection-param-main">
            <span className="connection-param">
              <em>服务器</em>
              {device}
            </span>
            <span className="connection-param">
              <em>IP:端口</em>
              {address}
            </span>
            <span className={`connection-param connection-status ${statusClass}`}>
              <em>状态</em>
              <i aria-hidden="true" />
              {status}
            </span>
            <span className="connection-param">
              <em>延迟</em>
              <span className={`connection-latency ${latencyClass}`}>{latency}</span>
            </span>
            {config.mode === 'remote' && (
              <button
                type="button"
                className={`connection-edit-btn ${editing ? 'active' : ''}`}
                onClick={() => setEditing(current => !current)}
                aria-expanded={editing}
                title="编辑连接参数"
                aria-label="编辑连接参数"
              >
                <IconPen size={12} />
              </button>
            )}
          </div>

          <div className="connection-param-actions">
            <button
              type="button"
              className={`connection-action ${testing ? 'busy' : ''}`}
              onClick={() => void test()}
              disabled={testing || applying || !canConnect}
            >
              {testing ? <span className="settings-spinner" aria-hidden="true" /> : <IconActivity size={14} />}
              测试
            </button>
            <button
              type="button"
              className="connection-action primary"
              onClick={() => void apply()}
              disabled={!tested || applying}
              title={!tested ? '请先测试连接' : '应用连接配置'}
            >
              {applying ? <span className="settings-spinner" aria-hidden="true" /> : <IconCheck size={14} />}
              应用
            </button>
          </div>
        </div>

        {editing && config.mode === 'remote' && (
          <div className="connection-editor">
            <label className="connection-field">
              <span>后端地址（更换后需重新输入令牌）</span>
              <input
                className="text-input"
                placeholder="http://192.168.1.20:8780"
                value={config.remoteBase}
                onChange={event => patch({ remoteBase: event.target.value, token: '' })}
              />
            </label>
            <label className="connection-field">
              <span>访问令牌</span>
              <input
                className="text-input"
                type="password"
                placeholder="与服务端 SLP_WORKBENCH_TOKEN 一致"
                value={config.token}
                onChange={event => patch({ token: event.target.value })}
              />
            </label>
          </div>
        )}

        {result && (
          <span className={`connection-result ${result.ok ? 'ok' : 'bad'}`}>{result.message}</span>
        )}
      </div>
    </section>
  );
}
