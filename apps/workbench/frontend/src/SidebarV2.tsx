import React, { useState, useEffect } from 'react';
import appIcon from '../src-tauri/icons/icon-128x128@2x.png';
import './SidebarV2.css';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  route?: string;
  badge?: number;
  /** 固定在图标栏最底部（如「设置」） */
  pinned?: boolean;
  /** 图标色调 */
  tone?: 'indigo' | 'blue' | 'teal' | 'violet' | 'amber' | 'slate' | 'rose' | 'sky' | 'emerald' | 'cyan';
}

export interface SecondaryItem {
  id: string;
  label: string;
  route?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  disabledHint?: string;
  badge?: number;
  /** 与上方分类之间显示分隔线 */
  divider?: boolean;
  /** 分组标题：只展示文字，不可点击 */
  heading?: boolean;
}

interface SidebarV2Props {
  primaryItems: NavItem[];
  secondaryItems?: SecondaryItem[];
  currentView: string;
  /** 当前一级域（默认按 currentView 匹配） */
  activePrimaryId?: string;
  /** 覆盖二级栏的激活项（如案件分类） */
  activeSecondaryId?: string;
  /** 二级栏宽度按菜单域分别保存 */
  secondaryKey?: string;
  /** 单入口页面（概览、文件）不显示第二列 */
  hideSecondary?: boolean;
  onNavigate: (route: string) => void;
}

