/** 模型配置卡片：支持多个本地模型与不同云端模型档案 */

import { useEffect, useState } from 'react';
import { api } from './api';
import type { ModelProfile, ModelSettingsState } from './types';
import { IconCpu } from './icons';
import './ModelSettingsCard.css';

interface Props {
  onNotify: (message: string, isError?: boolean) => void;
}

type Kind = 'local' | 'cloud';

interface Draft {
  id: string;
  name: string;
  kind: Kind;
  base_url: string;
  model: string;
  quality_model: string;
  timeout_s: number;
  api_key: string;
  key_hint: string;
}

interface Preset {
  id: string;
  name: string;
  base_url: string;
  model: string;
  quality_model: string;
  timeout_s: number;
}

const LOCAL_PRESETS: Preset[] = [
  {
    id: 'lmstudio',
    name: 'LM Studio 本地',
    base_url: 'http://127.0.0.1:1235/v1',
    model: 'qwen4-35b-a3b',
    quality_model: '',
    timeout_s: 180,
  },
  {
    id: 'ollama',
    name: 'Ollama 本地',
    base_url: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:14b',
    quality_model: '',
    timeout_s: 180,
  },
  {
    id: 'custom-local',
    name: '自定义本地模型',
    base_url: 'http://127.0.0.1:8000/v1',
    model: '',
    quality_model: '',
    timeout_s: 180,
  },
];

const CLOUD_PRESETS: Preset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    base_url: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    quality_model: 'gpt-4o',
    timeout_s: 120,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    base_url: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    quality_model: 'deepseek-reasoner',
    timeout_s: 120,
  },
  {
    id: 'qwen',
    name: '通义千问',
    base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    quality_model: 'qwen-max',
    timeout_s: 120,
  },
  {
    id: 'kimi',
    name: 'Kimi',
    base_url: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    quality_model: 'moonshot-v1-32k',
    timeout_s: 120,
  },
  {
    id: 'glm',
    name: '智谱 GLM',
    base_url: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-air',
    quality_model: 'glm-4-plus',
    timeout_s: 120,
  },
  {
    id: 'custom-cloud',
    name: '自定义云端模型',
    base_url: '',
    model: '',
    quality_model: '',
    timeout_s: 120,
  },
];

const PRESETS: Record<Kind, Preset[]> = {
  local: LOCAL_PRESETS,
  cloud: CLOUD_PRESETS,
};

function toDraft(profile: ModelProfile): Draft {
  return {
    id: profile.id,
    name: profile.name || (profile.kind === 'local' ? '本地模型' : '云端模型'),
    kind: profile.kind,
    base_url: profile.base_url,
    model: profile.model,
    quality_model: profile.quality_model,
    timeout_s: profile.timeout_s,
    api_key: '',
    key_hint: profile.api_key_set ? profile.api_key_hint : '',
  };
}

function newDraft(kind: Kind, existing: ModelProfile[]): Draft {
  const preset = PRESETS[kind][0];
  const base = kind === 'local' ? '本地模型' : '云端模型';
  const sameKind = existing.filter(profile => profile.kind === kind).length;
  return {
    id: '',
    name: sameKind === 0 ? preset.name : `${base} ${sameKind + 1}`,
    kind,
    base_url: preset.base_url,
    model: preset.model,
    quality_model: preset.quality_model,
    timeout_s: preset.timeout_s,
    api_key: '',
    key_hint: '',
  };
}

interface SaveProfile {
  id: string;
  name: string;
  kind: Kind;
  base_url: string;
  model: string;
  quality_model: string;
  timeout_s: number;
  api_key?: string;
}

