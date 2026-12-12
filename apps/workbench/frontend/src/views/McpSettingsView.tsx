/** 管理 › MCP：参考 Cherry Studio 的服务卡片，配置后写入本机供能力适配器读取 */

import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import type { McpServerConfig, McpTransport } from '../types';
import { IconPlug } from '../icons';
import './AgentConfigView.css';

interface EditableServer extends McpServerConfig {
  argsText: string;
  envText: string;
  headersText: string;
}

type TestState = Record<string, { ok: boolean; message: string }>;

interface Props {
  onNotify: (message: string, isError?: boolean) => void;
}

const TRANSPORT_LABELS: Record<McpTransport, string> = {
  stdio: 'stdio 本地进程',
  'streamable-http': 'Streamable HTTP',
  sse: 'SSE',
};

function mapToText(value: Record<string, string>): string {
  return Object.entries(value)
    .map(([key, item]) => `${key}=${item}`)
    .join('\n');
}

function textToMap(value: string): Record<string, string> {
  const result: Record<string, string> = {};
  value.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) return;
    const index = trimmed.indexOf('=');
    const key = trimmed.slice(0, index).trim();
    if (key) result[key] = trimmed.slice(index + 1).trim();
  });
  return result;
}

function editable(server: McpServerConfig): EditableServer {
  return {
    ...server,
    argsText: server.args.join('\n'),
    envText: mapToText(server.env),
    headersText: mapToText(server.headers),
  };
}

function payload(item: EditableServer): McpServerConfig {
  return {
    id: item.id,
    name: item.name.trim(),
    description: item.description.trim(),
    transport: item.transport,
    command: item.command.trim(),
    args: item.argsText
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean),
    url: item.url.trim(),
    env: textToMap(item.envText),
    headers: textToMap(item.headersText),
    enabled: item.enabled,
  };
}

function blankServer(): EditableServer {
  return editable({
    id: `mcp-${crypto.randomUUID().slice(0, 12)}`,
    name: '',
    description: '',
    transport: 'stdio',
    command: '',
    args: [],
    url: '',
    env: {},
    headers: {},
    enabled: true,
  });
}

