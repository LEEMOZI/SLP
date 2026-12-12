import { useEffect, useState } from 'react';
import { api } from './api';
import { IconSliders } from './icons';
import type {
  AgentRuntimeSettings,
  AgentRuntimeSettingsState,
  AgentStructuredMode,
} from './types';
import './AgentRuntimeSettingsCard.css';

interface Props {
  onNotify: (message: string, isError?: boolean) => void;
}

type NumberKey =
  | 'schema_repair_attempts'
  | 'validation_repair_attempts'
  | 'max_clause_chars'
  | 'max_facts_chars'
  | 'law_search_limit'
  | 'contract_review_max_tokens'
  | 'litigation_draft_max_tokens';

const MODE_OPTIONS: Array<{ value: AgentStructuredMode; label: string; hint: string }> = [
  {
    value: 'prompt',
    label: 'prompt（兼容性最好）',
    hint: '要求模型只输出 JSON，由 SLP 提取并校验；本地模型默认用这个。',
  },
  {
    value: 'json_object',
    label: 'json_object',
    hint: '服务端支持 response_format=json_object 时使用。',
  },
  {
    value: 'json_schema',
    label: 'json_schema',
    hint: '服务端支持 JSON Schema 时使用；LM Studio 需较新版本。',
  },
  {
    value: 'auto',
    label: 'auto（自动降级）',
    hint: '依次尝试 json_schema → json_object → prompt，最多 3 次模型调用。',
  },
];

const NUMBER_FIELDS: Array<{
  key: NumberKey;
  label: string;
  min: number;
  max: number;
  step: number;
  hint: string;
}> = [
  {
    key: 'schema_repair_attempts',
    label: 'Schema 修复次数',
    min: 0,
    max: 2,
    step: 1,
    hint: 'Pydantic 校验失败后反馈给模型重试的次数。',
  },
  {
    key: 'validation_repair_attempts',
    label: '业务校验修复次数',
    min: 0,
    max: 2,
    step: 1,
    hint: '法律业务校验失败后重新生成的次数。',
  },
  {
    key: 'max_clause_chars',
    label: '合同条款上下文上限',
    min: 8000,
    max: 80000,
    step: 1000,
    hint: '超过上限的条款会标记 truncated/omitted，业务校验仍使用完整文本。',
  },
  {
    key: 'max_facts_chars',
    label: '文书案情上下文上限',
    min: 8000,
    max: 80000,
    step: 1000,
    hint: '超过上限的案情会截断，并在提示词中声明限制。',
  },
  {
    key: 'law_search_limit',
    label: '法条检索条数',
    min: 1,
    max: 20,
    step: 1,
    hint: '每次 Agent 检索返回的最大来源条数。',
  },
  {
    key: 'contract_review_max_tokens',
    label: '合同审查输出上限',
    min: 1000,
    max: 16000,
    step: 500,
    hint: '合同审查结构化输出的 max_tokens。',
  },
  {
    key: 'litigation_draft_max_tokens',
    label: '文书起草输出上限',
    min: 1000,
    max: 16000,
    step: 500,
    hint: '法律文书结构化输出的 max_tokens。',
  },
];

const WORKFLOW_LABELS: Record<string, string> = {
  contract_review: '合同审查',
  litigation_draft: '法律文书起草',
};

