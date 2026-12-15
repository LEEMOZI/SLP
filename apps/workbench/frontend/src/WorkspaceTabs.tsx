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
}

export default function WorkspaceTabs({
  tabs,
  activeTabId,
  onActivate,
  onClose,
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
      </div>
    </div>
  );
}
