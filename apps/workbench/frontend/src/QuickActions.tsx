/** 首页常用功能：五项纵向排列，输入后直接执行。
 *  绑定案件为可选项：默认不绑定，也可在标题右侧选择一个案件带入。
 */

import { useEffect, useState } from 'react';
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
  placeholder: string;
}

const ACTIONS: ActionMeta[] = [
  {
    key: 'law-search',
    label: '法律检索',
    desc: '法条与司法解释',
    icon: <IconSearch size={20} />,
    placeholder: '输入法律问题，如：违法解除劳动合同的赔偿标准',
  },
  {
    key: 'case-search',
    label: '案例检索',
    desc: '类案与裁判文书',
    icon: <IconBook size={20} />,
    placeholder: '输入类案关键词，如：竞业限制 违约金',
  },
  {
    key: 'draft',
    label: '文书起草',
    desc: '起诉状 / 代理词',
    icon: <IconPen size={20} />,
    placeholder: '输入文书主题，如：劳动争议起诉状',
  },
  {
    key: 'revise',
    label: '文件修改',
    desc: '合同审查与修订',
    icon: <IconFile size={20} />,
    placeholder: '输入审查重点，如：违约责任、解除条件',
  },
  {
    key: 'consult',
    label: '法律咨询',
    desc: '咨询记录与转案件',
    icon: <IconUsers size={20} />,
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
  const [boundCaseId, setBoundCaseId] = useState(selectedCaseId ?? '');

  const activeCases = cases.filter(item => !item.archived_at);
  const boundCase = activeCases.find(item => item.id === boundCaseId) ?? null;

  useEffect(() => {
    setBoundCaseId(selectedCaseId ?? '');
  }, [selectedCaseId]);

  function run(action: ActionMeta) {
    const text = inputs[action.key].trim();
    if (!text) return;
    // 绑定案件为可选接口：有绑定则透传 caseId，否则按不绑定执行
    onConfirm({
      action: action.key,
      text,
      mode: boundCaseId ? 'existing' : 'none',
      caseId: boundCaseId || undefined,
    });
  }

  function updateInput(key: QuickActionKey, value: string) {
    setInputs(current => ({ ...current, [key]: value }));
  }

  return (
    <section className="quick-actions" aria-label="常用功能">
      <div className="quick-actions-head">
        <div>
          <h3>常用功能</h3>
          <p>直接输入要处理的内容，点击执行进入对应功能页</p>
        </div>
        <label className="quick-actions-bind">
          <span>绑定案件（可选）</span>
          <select
            value={boundCaseId}
            onChange={event => setBoundCaseId(event.target.value)}
            aria-label="绑定案件（可选）"
          >
            <option value="">不绑定案件</option>
            {activeCases.map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.case_no ? `（${item.case_no}）` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="quick-actions-grid">
        {ACTIONS.map(action => {
          const value = inputs[action.key];
          return (
            <article key={action.key} className="quick-action">
              <div className="quick-action-top">
                <span className="quick-action-icon">{action.icon}</span>
                <div className="quick-action-text">
                  <strong>{action.label}</strong>
                  <small>{action.desc}</small>
                </div>
                <span
                  className={`quick-action-tag ${boundCase ? 'bound' : ''}`}
                  title={boundCase?.name ?? '可不绑定案件，直接执行'}
                >
                  {boundCase ? `已绑定：${boundCase.name}` : '可不绑定案件'}
                </span>
              </div>

              <div className="quick-action-input-row">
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
    </section>
  );
}
