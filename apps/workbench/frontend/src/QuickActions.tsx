/** 首页常用功能入口：法律检索 / 案例检索 / 文书起草 / 文件修改 / 法律咨询
 *  点击后先选择关联方式：新建案件 / 已有案件 / 不关联案件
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
}

interface ActionMeta {
  key: QuickActionKey;
  label: string;
  desc: string;
  icon: React.ReactNode;
  needsCase: boolean;
}

const ACTIONS: ActionMeta[] = [
  { key: 'law-search', label: '法律检索', desc: '法条与司法解释', icon: <IconSearch size={20} />, needsCase: false },
  { key: 'case-search', label: '案例检索', desc: '类案与裁判文书', icon: <IconBook size={20} />, needsCase: false },
  { key: 'draft', label: '文书起草', desc: '起诉状 / 代理词', icon: <IconPen size={20} />, needsCase: true },
  { key: 'revise', label: '文件修改', desc: '合同审查与修订', icon: <IconFile size={20} />, needsCase: true },
  { key: 'consult', label: '法律咨询', desc: '咨询记录与转案件', icon: <IconUsers size={20} />, needsCase: true },
];

interface Props {
  cases: CaseItem[];
  onConfirm: (choice: AssociationChoice) => void;
}

export default function QuickActions({ cases, onConfirm }: Props) {
  const [active, setActive] = useState<ActionMeta | null>(null);
  const [mode, setMode] = useState<AssociationMode>('existing');
  const [caseId, setCaseId] = useState('');

  const activeCases = cases.filter(item => !item.archived_at);

  function open(action: ActionMeta) {
    setActive(action);
    setMode(activeCases.length > 0 ? 'existing' : 'new');
    setCaseId(activeCases[0]?.id ?? '');
  }

  function confirm() {
    if (!active) return;
    if (mode === 'existing' && !caseId) return;
    onConfirm({
      action: active.key,
      mode,
      caseId: mode === 'existing' ? caseId : undefined,
    });
    setActive(null);
  }

  return (
    <section className="quick-actions" aria-label="常用功能">
      <div className="quick-actions-head">
        <h3>常用功能</h3>
        <p>选择功能后可关联到新案件、已有案件，或不关联案件</p>
      </div>

      <div className="quick-actions-grid">
        {ACTIONS.map(action => (
          <button key={action.key} className="quick-action" type="button" onClick={() => open(action)}>
            <span className="quick-action-icon">{action.icon}</span>
            <span className="quick-action-text">
              <strong>{action.label}</strong>
              <small>{action.desc}</small>
            </span>
            {!action.needsCase && <span className="quick-action-tag">可独立使用</span>}
          </button>
        ))}
      </div>

      {active && (
        <div className="dialog-backdrop" role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget) setActive(null);
        }}>
          <section className="dialog quick-dialog" role="dialog" aria-modal="true" aria-labelledby="quick-title">
            <div className="dialog-heading">
              <div>
                <span className="eyebrow">QUICK START</span>
                <h2 id="quick-title">{active.label}</h2>
              </div>
              <button className="icon-button" type="button" onClick={() => setActive(null)} aria-label="关闭">×</button>
            </div>

            <p className="quick-dialog-desc">选择关联方式：</p>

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

              <label className={`quick-mode ${mode === 'existing' ? 'active' : ''} ${activeCases.length === 0 ? 'disabled' : ''}`}>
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
                <small>
                  {active.needsCase ? '该功能需要案件上下文，将进入选案页' : '直接使用，无需案件'}
                </small>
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
              <button className="btn-secondary" type="button" onClick={() => setActive(null)}>取消</button>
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
