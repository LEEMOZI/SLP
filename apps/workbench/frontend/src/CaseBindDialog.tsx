/** Agent 关联案件弹窗：不关联或单选一个案件 */

import { useEffect, useState } from 'react';
import type { CaseItem } from './types';
import './CaseBindDialog.css';

const PAGE_SIZES = [10, 20, 50] as const;
type PageSize = (typeof PAGE_SIZES)[number];

interface Props {
  cases: CaseItem[];
  value: string;
  onSave: (caseId: string) => void;
  onClose: () => void;
}

export default function CaseBindDialog({ cases, value, onSave, onClose }: Props) {
  const initialIndex = cases.findIndex(item => item.id === value);
  const [selected, setSelected] = useState(value);
  const [pageSize, setPageSize] = useState<PageSize>(10);
  const [page, setPage] = useState(initialIndex >= 0 ? Math.floor(initialIndex / 10) + 1 : 1);

  const totalPages = Math.max(1, Math.ceil(cases.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageCases = cases.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="dialog case-bind-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="case-bind-title"
      >
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">CASE CONTEXT</span>
            <h2 id="case-bind-title">关联案件</h2>
            <p>选择本案 Agent 任务使用的案件上下文，也可不关联。</p>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭关联案件">
            ×
          </button>
        </div>

        <div className="case-bind-list" role="radiogroup" aria-label="案件列表">
          <label className={`case-bind-option ${selected === '' ? 'selected' : ''}`}>
            <input
              type="radio"
              name="agent-case"
              value=""
              checked={selected === ''}
              onChange={() => setSelected('')}
            />
            <span className="case-bind-main">
              <strong>不关联案件</strong>
              <small>仅使用通用知识与任务参数</small>
            </span>
          </label>

          {pageCases.map(item => (
            <label
              key={item.id}
              className={`case-bind-option ${selected === item.id ? 'selected' : ''} ${
                item.archived_at ? 'archived' : ''
              }`}
            >
              <input
                type="radio"
                name="agent-case"
                value={item.id}
                checked={selected === item.id}
                disabled={Boolean(item.archived_at)}
                onChange={() => setSelected(item.id)}
              />
              <span className="case-bind-main">
                <strong>{item.name}</strong>
                <small>
                  {item.case_no || '未填写案号'}
                  {item.archived_at ? ' · 已归档' : ''}
                </small>
              </span>
            </label>
          ))}
        </div>

        <div className="case-bind-footer">
          <div className="case-bind-pagination">
            <label className="case-bind-page-size">
              每页
              <select
                value={pageSize}
                onChange={event => {
                  setPageSize(Number(event.target.value) as PageSize);
                  setPage(1);
                }}
                aria-label="每页案件数"
              >
                {PAGE_SIZES.map(size => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              条
            </label>
            <div className="case-bind-pager" role="group" aria-label="案件翻页">
              <button
                type="button"
                className="case-bind-page-btn"
                onClick={() => setPage(1)}
                disabled={safePage <= 1}
                aria-label="第一页"
              >
                «
              </button>
              <button
                type="button"
                className="case-bind-page-btn"
                onClick={() => setPage(current => Math.max(1, current - 1))}
                disabled={safePage <= 1}
                aria-label="上一页"
              >
                ‹
              </button>
              <span className="case-bind-page-info">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                className="case-bind-page-btn"
                onClick={() => setPage(current => Math.min(totalPages, current + 1))}
                disabled={safePage >= totalPages}
                aria-label="下一页"
              >
                ›
              </button>
              <button
                type="button"
                className="case-bind-page-btn"
                onClick={() => setPage(totalPages)}
                disabled={safePage >= totalPages}
                aria-label="最后一页"
              >
                »
              </button>
            </div>
          </div>

          <div className="dialog-actions">
            <button className="btn-secondary" type="button" onClick={onClose}>
              取消
            </button>
            <button
              className="btn-primary"
              type="button"
              onClick={() => {
                onSave(selected);
                onClose();
              }}
            >
              确定关联
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