export default function AgentRuntimeSettingsCard({ onNotify }: Props) {
  const [state, setState] = useState<AgentRuntimeSettingsState | null>(null);
  const [settings, setSettings] = useState<AgentRuntimeSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const result = await api.getAgentRuntimeSettings();
        if (cancelled) return;
        setState(result);
        setSettings(result.settings);
      } catch (cause) {
        if (!cancelled) {
          onNotify(cause instanceof Error ? cause.message : 'Agent 运行参数读取失败', true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onNotify]);

  function patch(changes: Partial<AgentRuntimeSettings>) {
    setSettings(current => (current ? { ...current, ...changes } : current));
  }

  function patchNumber(key: NumberKey, value: string) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    patch({ [key]: parsed } as Partial<AgentRuntimeSettings>);
  }

  async function handleSave() {
    if (!settings) return;
    setBusy(true);
    try {
      const result = await api.saveAgentRuntimeSettings(settings);
      setState(result);
      setSettings(result.settings);
      onNotify('已保存 Agent 运行参数，新任务将使用新设置');
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '保存 Agent 运行参数失败', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setBusy(true);
    try {
      const result = await api.resetAgentRuntimeSettings();
      setState(result);
      setSettings(result.settings);
      onNotify('已恢复 Agent 运行默认参数');
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '恢复默认参数失败', true);
    } finally {
      setBusy(false);
    }
  }

  const modeHint = MODE_OPTIONS.find(option => option.value === settings?.structured_mode)?.hint ?? '';
  const workflows = (state?.workflows ?? []).map(name => WORKFLOW_LABELS[name] ?? name);

  return (
    <section className="settings-card agent-runtime-settings">
      <div className="settings-card-head">
        <span className="settings-card-icon" aria-hidden="true">
          <IconSliders size={18} />
        </span>
        <div className="settings-card-heading">
          <h2>Agent 运行框架</h2>
          <p>控制结构化输出、修复重试、审批门与上下文预算；保存后对新任务生效</p>
        </div>
        <span className="settings-pill ok">{workflows.length} 个工作流</span>
      </div>

      {loading ? (
        <div className="settings-empty">读取中…</div>
      ) : settings && state ? (
        <>
          <div className="model-grid">
            <label className="model-field agent-runtime-mode">
              <span>结构化输出模式</span>
              <select
                className="text-input"
                value={settings.structured_mode}
                disabled={busy}
                onChange={event =>
                  patch({ structured_mode: event.target.value as AgentStructuredMode })
                }
              >
                {MODE_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <small className="agent-runtime-hint">{modeHint}</small>
            </label>

            <label className="model-field agent-runtime-approval">
              <span>人工审批门</span>
              <span className="agent-runtime-switch">
                <input
                  type="checkbox"
                  checked={settings.require_approval}
                  disabled={busy}
                  onChange={event => patch({ require_approval: event.target.checked })}
                />
                草稿生成后暂停，等待律师确认或驳回
              </span>
              <small className="agent-runtime-hint">
                关闭后 Agent 会直接完成草稿，仍不会自动执行确认。
              </small>
            </label>

            {NUMBER_FIELDS.map(field => (
              <label className="model-field" key={field.key}>
                <span>{field.label}</span>
                <input
                  className="text-input"
                  type="number"
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  value={settings[field.key]}
                  disabled={busy}
                  onChange={event => patchNumber(field.key, event.target.value)}
                />
                <small className="agent-runtime-hint">{field.hint}</small>
              </label>
            ))}
          </div>

          <div className="agent-runtime-meta">
            <span>工作流：{workflows.join('、') || '未注册'}</span>
            <span>运行库：{state.storage.runtime_db}</span>
            <span>检查点：{state.storage.checkpoint_db}</span>
          </div>

          <p className="settings-hint">
            保存后立即生效：后续模型调用、业务校验与审批门会读取新值；已完成版本不受影响。
            正在执行的任务建议等当前节点结束后再调整。
          </p>

          <div className="settings-card-actions">
            <button
              className="btn-secondary"
              type="button"
              onClick={() => void handleReset()}
              disabled={busy}
            >
              恢复默认
            </button>
            <button
              className="btn-primary"
              type="button"
              onClick={() => void handleSave()}
              disabled={busy}
            >
              {busy ? '保存中…' : '保存 Agent 参数'}
            </button>
          </div>
        </>
      ) : (
        <div className="settings-empty">读取失败，请检查后端服务。</div>
      )}
    </section>
  );
}
