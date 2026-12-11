/** 新建案件：名称 + 两级分类 + 可选案号 */

import { useState, type FormEvent } from 'react';
import { CASE_CATEGORIES } from './caseTaxonomy';
import './CaseCreateDialog.css';

interface Props {
  busy: boolean;
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    case_category: string;
    case_subcategory: string | null;
    case_no: string;
  }) => void | Promise<void>;
}

export default function CaseCreateDialog({ busy, onClose, onCreate }: Props) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('LITIGATION_CASE');
  const [subcategory, setSubcategory] = useState('CIVIL');
  const [caseNo, setCaseNo] = useState('');

  const node = CASE_CATEGORIES.find(item => item.value === category);
  const children = node?.children ?? [];

  function handleCategoryChange(next: string) {
    setCategory(next);
    const nextNode = CASE_CATEGORIES.find(item => item.value === next);
    setSubcategory(nextNode && nextNode.children.length > 0 ? nextNode.children[0].value : '');
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (children.length > 0 && !subcategory) return;
    void onCreate({
      name: trimmed,
      case_category: category,
      case_subcategory: children.length > 0 ? subcategory : null,
      case_no: caseNo.trim(),
    });
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section className="dialog case-create" role="dialog" aria-modal="true" aria-labelledby="create-case-title">
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">NEW MATTER</span>
            <h2 id="create-case-title">新建案件</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} disabled={busy} aria-label="关闭">
            ×
          </button>
        </div>

        <form className="case-create-form" onSubmit={handleSubmit}>
          <label className="case-create-field">
            <span>案件名称</span>
            <input
              className="text-input"
              value={name}
              onChange={event => setName(event.target.value)}
              placeholder="例如：某某公司合同纠纷"
              autoFocus
              disabled={busy}
            />
          </label>

          <div className="case-create-row">
            <label className="case-create-field">
              <span>案件分类</span>
              <select
                className="text-input"
                value={category}
                onChange={event => handleCategoryChange(event.target.value)}
                disabled={busy}
              >
                {CASE_CATEGORIES.map(item => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>

            <label className="case-create-field">
              <span>子分类</span>
              <select
                className="text-input"
                value={subcategory}
                onChange={event => setSubcategory(event.target.value)}
                disabled={busy || children.length === 0}
              >
                {children.length === 0 && <option value="">无子分类</option>}
                {children.map(child => (
                  <option key={child.value} value={child.value}>{child.label}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="case-create-field">
            <span>案号（可选）</span>
            <input
              className="text-input"
              value={caseNo}
              onChange={event => setCaseNo(event.target.value)}
              placeholder="例如：（2026）京01民初123号"
              disabled={busy}
            />
          </label>

          <div className="case-create-actions">
            <button className="btn-secondary" type="button" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button className="btn-primary" type="submit" disabled={busy || !name.trim()}>
              {busy ? '创建中…' : '创建案件'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
