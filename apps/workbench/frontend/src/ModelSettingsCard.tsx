/** 本地模型配置卡片：地址 / 模型 / 质量模型 / 密钥，支持测试与保存 */

import { useEffect, useState } from 'react';
import { api } from './api';

interface Props {
  onNotify: (message: string, isError?: boolean) => void;
}

export default function ModelSettingsCard({ onNotify }: Props) {
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [qualityModel, setQualityModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [keyHint, setKeyHint] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; models: string[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const config = await api.getModelSettings();
        if (cancelled) return;
        setBaseUrl(config.base_url);
        setModel(config.model);
        setQualityModel(config.quality_model);
        setKeyHint(config.api_key_set ? config.api_key_hint : '');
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

  const payload = () => ({
    base_url: baseUrl.trim(),
    model: model.trim(),
    quality_model: qualityModel.trim(),
    ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
  });

  async function handleTest() {
    setBusy(true);
    setTestResult(null);
    try {
      const result = await api.testModelSettings(payload());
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
      await api.saveModelSettings(payload());
      setApiKey('');
      onNotify('本地模型配置已保存');
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '保存失败', true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-card model-settings">
      <div className="settings-card-head">
        <span className="settings-card-icon" aria-hidden="true">🧠</span>
        <div className="settings-card-heading">
          <h2>本地模型</h2>
          <p>LM Studio / 兼容 OpenAI 接口的服务，保存后对摘要、审查与助手生效</p>
        </div>
        {testResult && (
          <span className={`settings-pill ${testResult.ok ? 'ok' : 'warn'}`}>
            {testResult.ok ? '连接正常' : '需检查'}
          </span>
        )}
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
                value={baseUrl}
                onChange={event => setBaseUrl(event.target.value)}
                placeholder="http://127.0.0.1:1235/v1"
                disabled={busy}
              />
            </label>
            <label className="model-field">
              <span>默认模型</span>
              <input
                className="text-input"
                value={model}
                onChange={event => setModel(event.target.value)}
                placeholder="qwen4-35b-a3b"
                disabled={busy}
              />
            </label>
            <label className="model-field">
              <span>质量档模型</span>
              <input
                className="text-input"
                value={qualityModel}
                onChange={event => setQualityModel(event.target.value)}
                placeholder="qwen/qwen3.8-27b"
                disabled={busy}
              />
            </label>
            <label className="model-field">
              <span>API Key</span>
              <input
                className="text-input"
                type="password"
                value={apiKey}
                onChange={event => setApiKey(event.target.value)}
                placeholder={keyHint ? `已保存（${keyHint}），留空则不修改` : '本机服务通常任意值'}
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
              保存配置
            </button>
          </div>
        </>
      )}
    </section>
  );
}
