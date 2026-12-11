/** 案件工具的模块入口：每个模块有自己的说明与选案面板，而不是笼统的「请选择案件」。 */

import { useMemo, useState, type ReactNode } from 'react';
import type { CaseItem } from './types';
import './CasePickerPanel.css';

export interface ModuleIntro {
  icon: ReactNode;
  title: string;
  description: string;
  tips: string[];
}

interface Props {
  intro: ModuleIntro;
  cases: CaseItem[];
  onPick: (caseId: string) => void;
  onNewCase: () => void;
  onOpenCases: () => void;
}

export default function CasePickerPanel({ intro, cases, onPick, onNewCase, onOpenCases }: Props) {
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const keyword = query.trim();
    const active = cases.filter(item => !item.archived_at);
    if (!keyword) return active.slice(0, 12);
    return active.filter(item => item.name.includes(keyword) || (item.case_no || '').includes(keyword)).slice(0, 12);
  }, [cases, query]);

  return (
    <div className="module-entry">
      <header className="module-entry-head">
        <div className="module-entry-icon" aria-hidden="true">{intro.icon}</div>
        <div>
          <h2 className="module-entry-title">{intro.title}</h2>
          <p className="module-entry-desc">{intro.description}</p>
        </div>
      </header>

      <div className="module-entry-tips">
        {intro.tips.map(tip => (
          <span key={tip} className="module-entry-tip">{tip}</span>
        ))}
      </div>

      <div className="module-entry-panel">
        <div className="module-entry-panel-head">
          <h3>选择案件后开始</h3>
          <div className="module-entry-actions">
            <button className="btn-secondary" type="button" onClick={onNewCase}>新建案件</button>
            <button className="btn-secondary" type="button" onClick={onOpenCases}>我的案件</button>
          </div>
        </div>

        <input
          className="text-input"
          placeholder="搜索案件名称或案号"
          value={query}
          onChange={event => setQuery(event.target.value)}
        />

        {visible.length === 0 ? (
          <div className="module-entry-empty">
            {cases.filter(item => !item.archived_at).length === 0
              ? '还没有案件。先新建一个案件，再回到这里。'
              : '没有匹配的案件。'}
          </div>
        ) : (
          <ul className="module-entry-list">
            {visible.map(item => (
              <li key={item.id}>
                <button className="module-entry-case" type="button" onClick={() => onPick(item.id)}>
                  <span className="module-entry-case-name">{item.name}</span>
                  <span className="module-entry-case-meta">
                    {item.case_no || '无案号'}
                    {item.case_type ? ` · ${item.case_type}` : ''}
                  </span>
                  <span className="module-entry-case-go" aria-hidden="true">→</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
