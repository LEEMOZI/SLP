/** 首页常用功能：在概览页直接输入，点击执行进入对应功能页
 *  需要案件上下文而当前未选案件时，才弹出关联方式选择
 */

import { useState } from 'react';
import type { CaseItem } from './types';
import { IconSearch, IconBook, IconPen, IconFile, IconUsers } from './icons';
import './QuickActions.css';

export type QuickActionKey = 'law-search' | 'case-search' | 'draft' | 'revise' | 'consult';

export type AssociationMode = 'new' | 'existing' | 'none';

export interface AssociationChoice {
  action: QuickActionKey;
  mode: AssociationMode;
  caseId?: string;
  /** 概览页输入的内容，带到目标功能页预填 */
  text: string;
}

interface ActionMeta {
  key: QuickActionKey;
  label: string;
  desc: string;
  icon: React.ReactNode;
  needsCase: boolean;
  placeholder: string;
}

const ACTIONS: ActionMeta[] = [
  {
    key: 'law-search',
    label: '法律检索',
    desc: '法条与司法解释',
    icon: <IconSearch size={20} />,
    needsCase: false,
    placeholder: '输入法律问题，如：违法解除劳动合同的赔偿标准',
  },
  {
    key: 'case-search',
    label: '案例检索',
    desc: '类案与裁判文书',
    icon: <IconBook size={20} />,
    needsCase: false,
    placeholder: '输入类案关键词，如：竞业限制 违约金',
  },
  {
    key: 'draft',
    label: '文书起草',
    desc: '起诉状 / 代理词',
    icon: <IconPen size={20} />,
    needsCase: true,
    placeholder: '输入文书主题，如：劳动争议起诉状',
  },
  {
    key: 'revise',
    label: '文件修改',
    desc: '合同审查与修订',
    icon: <IconFile size={20} />,
    needsCase: true,
    placeholder: '输入审查重点，如：违约责任、解除条件',
  },
  {
    key: 'consult',
    label: '法律咨询',
    desc: '咨询记录与转案件',
    icon: <IconUsers size={20} />,
    needsCase: false,
    placeholder: '输入咨询问题，如：员工拒签劳动合同如何处理',
  },
];

interface Props {
  cases: CaseItem[];
  selectedCaseId: string | null;
  onConfirm: (choice: AssociationChoice) => void;
}

const EMPTY_INPUTS: Record<QuickActionKey, string> = {
  'law-search': '',
  'case-search': '',
  draft: '',
  revise: '',
  consult: '',
};