export default function McpSettingsView({ onNotify }: Props) {
  const [items, setItems] = useState<EditableServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testState, setTestState] = useState<TestState>({});
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.getMcpServers();
      setItems(result.servers.map(editable));
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'MCP 配置读取失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = (id: string, changes: Partial<EditableServer>) => {
    setItems(current => current.map(item => (item.id === id ? { ...item, ...changes } : item)));
  };

  async function handleSave() {
    setSaving(true);
    try {
      const result = await api.saveMcpServers(items.map(payload));
      setItems(result.servers.map(editable));
      setEditingId(null);
      setError('');
      onNotify('MCP 配置已保存到本机');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'MCP 配置保存失败';
      setError(message);
      onNotify(message, true);
    } finally {
      setSaving(false);
    }
  }

  async function handleTest(item: EditableServer) {
    setTestingId(item.id);
    try {
      const result = await api.testMcpServer(payload(item));
      setTestState(current => ({ ...current, [item.id]: result }));
    } catch (cause) {
      setTestState(current => ({
        ...current,
        [item.id]: {
          ok: false,
          message: cause instanceof Error ? cause.message : '测试失败',
        },
      }));
    } finally {
      setTestingId(null);
    }
  }

  function handleAdd() {
    const item = blankServer();
    setItems(current => [...current, item]);
    setEditingId(item.id);
  }

  function handleDelete(item: EditableServer) {
    if (!window.confirm(`删除 MCP「${item.name || '未命名'}」？`)) return;
    setItems(current => current.filter(entry => entry.id !== item.id));
    if (editingId === item.id) setEditingId(null);
  }

  const enabledCount = items.filter(item => item.enabled).length;

  return (
    <div className="agent-config-page">
      <header className="agent-config-head">
        <div>
          <h1 className="page-heading">
            <IconPlug size={20} />
            MCP
          </h1>
          <p>管理任务运行时可加载的外部工具服务；支持本地 stdio 与远程 HTTP / SSE。</p>
        </div>
        <div className="agent-config-toolbar">
          <span className="agent-config-count">
            {items.length} 个服务 · 已启用 {enabledCount}
          </span>
          <button className="agent-btn" type="button" onClick={handleAdd} disabled={saving}>
            ＋ 添加服务
          </button>
          <button className="agent-btn primary" type="button" onClick={() => void handleSave()} disabled={saving || loading}>
            {saving ? '保存中…' : '保存配置'}
          </button>
        </div>
      </header>

      <div className="agent-note">
        <strong>应用方式：</strong>
        启用并保存后会写入 <code>~/.slp-workbench/agents.json</code>，作为本机任务运行时的 MCP 配置源；
        当前可在此测试服务连通性，修改不会自动重跑已排队的任务。
      </div>

      {error && <div className="agent-config-error" role="alert">{error}</div>}

      {loading ? (
        <div className="agent-empty">正在读取 MCP 配置…</div>
      ) : items.length === 0 ? (
        <div className="agent-empty">
          <strong>尚未添加 MCP</strong>
          添加本地 stdio 命令或远程服务地址，即可在任务运行时加载。
        </div>
      ) : (
        <div className="agent-config-list">
          {items.map(item => {
            const isEditing = editingId === item.id;
            const result = testState[item.id];
            return (
              <article key={item.id} className={`agent-card ${item.enabled ? '' : 'disabled'}`}>
                <div className="agent-card-head">
                  <span className="agent-card-icon" aria-hidden="true"><IconPlug size={17} /></span>
                  <div className="agent-card-title">
                    <h2>{item.name || '未命名 MCP'}</h2>
                    <p>{item.description || '未填写说明'}</p>
                    <div className="agent-card-badges">
                      <span className={`agent-pill ${item.transport === 'stdio' ? 'green' : 'blue'}`}>
                        {TRANSPORT_LABELS[item.transport]}
                      </span>
                      {item.enabled && <span className="agent-pill green">已启用</span>}
                    </div>
                  </div>
                  <label className="agent-switch" title="启用后随任务加载">
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={event => patch(item.id, { enabled: event.target.checked })}
                    />
                    <span className="agent-switch-track" />
                  </label>
                </div>

                <code className="agent-code">
                  {item.transport === 'stdio'
                    ? [item.command, ...item.argsText.split('\n').filter(Boolean)].join(' ') || '未填写启动命令'
                    : item.url || '未填写服务地址'}
                </code>

                {result && (
                  <div className={`agent-result ${result.ok ? 'ok' : 'bad'}`}>{result.message}</div>
                )}

                <div className="agent-card-actions">
                  <button className="agent-btn" type="button" onClick={() => setEditingId(isEditing ? null : item.id)}>
                    {isEditing ? '收起配置' : '编辑配置'}
                  </button>
                  <button className="agent-btn" type="button" onClick={() => void handleTest(item)} disabled={testingId === item.id}>
                    {testingId === item.id ? '测试中…' : '测试连接'}
                  </button>
                  <button className="agent-btn danger" type="button" onClick={() => handleDelete(item)}>
                    删除
                  </button>
                </div>

                {isEditing && (
                  <div className="agent-form">
                    <label className="agent-field">
                      <span>服务名称</span>
                      <input value={item.name} onChange={event => patch(item.id, { name: event.target.value })} placeholder="如：law-search" />
                    </label>
                    <label className="agent-field">
                      <span>传输方式</span>
                      <select
                        value={item.transport}
                        onChange={event => patch(item.id, { transport: event.target.value as McpTransport })}
                      >
                        <option value="stdio">stdio 本地进程</option>
                        <option value="streamable-http">Streamable HTTP</option>
                        <option value="sse">SSE</option>
                      </select>
                    </label>
                    <label className="agent-field full">
                      <span>说明</span>
                      <input value={item.description} onChange={event => patch(item.id, { description: event.target.value })} placeholder="这个服务提供哪些工具" />
                    </label>

                    {item.transport === 'stdio' ? (
                      <>
                        <label className="agent-field full">
                          <span>启动命令</span>
                          <input value={item.command} onChange={event => patch(item.id, { command: event.target.value })} placeholder="/path/to/python 或 npx" />
                        </label>
                        <label className="agent-field full">
                          <span>命令参数（每行一个）</span>
                          <textarea value={item.argsText} onChange={event => patch(item.id, { argsText: event.target.value })} placeholder={'/path/to/server.py\n--transport\nstdio'} />
                        </label>
                        <label className="agent-field full">
                          <span>环境变量（KEY=VALUE，每行一个）</span>
                          <textarea value={item.envText} onChange={event => patch(item.id, { envText: event.target.value })} placeholder="PYTHONUNBUFFERED=1" />
                        </label>
                      </>
                    ) : (
                      <>
                        <label className="agent-field full">
                          <span>服务地址</span>
                          <input value={item.url} onChange={event => patch(item.id, { url: event.target.value })} placeholder="http://127.0.0.1:8765/mcp" />
                        </label>
                        <label className="agent-field full">
                          <span>请求头（KEY=VALUE，每行一个）</span>
                          <textarea value={item.headersText} onChange={event => patch(item.id, { headersText: event.target.value })} placeholder="Authorization=Bearer …" />
                        </label>
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