const PRIMARY_MIN = 52;
const PRIMARY_EXPANDED = 132;
const PRIMARY_MAX = 136;
const PRIMARY_LABEL_MIN = 112;
const SECONDARY_MIN = 150;
const SECONDARY_DEFAULT = 168;
const SECONDARY_MAX = 200;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function SidebarV2({
  primaryItems,
  secondaryItems,
  currentView,
  activePrimaryId,
  activeSecondaryId,
  secondaryKey = 'default',
  hideSecondary = false,
  onNavigate,
}: SidebarV2Props) {
  const [isSecondaryCollapsed, setIsSecondaryCollapsed] = useState(false);
  const [primaryWidth, setPrimaryWidth] = useState(() => {
    const saved = Number(localStorage.getItem('slp-primary-width'));
    return Number.isFinite(saved) && saved > 0
      ? clamp(saved, PRIMARY_MIN, PRIMARY_MAX)
      : PRIMARY_MIN;
  });
  const [secondaryWidths, setSecondaryWidths] = useState<Record<string, number>>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('slp-secondary-widths') || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const secondaryWidth = clamp(
    secondaryWidths[secondaryKey] ?? SECONDARY_DEFAULT,
    SECONDARY_MIN,
    SECONDARY_MAX,
  );
  const primaryExpanded = primaryWidth >= PRIMARY_LABEL_MIN;

  useEffect(() => {
    localStorage.setItem('slp-primary-width', String(primaryWidth));
  }, [primaryWidth]);

  useEffect(() => {
    localStorage.setItem('slp-secondary-widths', JSON.stringify(secondaryWidths));
  }, [secondaryWidths]);

  function updateSecondaryWidth(value: number) {
    setSecondaryWidths(current => ({
      ...current,
      [secondaryKey]: clamp(value, SECONDARY_MIN, SECONDARY_MAX),
    }));
  }

  function startResize(event: React.PointerEvent, kind: 'primary' | 'secondary') {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = kind === 'primary' ? primaryWidth : secondaryWidth;
    const handleMove = (moveEvent: PointerEvent) => {
      const delta = moveEvent.clientX - startX;
      if (kind === 'primary') {
        setPrimaryWidth(clamp(startWidth + delta, PRIMARY_MIN, PRIMARY_MAX));
      } else {
        updateSecondaryWidth(startWidth + delta);
      }
    };
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  }

  useEffect(() => {
    const saved = localStorage.getItem('sidebar-secondary-collapsed');
    if (saved !== null) {
      setIsSecondaryCollapsed(saved === 'true');
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('sidebar-secondary-collapsed', String(isSecondaryCollapsed));
  }, [isSecondaryCollapsed]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        setIsSecondaryCollapsed(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const toggleSecondary = () => setIsSecondaryCollapsed(prev => !prev);
  const pinnedItems = primaryItems.filter(item => item.pinned);

  return (
    <aside className="sidebar-v2">
      {/* 一级栏：可拖动调宽；拉宽后显示菜单名称 */}
      <div
        className={`sidebar-v2-primary ${primaryExpanded ? 'expanded' : ''}`}
        style={{ width: primaryWidth, flexBasis: primaryWidth }}
      >
        <button
          className="sidebar-v2-brand"
          type="button"
          onClick={() => onNavigate('overview')}
          title="返回概览"
          aria-label="返回概览"
        >
          <img src={appIcon} alt="SLP" className="sidebar-v2-logo" />
          <span className="sidebar-v2-brand-name">SLP</span>
        </button>

        <nav className="sidebar-v2-nav">
          {primaryItems.filter(item => !item.pinned).map(item => (
            <div
              key={item.id}
              className={`sidebar-v2-nav-item tone-${item.tone ?? 'slate'} ${(activePrimaryId ?? currentView) === item.id ? 'active' : ''} ${item.pinned ? 'pinned' : ''}`}
              onClick={() => item.route && onNavigate(item.route)}
              data-label={item.label}
              role="button"
              tabIndex={0}
            >
              <div className="sidebar-v2-nav-icon">{item.icon}</div>
              <span className="sidebar-v2-nav-label">{item.label}</span>
              {item.badge ? <span className="sidebar-v2-badge">{item.badge}</span> : null}
            </div>
          ))}
        </nav>

        {pinnedItems.length > 0 && (
          <nav className="sidebar-v2-footer">
            {pinnedItems.map(item => (
              <div
                key={item.id}
                className={`sidebar-v2-nav-item pinned tone-${item.tone ?? 'slate'} ${(activePrimaryId ?? currentView) === item.id ? 'active' : ''}`}
                onClick={() => item.route && onNavigate(item.route)}
                data-label={item.label}
                role="button"
                tabIndex={0}
              >
                <div className="sidebar-v2-nav-icon">{item.icon}</div>
                <span className="sidebar-v2-nav-label">{item.label}</span>
                {item.badge ? <span className="sidebar-v2-badge">{item.badge}</span> : null}
              </div>
            ))}
          </nav>
        )}

        <button
          className="sidebar-v2-expand"
          type="button"
          onClick={() => setPrimaryWidth(primaryExpanded ? PRIMARY_MIN : PRIMARY_EXPANDED)}
          title={primaryExpanded ? '收起菜单' : '展开菜单'}
          aria-label={primaryExpanded ? '收起菜单' : '展开菜单'}
        >
          <span aria-hidden="true">{primaryExpanded ? '«' : '»'}</span>
        </button>
      </div>

      {/* 一级/二级栏拖动热区 */}
      <div
        className="sidebar-v2-resizer primary"
        style={{ left: primaryWidth - 3 }}
        onPointerDown={event => startResize(event, 'primary')}
        title="拖动调整一级栏宽度"
        role="separator"
        aria-orientation="vertical"
      />

      {/* 二级栏：宽度可调、可折叠；单入口页面不渲染 */}
      {!hideSecondary && (
        <div
          className={`sidebar-v2-secondary ${isSecondaryCollapsed ? 'collapsed' : ''}`}
          style={{ width: isSecondaryCollapsed ? 0 : secondaryWidth }}
        >
          {secondaryItems && secondaryItems.length > 0 && (
            <nav className="sidebar-v2-secondary-nav">
              {secondaryItems.map(item => {
                if (item.heading) {
                  return (
                    <div key={item.id} className="sidebar-v2-secondary-heading">
                      {item.label}
                    </div>
                  );
                }
                const active = item.id === activeSecondaryId || item.route === currentView;
                return (
                  <div
                    key={item.id}
                    className={`sidebar-v2-secondary-item ${active ? 'active' : ''} ${item.disabled ? 'disabled' : ''} ${item.divider ? 'divider' : ''}`}
                    onClick={() => {
                      if (item.disabled) return;
                      if (item.route) onNavigate(item.route);
                    }}
                    title={item.disabled ? item.disabledHint : item.label}
                    role="button"
                    tabIndex={item.disabled ? -1 : 0}
                  >
                    {item.icon && (
                      <span className="sidebar-v2-secondary-icon" aria-hidden="true">
                        {item.icon}
                      </span>
                    )}
                    <span className="sidebar-v2-secondary-label">{item.label}</span>
                    {item.badge ? <span className="sidebar-v2-secondary-badge">{item.badge}</span> : null}
                  </div>
                );
              })}
            </nav>
          )}
        </div>
      )}

      {!hideSecondary && !isSecondaryCollapsed && (
        <div
          className="sidebar-v2-resizer secondary"
          style={{ left: primaryWidth + secondaryWidth - 3 }}
          onPointerDown={event => startResize(event, 'secondary')}
          title="拖动调整二级栏宽度"
          role="separator"
          aria-orientation="vertical"
        />
      )}

      {!hideSecondary && (
        <div
          className="sidebar-v2-toggle"
          onClick={toggleSecondary}
          title="折叠/展开二级栏 (Ctrl+\\)"
          role="button"
          tabIndex={0}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2">
            <path d="M15 19L8 12L15 5" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M20 19H4" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M20 5H4" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
      )}
    </aside>
  );
}
