/** 全部咨询记录窗口：列表 + 展开查看问题、答复与时间 */

import { useEffect, useState } from 'react';
import { formatHelpTime, type HelpExchange } from './helpHistory';
import './HelpDialogs.css';

interface Props {
  items: HelpExchange[];
  initialId?: string;
  onClose: () => void;
}

export default function HelpHistoryDialog({ items, initialId, onClose }: Props) {
  const [expandedId, setExpandedId] = useState(initialId ?? items[0]?.id ?? '');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="dialog help-history-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-history-title"
      >
        <header className="help-dialog-head">
          <div>
            <h2 id="help-history-title">全部咨询记录</h2>
            <p>共 {items.length} 条，点击条目查看问题与答复</p>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="help-history-body">
          {items.length === 0 && <p className="help-history-empty">暂无咨询记录</p>}
          {items.map(item => {
            const expanded = item.id === expandedId;
            return (
              <article className={`help-history-item ${expanded ? 'expanded' : ''}`} key={item.id}>
                <button
                  type="button"
                  className="help-history-summary"
                  aria-expanded={expanded}
                  onClick={() => setExpandedId(expanded ? '' : item.id)}
                >
                  <span className="help-history-question">{item.question}</span>
                  <span className="help-history-time">{formatHelpTime(item.createdAt)}</span>
                  <span className="help-history-chevron" aria-hidden="true">▾</span>
                </button>
                {expanded && (
                  <div className="help-history-detail">
                    <div className="help-history-meta">
                      {item.mode === 'local' ? '本地模型' : '云端模型'}
                      {item.model ? ` · ${item.model}` : ''}
                    </div>
                    <p className="help-history-answer">{item.answer}</p>
                    <span className="help-history-stamp">
                      提问时间：{formatHelpTime(item.createdAt, true)}
                    </span>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