export default function ModelSettingsCard({ onNotify }: Props) {
  const [profiles, setProfiles] = useState<ModelProfile[]>([]);
  const [activeId, setActiveId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [presetId, setPresetId] = useState('custom-local');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; models: string[] } | null>(
    null,
  );

  function applyState(state: ModelSettingsState, preferId?: string) {
    const list = state.profiles?.length
      ? state.profiles
      : [state.local, state.cloud].filter((profile): profile is ModelProfile => Boolean(profile?.id));
    setProfiles(list);
    const nextActive =
      state.active_id || list.find(profile => profile.kind === state.mode)?.id || list[0]?.id || '';
    setActiveId(nextActive);
    const target =
      list.find(profile => profile.id === preferId) ||
      list.find(profile => profile.id === nextActive) ||
      list[0];
    if (target) {
      setSelectedId(target.id);
      setDraft(toDraft(target));
      setPresetId('custom-local');
    }
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const state = await api.getModelSettings();
        if (cancelled) return;
        applyState(state);
      } catch {
        if (!cancelled) onNotify('模型配置读取失败', true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onNotify]);

  function selectProfile(profile: ModelProfile) {
    setSelectedId(profile.id);
    setDraft(toDraft(profile));
    setPresetId('custom-local');
    setTestResult(null);
  }

  function startNew(kind: Kind) {
    setSelectedId(null);
    setDraft(newDraft(kind, profiles));
    setPresetId(PRESETS[kind][0].id);
    setTestResult(null);
  }

  function patchDraft(changes: Partial<Draft>) {
    setDraft(current => (current ? { ...current, ...changes } : current));
  }

  function applyPreset(nextPresetId: string) {
    if (!draft) return;
    setPresetId(nextPresetId);
    const preset = PRESETS[draft.kind].find(item => item.id === nextPresetId);
    if (!preset) return;
    patchDraft({
      name: preset.id.startsWith('custom') ? draft.name : preset.name,
      base_url: preset.base_url,
      model: preset.model,
      quality_model: preset.quality_model,
      timeout_s: preset.timeout_s,
    });
    setTestResult(null);
  }

  function profilePayload(profile: ModelProfile): SaveProfile {
    return {
      id: profile.id,
      name: profile.name,
      kind: profile.kind,
      base_url: profile.base_url,
      model: profile.model,
      quality_model: profile.quality_model,
      timeout_s: profile.timeout_s,
    };
  }

  function nextProfilesForSave(newId: string): SaveProfile[] | null {
    if (!draft) return null;
    const name = draft.name.trim();
    const baseUrl = draft.base_url.trim();
    const model = draft.model.trim();
    if (!name) {
      onNotify('请填写模型名称', true);
      return null;
    }
    if (!baseUrl || !model) {
      onNotify('请填写服务地址和默认模型', true);
      return null;
    }
    const draftProfile: SaveProfile = {
      id: newId,
      name,
      kind: draft.kind,
      base_url: baseUrl,
      model,
      quality_model: draft.quality_model.trim(),
      timeout_s: Number(draft.timeout_s) > 0 ? Number(draft.timeout_s) : 120,
      ...(draft.api_key.trim() ? { api_key: draft.api_key.trim() } : {}),
    };
    if (selectedId) {
      return profiles.map(profile =>
        profile.id === selectedId ? draftProfile : profilePayload(profile),
      );
    }
    return [...profiles.map(profilePayload), draftProfile];
  }

  async function saveProfile(activate: boolean) {
    if (!draft) return;
    const newId = selectedId || `${draft.kind}-${Date.now().toString(36)}`;
    const nextProfiles = nextProfilesForSave(newId);
    if (!nextProfiles) return;
    setBusy(true);
    try {
      const state = await api.saveModelSettings({
        profiles: nextProfiles,
        active_id: activate ? newId : activeId,
      });
      applyState(state, newId);
      setTestResult(null);
      onNotify(activate ? `已保存并切换到「${draft.name.trim()}」` : `已保存模型「${draft.name.trim()}」`);
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '保存失败', true);
    } finally {
      setBusy(false);
    }
  }

  async function activateSelected() {
    if (!draft || !selectedId || selectedId === activeId) return;
    setBusy(true);
    try {
      const state = await api.saveModelSettings({ active_id: selectedId });
      applyState(state, selectedId);
      onNotify(`已切换到「${draft.name}」`);
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '切换模型失败', true);
    } finally {
      setBusy(false);
    }
  }

  async function deleteSelected() {
    if (!draft || !selectedId) return;
    if (profiles.length <= 1) {
      onNotify('至少需要保留一个模型配置', true);
      return;
    }
    if (!window.confirm(`确认删除模型配置「${draft.name}」？`)) return;
    const remaining = profiles.filter(profile => profile.id !== selectedId);
    const nextActive = activeId === selectedId ? remaining[0].id : activeId;
    setBusy(true);
    try {
      const state = await api.saveModelSettings({
        profiles: remaining.map(profilePayload),
        active_id: nextActive,
      });
      applyState(state, nextActive);
      onNotify(`已删除模型「${draft.name}」`);
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '删除失败', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleTest() {
    if (!draft) return;
    if (!draft.base_url.trim() || !draft.model.trim()) {
      onNotify('请先填写服务地址和默认模型', true);
      return;
    }
    setBusy(true);
    setTestResult(null);
    try {
      const result = await api.testModelSettings({
        mode: draft.kind,
        ...(selectedId ? { profile_id: selectedId } : {}),
        profile: {
          kind: draft.kind,
          base_url: draft.base_url.trim(),
          model: draft.model.trim(),
          quality_model: draft.quality_model.trim(),
          timeout_s: draft.timeout_s,
          ...(draft.api_key.trim() ? { api_key: draft.api_key.trim() } : {}),
        },
      });
      setTestResult({ ok: result.ok, message: result.message, models: result.models });
    } catch (cause) {
      setTestResult({
        ok: false,
        message: cause instanceof Error ? cause.message : '测试失败',
        models: [],
      });
    } finally {
      setBusy(false);
    }
  }

  const localProfiles = profiles.filter(profile => profile.kind === 'local');
  const cloudProfiles = profiles.filter(profile => profile.kind === 'cloud');
  const isActive = Boolean(selectedId && selectedId === activeId);
  const presets = draft ? PRESETS[draft.kind] : [];

  return (
    <section className="settings-card model-settings model-manager">
      <div className="settings-card-head">
        <span className="settings-card-icon" aria-hidden="true">
          <IconCpu size={18} />
        </span>
        <div className="settings-card-heading">
          <h2>模型配置</h2>
          <p>案件生成仅允许后台所在 Mac 的回环地址。云端配置可测试连接，无法用于案件生成。</p>
        </div>
        <span className="settings-pill ok">{profiles.length} 个模型</span>
      </div>

      {loading ? (
        <div className="settings-empty">读取中…</div>
      ) : (
        <div className="model-manager-layout">
          <aside className="model-profile-list" aria-label="模型列表">
            <div className="model-list-actions">
              <button type="button" className="model-add-btn" onClick={() => startNew('local')}>
                ＋ 本地模型
              </button>
              <button type="button" className="model-add-btn" onClick={() => startNew('cloud')}>
                ＋ 云端模型
              </button>
            </div>
            {[
              { kind: 'local' as const, label: '本地模型', list: localProfiles },
              { kind: 'cloud' as const, label: '云端模型', list: cloudProfiles },
            ].map(group => (
              <div className="model-profile-group" key={group.kind}>
                <h3>
                  {group.label}
                  <span>{group.list.length}</span>
                </h3>
                {group.list.length === 0 ? (
                  <p className="model-profile-empty">暂无{group.label}配置</p>
                ) : (
                  group.list.map(profile => (
                    <button
                      key={profile.id}
                      type="button"
                      className={`model-profile-item ${selectedId === profile.id ? 'selected' : ''} ${
                        activeId === profile.id ? 'active' : ''
                      }`}
                      onClick={() => selectProfile(profile)}
                    >
                      <span className="model-profile-main">
                        <strong>{profile.name}</strong>
                        <small>{profile.model || profile.base_url}</small>
                      </span>
                      {activeId === profile.id && <span className="model-profile-active">当前</span>}
                    </button>
                  ))
                )}
              </div>
            ))}
          </aside>

          <div className="model-profile-editor">
            {draft ? (
              <>
                <div className="model-editor-head">
                  <div>
                    <span className={`model-kind-badge ${draft.kind}`}>
                      {draft.kind === 'local' ? '本地模型' : '云端模型'}
                    </span>
                    <h3>
                      {selectedId
                        ? draft.name || '编辑模型'
                        : `新增${draft.kind === 'local' ? '本地' : '云端'}模型`}
                    </h3>
                  </div>
                  <div className="model-editor-actions">
                    {selectedId && isActive && <span className="model-current-badge">当前使用</span>}
                    {selectedId && !isActive && (
                      <button
                        className="btn-secondary"
                        type="button"
                        onClick={() => void activateSelected()}
                        disabled={busy}
                      >
                        设为当前
                      </button>
                    )}
                    {selectedId && (
                      <button
                        className="btn-danger"
                        type="button"
                        onClick={() => void deleteSelected()}
                        disabled={busy}
                      >
                        删除
                      </button>
                    )}
                  </div>
                </div>

                <div className="model-grid">
                  <label className="model-field">
                    <span>服务商预设</span>
                    <select
                      className="text-input"
                      value={presetId}
                      onChange={event => applyPreset(event.target.value)}
                      disabled={busy}
                    >
                      {presets.map(preset => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                        </option>
                      ))}
                      {presetId === 'custom-local' && !presets.some(item => item.id === 'custom-local') && (
                        <option value="custom-local">自定义</option>
                      )}
                    </select>
                  </label>
                  <label className="model-field">
                    <span>配置名称</span>
                    <input
                      className="text-input"
                      value={draft.name}
                      onChange={event => patchDraft({ name: event.target.value })}
                      placeholder={draft.kind === 'local' ? '例如：本地 Qwen' : '例如：DeepSeek 生产'}
                      disabled={busy}
                    />
                  </label>
                  <label className="model-field">
                    <span>服务地址</span>
                    <input
                      className="text-input"
                      value={draft.base_url}
                      onChange={event => patchDraft({ base_url: event.target.value })}
                      placeholder={
                        draft.kind === 'local'
                          ? 'http://127.0.0.1:1235/v1'
                          : 'https://api.openai.com/v1'
                      }
                      disabled={busy}
                    />
                  </label>
                  <label className="model-field">
                    <span>默认模型</span>
                    <input
                      className="text-input"
                      value={draft.model}
                      onChange={event => patchDraft({ model: event.target.value })}
                      disabled={busy}
                    />
                  </label>
                  <label className="model-field">
                    <span>质量档模型</span>
                    <input
                      className="text-input"
                      value={draft.quality_model}
                      onChange={event => patchDraft({ quality_model: event.target.value })}
                      disabled={busy}
                    />
                  </label>
                  <label className="model-field">
                    <span>API Key</span>
                    <input
                      className="text-input"
                      type="password"
                      value={draft.api_key}
                      onChange={event => patchDraft({ api_key: event.target.value })}
                      placeholder={
                        draft.key_hint
                          ? `已保存（${draft.key_hint}），留空则不修改`
                          : draft.kind === 'local'
                            ? '本机服务通常任意值'
                            : '云端服务必填'
                      }
                      disabled={busy}
                    />
                  </label>
                  <label className="model-field">
                    <span>超时时间（秒）</span>
                    <input
                      className="text-input"
                      type="number"
                      min={5}
                      value={draft.timeout_s}
                      onChange={event => patchDraft({ timeout_s: Number(event.target.value) || 0 })}
                      disabled={busy}
                    />
                  </label>
                </div>

                {testResult && (
                  <div className={`model-test ${testResult.ok ? 'ok' : 'bad'}`}>
                    <strong>{testResult.message}</strong>
                    {testResult.models.length > 0 && (
                      <span className="model-test-list">
                        可用模型：{testResult.models.slice(0, 8).join('、')}
                        {testResult.models.length > 8 ? ' …' : ''}
                      </span>
                    )}
                  </div>
                )}

                <div className="model-editor-footer">
                  <button
                    className="btn-secondary"
                    type="button"
                    onClick={() => void handleTest()}
                    disabled={busy}
                  >
                    {busy ? '请稍候…' : '测试连接'}
                  </button>
                  <div className="model-editor-save">
                    <button
                      className="btn-secondary"
                      type="button"
                      onClick={() => void saveProfile(false)}
                      disabled={busy}
                    >
                      保存模型
                    </button>
                    <button
                      className="btn-primary"
                      type="button"
                      onClick={() => void saveProfile(true)}
                      disabled={busy}
                    >
                      {isActive ? '保存并保持当前' : '保存并设为当前'}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="settings-empty">请选择一个模型，或点击左侧新增模型。</div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