export default function QuickActions({ cases, selectedCaseId, onConfirm }: Props) {
  const [inputs, setInputs] = useState<Record<QuickActionKey, string>>(EMPTY_INPUTS);
  const [pending, setPending] = useState<ActionMeta | null>(null);
  const [mode, setMode] = useState<AssociationMode>('existing');
  const [caseId, setCaseId] = useState('');

  const activeCases = cases.filter(item => !item.archived_at);
  const selectedCase = cases.find(item => item.id === selectedCaseId) ?? null;

  function hint(action: ActionMeta): string {
    if (action.key === 'law-search' || action.key === 'case-search') {
      return selectedCaseId ? '执行后进入智能检索' : '执行后进入知识库';
    }
    if (action.key === 'draft') {
      return selectedCaseId ? '执行后进入诉讼文书' : '需先选择案件';
    }
    if (action.key === 'revise') {
      return selectedCaseId ? '执行后进入合同审查' : '需先选择案件';
    }
    return '执行后进入法律咨询';
  }

  function run(action: ActionMeta) {
    const text = inputs[action.key].trim();
    if (!text) return;

    // 已有案件上下文：直接执行，不再打断
    if (selectedCaseId) {
      onConfirm({ action: action.key, text, mode: 'existing', caseId: selectedCaseId });
      return;
    }

    // 无需案件：直接执行
    if (!action.needsCase) {
      onConfirm({ action: action.key, text, mode: 'none' });
      return;
    }

    // 需要案件但当前未选：让用户选择关联方式
    setPending(action);
    setMode(activeCases.length > 0 ? 'existing' : 'new');
    setCaseId(activeCases[0]?.id ?? '');
  }

  function confirm() {
    if (!pending) return;
    const text = inputs[pending.key].trim();
    if (!text) return;
    if (mode === 'existing' && !caseId) return;
    onConfirm({
      action: pending.key,
      mode,
      caseId: mode === 'existing' ? caseId : undefined,
      text,
    });
    setPending(null);
  }

  function updateInput(key: QuickActionKey, value: string) {
    setInputs(current => ({ ...current, [key]: value }));
  }

  return (
    <section className="quick-actions" aria-label="常用功能">
      <div className="quick-actions-head">
        <h3>常用功能</h3>
        <p>直接输入要处理的内容，点击执行进入对应功能页</p>
      </div>

      <div className="quick-actions-grid">
        {ACTIONS.map(action => {
          const value = inputs[action.key];
          const needsPick = action.needsCase && !selectedCaseId;
          return (
            <article key={action.key} className={`quick-action ${needsPick ? 'needs-case' : ''}`}>
              <div className="quick-action-top">
                <span className="quick-action-icon">{action.icon}</span>
                <div className="quick-action-text">
                  <strong>{action.label}</strong>
                  <small>{action.desc}</small>
                </div>
                <span
                  className={`quick-action-tag ${needsPick ? 'warn' : ''}`}
                  title={selectedCase?.name ?? undefined}
                >
                  {action.needsCase
                    ? selectedCase
                      ? `当前：${selectedCase.name}`
                      : '需关联案件'
                    : '可独立使用'}
                </span>
              </div>

              <input
                className="quick-action-input"
                value={value}
                onChange={event => updateInput(action.key, event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    run(action);
                  }
                }}
                placeholder={action.placeholder}
                aria-label={`${action.label}输入`}
                maxLength={2000}
              />

              <div className="quick-action-footer">
                <span className="quick-action-hint">{hint(action)}</span>
                <button
                  className="quick-action-run"
                  type="button"
                  disabled={!value.trim()}
                  onClick={() => run(action)}
                >
                  执行 →
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {pending && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setPending(null);
          }}
        >
          <section
            className="dialog quick-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-title"
          >
            <div className="dialog-heading">
              <div>
                <span className="eyebrow">QUICK START</span>
                <h2 id="quick-title">{pending.label}</h2>
              </div>
              <button
                className="icon-button"
                type="button"
                onClick={() => setPending(null)}
                aria-label="关闭"
              >
                ×
              </button>
            </div>

            <p className="quick-dialog-seed">“{inputs[pending.key]}”</p>
            <p className="quick-dialog-desc">该功能需要案件上下文，请选择关联方式：</p>

            <div className="quick-modes">
              <label className={`quick-mode ${mode === 'new' ? 'active' : ''}`}>
                <input
                  type="radio"
                  name="association"
                  checked={mode === 'new'}
                  onChange={() => setMode('new')}
                />
                <span>新建案件</span>
                <small>先建案，再进入该功能</small>
              </label>

              <label
                className={`quick-mode ${mode === 'existing' ? 'active' : ''} ${activeCases.length === 0 ? 'disabled' : ''}`}
              >
                <input
                  type="radio"
                  name="association"
                  checked={mode === 'existing'}
                  onChange={() => setMode('existing')}
                  disabled={activeCases.length === 0}
                />
                <span>已有案件</span>
                <small>{activeCases.length === 0 ? '暂无进行中的案件' : '关联到已存在的案件'}</small>
              </label>

              <label className={`quick-mode ${mode === 'none' ? 'active' : ''}`}>
                <input
                  type="radio"
                  name="association"
                  checked={mode === 'none'}
                  onChange={() => setMode('none')}
                />
                <span>不关联案件</span>
                <small>进入该功能后再选择案件</small>
              </label>
            </div>

            {mode === 'existing' && (
              <label className="quick-case-field">
                <span>选择案件</span>
                <select
                  className="text-input"
                  value={caseId}
                  onChange={event => setCaseId(event.target.value)}
                >
                  {activeCases.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.case_no ? `（${item.case_no}）` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="quick-dialog-actions">
              <button className="btn-secondary" type="button" onClick={() => setPending(null)}>
                取消
              </button>
              <button
                className="btn-primary"
                type="button"
                onClick={confirm}
                disabled={mode === 'existing' && !caseId}
              >
                {mode === 'new' ? '去新建案件' : '进入功能'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
