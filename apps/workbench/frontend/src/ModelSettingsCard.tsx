/** 模型配置卡片：本地 / 云端两个档案，选项卡切换 */

import { useEffect, useState } from 'react';
import { api } from './api';
import { IconCpu } from './icons';

interface Props {
  onNotify: (message: string, isError?: boolean) => void;
}

type Mode = 'local' | 'cloud';

interface ProfileForm {
  base_url: string;
  model: string;
  quality_model: string;
  api_key: string;
  key_hint: string;
}

const EMPTY: ProfileForm = {
  base_url: '',
  model: '',
  quality_model: '',
  api_key: '',
  key_hint: '',
};

const TABS: Array<{ mode: Mode; label: string; hint: string }> = [
  { mode: 'local', label: '本地模型', hint: 'LM Studio / Ollama 等本机服务' },
  { mode: 'cloud', label: '云端模型', hint: 'OpenAI 兼容的云服务' },
];

export default function ModelSettingsCard({ onNotify }: Props) {
  const [mode, setMode] = useState<Mode>('local');
  const [forms, setForms] = useState<Record<Mode, ProfileForm>>({
    local: { ...EMPTY },
    cloud: { ...EMPTY },
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; models: string[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const state = await api.getModelSettings();
        if (cancelled) return;
        const toForm = (profile: typeof state.local): ProfileForm => ({
          base_url: profile.base_url,
          model: profile.model,
          quality_model: profile.quality_model,
          api_key: '',
          key_hint: profile.api_key_set ? profile.api_key_hint : '',
        });
        setMode(state.mode);
        setForms({ local: toForm(state.local), cloud: toForm(state.cloud) });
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

  const form = forms[mode];
  const patch = (changes: Partial<ProfileForm>) =>
    setForms(prev => ({ ...prev, [mode]: { ...prev[mode], ...changes } }));

  const profilePayload = () => ({
    base_url: form.base_url.trim(),
    model: form.model.trim(),
    quality_model: form.quality_model.trim(),
    ...(form.api_key.trim() ? { api_key: form.api_key.trim() } : {}),
  });

  async function handleTest() {
    setBusy(true);
    setTestResult(null);
    try {
      const result = await api.testModelSettings({ mode, profile: profilePayload() });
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

  async function handleSave() {
    setBusy(true);
    try {
      await api.saveModelSettings({ mode, [mode]: profilePayload() });
      setForms(prev => ({ ...prev, [mode]: { ...prev[mode], api_key: '' } }));
      onNotify(`已保存${mode === 'local' ? '本地' : '云端'}模型配置，当前使用：${mode === 'local' ? '本地' : '云端'}`);
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '保存失败', true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-card model-settings">
      <div className="settings-card-head">
        <span className="settings-card-icon" aria-hidden="true"><IconCpu size={18} /></span>
        <div className="settings-card-heading">
          <h2>当前模型档案</h2>
          <p>选择实际使用的模型服务；保存后对摘要、审查与助手生效</p>
        </div>
        {testResult && (
          <span className={`settings-pill ${testResult.ok ? 'ok' : 'warn'}`}>
            {testResult.ok ? '连接正常' : '需检查'}
          </span>
        )}
      </div>

      <div className="model-tabs" role="tablist">
        {TABS.map(tab => (
          <button
            key={tab.mode}
            type="button"
            role="tab"
            aria-selected={mode === tab.mode}
            className={`model-tab ${mode === tab.mode ? 'active' : ''}`}
            onClick={() => {
              setMode(tab.mode);
              setTestResult(null);
            }}
          >
            {tab.label}
            {mode === tab.mode && <span className="model-tab-dot" aria-hidden="true" />}
          </button>
        ))}
        <span className="model-tabs-hint">{TABS.find(tab => tab.mode === mode)?.hint}</span>
      </div>

      {loading ? (
        <div className="settings-empty">读取中…</div>
      ) : (
        <>
          <div className="model-grid">
            <label className="model-field">
              <span>服务地址</span>
              <input
                className="text-input"
                value={form.base_url}
                onChange={event => patch({ base_url: event.target.value })}
                placeholder={mode === 'local' ? 'http://127.0.0.1:1235/v1' : 'https://api.openai.com/v1'}
                disabled={busy}
              />
            </label>
            <label className="model-field">
              <span>默认模型</span>
              <input
                className="text-input"
                value={form.model}
                onChange={event => patch({ model: event.target.value })}
                disabled={busy}
              />
            </label>
            <label className="model-field">
              <span>质量档模型</span>
              <input
                className="text-input"
                value={form.quality_model}
                onChange={event => patch({ quality_model: event.target.value })}
                disabled={busy}
              />
            </label>
            <label className="model-field">
              <span>API Key</span>
              <input
                className="text-input"
                type="password"
                value={form.api_key}
                onChange={event => patch({ api_key: event.target.value })}
                placeholder={
                  form.key_hint
                    ? `已保存（${form.key_hint}），留空则不修改`
                    : mode === 'local'
                      ? '本机服务通常任意值'
                      : '云端服务必填'
                }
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

          <div className="settings-card-actions">
            <button className="btn-secondary" type="button" onClick={() => void handleTest()} disabled={busy}>
              {busy ? '请稍候…' : '测试连接'}
            </button>
            <button className="btn-primary" type="button" onClick={() => void handleSave()} disabled={busy}>
              保存并切换到该模型
            </button>
          </div>
        </>
      )}
    </section>
  );
}
