/** Agent 参数设置独立窗口 */

import { useState } from 'react';
import type { AgentConfig, AgentDefinition } from './agents';
import './AgentConfigDialog.css';

interface Props {
  agent: AgentDefinition;
  config: AgentConfig;
  models: string[];
  mcpNames: string[];
  skillNames: string[];
  onSave: (config: AgentConfig) => void;
  onClose: () => void;
}

export default function AgentConfigDialog({
  agent,
  config,
  models,
  mcpNames,
  skillNames,
  onSave,
  onClose,
}: Props) {
  const [draft, setDraft] = useState<AgentConfig>(config);

  function update<K extends keyof AgentConfig>(key: K, value: AgentConfig[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  function toggleList(key: 'mcpServers' | 'skills', value: string) {
    setDraft(current => ({
      ...current,
      [key]: current[key].includes(value)
        ? current[key].filter(item => item !== value)
        : [...current[key], value],
    }));
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="dialog agent-config-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-config-dialog-title"
      >
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">AGENT SETTINGS</span>
            <h2 id="agent-config-dialog-title">{agent.name}参数设置</h2>
            <p>{agent.description}</p>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭参数设置">
            ×
          </button>
        </div>

        <div className="agent-config-grid">
          <label>
            运行环境
            <select
              value={draft.mode}
              onChange={event => update('mode', event.target.value as 'local' | 'remote')}
            >
              <option value="local">本地模型</option>
              <option value="remote">云端模型</option>
            </select>
          </label>
          <label>
            默认模型
            <select value={draft.model} onChange={event => update('model', event.target.value)}>
              <option value="">使用默认模型</option>
              {models.map(model => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
          <label>
            权限模式
            <select
              value={draft.permission}
              onChange={event =>
                update('permission', event.target.value as AgentConfig['permission'])
              }
            >
              <option value="read">只读</option>
              <option value="confirm">写入前确认</option>
              <option value="write">可写入</option>
            </select>
          </label>
          <label>
            知识库
            <select
              value={draft.knowledge}
              onChange={event =>
                update('knowledge', event.target.value as AgentConfig['knowledge'])
              }
            >
              <option value="none">不使用知识库</option>
              <option value="case">仅本案材料</option>
              <option value="all">全部知识库</option>
            </select>
          </label>
        </div>

        <label className="agent-system-prompt">
          系统提示词
          <textarea
            rows={8}
            value={draft.systemPrompt}
            onChange={event => update('systemPrompt', event.target.value)}
          />
        </label>

        <div className="agent-capability-grid">
          <div>
            <span>MCP 配置</span>
            {mcpNames.length === 0 ? (
              <small>暂无已配置 MCP</small>
            ) : (
              mcpNames.map(name => (
                <label key={name} className="agent-check">
                  <input
                    type="checkbox"
                    checked={draft.mcpServers.includes(name)}
                    onChange={() => toggleList('mcpServers', name)}
                  />
                  {name}
                </label>
              ))
            )}
          </div>
          <div>
            <span>Skills 配置</span>
            {skillNames.length === 0 ? (
              <small>暂无已配置 Skills</small>
            ) : (
              skillNames.map(name => (
                <label key={name} className="agent-check">
                  <input
                    type="checkbox"
                    checked={draft.skills.includes(name)}
                    onChange={() => toggleList('skills', name)}
                  />
                  {name}
                </label>
              ))
            )}
          </div>
        </div>

        <div className="dialog-actions">
          <button className="btn-secondary" type="button" onClick={onClose}>
            取消
          </button>
          <button
            className="btn-primary"
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
          >
            保存参数
          </button>
        </div>
      </section>
    </div>
  );
}
