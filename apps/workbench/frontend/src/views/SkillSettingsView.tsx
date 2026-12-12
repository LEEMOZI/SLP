/** 管理 › SKILL：配置可复用的任务提示词，启用后注入生成任务与案内助手 */

import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import type { AgentSkillConfig } from '../types';
import { IconSparkles } from '../icons';
import './AgentConfigView.css';

interface Props {
  onNotify: (message: string, isError?: boolean) => void;
}

function blankSkill(): AgentSkillConfig {
  return {
    id: `skill-${crypto.randomUUID().slice(0, 12)}`,
    name: '',
    description: '',
    prompt: '',
    enabled: true,
    builtin: false,
  };
}

export default function SkillSettingsView({ onNotify }: Props) {
  const [skills, setSkills] = useState<AgentSkillConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.getAgentSkills();
      setSkills(result.skills);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'SKILL 配置读取失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = (id: string, changes: Partial<AgentSkillConfig>) => {
    setSkills(current => current.map(skill => (skill.id === id ? { ...skill, ...changes } : skill)));
  };

  async function handleSave() {
    setSaving(true);
    try {
      const result = await api.saveAgentSkills(skills);
      setSkills(result.skills);
      setError('');
      onNotify('SKILL 配置已保存，启用项将用于后续任务');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'SKILL 配置保存失败';
      setError(message);
      onNotify(message, true);
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(skill: AgentSkillConfig) {
    if (!window.confirm(`删除 SKILL「${skill.name || '未命名'}」？`)) return;
    setSkills(current => current.filter(item => item.id !== skill.id));
  }

  const enabledCount = skills.filter(skill => skill.enabled && skill.prompt.trim()).length;

  return (
    <div className="agent-config-page">
      <header className="agent-config-head">
        <div>
          <h1 className="page-heading">
            <IconSparkles size={20} />
            SKILL
          </h1>
          <p>把常用工作要求固化为可复用技能；启用后随任务提示词一起下发。</p>
        </div>
        <div className="agent-config-toolbar">
          <span className="agent-config-count">
            {skills.length} 项 · 已启用 {enabledCount}
          </span>
          <button
            className="agent-btn"
            type="button"
            onClick={() => setSkills(current => [...current, blankSkill()])}
            disabled={saving}
          >
            ＋ 新建 SKILL
          </button>
          <button className="agent-btn primary" type="button" onClick={() => void handleSave()} disabled={saving || loading}>
            {saving ? '保存中…' : '保存配置'}
          </button>
        </div>
      </header>

      <div className="agent-note">
        <strong>应用方式：</strong>
        启用的 SKILL 会写入本机共享配置，并注入研究摘要、合同审查、诉讼文书与案内助手的系统提示词。
        系统安全规则与引用要求优先于 SKILL 内容。
      </div>

      {error && <div className="agent-config-error" role="alert">{error}</div>}

      {loading ? (
        <div className="agent-empty">正在读取 SKILL 配置…</div>
      ) : (
        <div className="agent-config-list">
          {skills.map(skill => (
            <article key={skill.id} className={`agent-card skill-card ${skill.enabled ? '' : 'disabled'}`}>
              <div className="agent-card-head">
                <span className="agent-card-icon" aria-hidden="true"><IconSparkles size={17} /></span>
                <div className="agent-card-title">
                  <h2>{skill.name || '未命名 SKILL'}</h2>
                  <p>{skill.description || '未填写说明'}</p>
                  <div className="agent-card-badges">
                    {skill.builtin && <span className="agent-pill amber">内置</span>}
                    <span className={`agent-pill ${skill.enabled ? 'green' : ''}`}>
                      {skill.enabled ? '已启用' : '未启用'}
                    </span>
                  </div>
                </div>
                <label className="agent-switch" title="启用后注入任务提示词">
                  <input
                    type="checkbox"
                    checked={skill.enabled}
                    onChange={event => patch(skill.id, { enabled: event.target.checked })}
                  />
                  <span className="agent-switch-track" />
                </label>
              </div>

              <label className="agent-field">
                <span>名称</span>
                <input
                  value={skill.name}
                  onChange={event => patch(skill.id, { name: event.target.value })}
                  placeholder="如：证据链完整性检查"
                />
              </label>
              <label className="agent-field">
                <span>说明</span>
                <input
                  value={skill.description}
                  onChange={event => patch(skill.id, { description: event.target.value })}
                  placeholder="一句话说明使用场景"
                />
              </label>
              <label className="agent-field">
                <span>具体要求（注入提示词）</span>
                <textarea
                  className="prompt"
                  value={skill.prompt}
                  onChange={event => patch(skill.id, { prompt: event.target.value })}
                  placeholder="用简明、可执行的句子描述输出要求，例如：每个事实必须标注来源材料与页码。"
                />
              </label>

              <div className="agent-card-actions">
                <span className="agent-config-count">{skill.prompt.length} / 20000 字符</span>
                {!skill.builtin && (
                  <button className="agent-btn danger" type="button" onClick={() => handleDelete(skill)}>
                    删除
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
