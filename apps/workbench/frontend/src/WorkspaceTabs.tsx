import { viewIcon, type View } from './navigation';
import './WorkspaceTabs.css';

export interface WorkspaceTab {
  id: string;
  view: View;
  title: string;
}

interface Props {
  tabs: WorkspaceTab[];
  activeTabId: string;
  onActivate: (tab: WorkspaceTab) => void;
  onClose: (tabId: string) => void;
  onAdd: () => void;
}

export default function WorkspaceTabs({
  tabs,
  activeTabId,
  onActivate,
  onClose,
  onAdd,
}: Props) {
  return (
    <div
      className="window-tabs"
      role="tablist"
      aria-label="已打开窗口"
      data-tauri-drag-region
    >
      <div className="window-tabs-scroll" data-tauri-drag-region>
        {tabs.map(tab => {
          const active = tab.id === activeTabId;
          return (
            <div key={tab.id} className={`window-tab ${active ? 'active' : ''}`} role="tab" aria-selected={active}>
              <span className="window-tab-icon" aria-hidden="true">
                {viewIcon(tab.view)}
              </span>
              <button
                type="button"
                className="window-tab-label"
                onClick={() => onActivate(tab)}
                title={tab.title}
              >
                {tab.title}
              </button>
              <button
                type="button"
                className="window-tab-close"
                onClick={event => {
                  event.stopPropagation();
                  onClose(tab.id);
                }}
                aria-label={`关闭 ${tab.title}`}
                title="关闭标签页"
              >
                ×
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className="window-tab-add"
          onClick={onAdd}
          aria-label="新建标签页"
          title="新建窗口"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
    </div>
  );
}
