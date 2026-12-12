/** 帮助页“更多”列表窗口：推荐流程 / 常见问题 */

import { useEffect } from 'react';
import './HelpDialogs.css';

export interface HelpInfoItem {
  title: string;
  content: string;
}

interface Props {
  title: string;
  subtitle?: string;
  items: HelpInfoItem[];
  numbered?: boolean;
  onClose: () => void;
}

export default function HelpInfoDialog({ title, subtitle, items, numbered = false, onClose }: Props) {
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
        className={`dialog help-info-dialog ${numbered ? 'numbered' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-info-title"
      >
        <header className="help-dialog-head">
          <div>
            <h2 id="help-info-title">{title}</h2>
            <p>{subtitle ?? `共 ${items.length} 项`}</p>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="help-info-body">
          {items.map((item, index) => (
            <details className="help-info-item" key={`${item.title}-${index}`}>
              <summary>
                {numbered && <span className="help-info-index">{index + 1}</span>}
                <span className="help-info-title">{item.title}</span>
                <span className="help-info-chevron" aria-hidden="true">▾</span>
              </summary>
              <p className="help-info-content">{item.content}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
