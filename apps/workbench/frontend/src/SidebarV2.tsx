import React, { useState, useEffect } from 'react';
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
  tone?: 'indigo' | 'blue' | 'teal' | 'violet' | 'amber' | 'slate';
}

export interface SecondaryItem {
  id: string;
  label: string;
  route?: string;
  disabled?: boolean;
  disabledHint?: string;
  badge?: number;
  /** 与上方分类之间显示分隔线 */
  divider?: boolean;
}

interface SidebarV2Props {
  primaryItems: NavItem[];
  secondaryItems?: SecondaryItem[];
  currentView: string;
  /** 覆盖二级栏的激活项（如案件分类） */
  activeSecondaryId?: string;
  /** 单入口页面（概览、文件）不显示第二列 */
  hideSecondary?: boolean;
  onNavigate: (route: string) => void;
}

export default function SidebarV2({
  primaryItems,
  secondaryItems,
  currentView,
  activeSecondaryId,
  hideSecondary = false,
  onNavigate,
}: SidebarV2Props) {
  const [isSecondaryCollapsed, setIsSecondaryCollapsed] = useState(false);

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

  return (
    <aside className="sidebar-v2">
      {/* 一级 Icon 栏 (52px) */}
      <div className="sidebar-v2-primary">
        <div className="sidebar-v2-brand">
          <div className="sidebar-v2-logo">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="url(#logo-gradient)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M2 17L12 22L22 17" stroke="url(#logo-gradient)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M2 12L12 17L22 12" stroke="url(#logo-gradient)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <defs>
                <linearGradient id="logo-gradient" x1="12" y1="2" x2="12" y2="22" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#176B5D"/>
                  <stop offset="1" stopColor="#1E3A8A"/>
                </linearGradient>
              </defs>
            </svg>
          </div>
        </div>

        <nav className="sidebar-v2-nav">
          {primaryItems.filter(item => !item.pinned).map(item => (
            <div
              key={item.id}
              className={`sidebar-v2-nav-item tone-${item.tone ?? 'slate'} ${currentView === item.id ? 'active' : ''} ${item.pinned ? 'pinned' : ''}`}
              onClick={() => item.route && onNavigate(item.route)}
              data-label={item.label}
              role="button"
              tabIndex={0}
            >
              <div className="sidebar-v2-nav-icon">{item.icon}</div>
              {item.badge ? <span className="sidebar-v2-badge">{item.badge}</span> : null}
            </div>
          ))}
        </nav>

        <nav className="sidebar-v2-footer">
          {primaryItems.filter(item => item.pinned).map(item => (
            <div
              key={item.id}
              className={`sidebar-v2-nav-item pinned tone-${item.tone ?? 'slate'} ${currentView === item.id ? 'active' : ''}`}
              onClick={() => item.route && onNavigate(item.route)}
              data-label={item.label}
              role="button"
              tabIndex={0}
            >
              <div className="sidebar-v2-nav-icon">{item.icon}</div>
              {item.badge ? <span className="sidebar-v2-badge">{item.badge}</span> : null}
            </div>
          ))}
        </nav>
      </div>

      {/* 二级栏 (230px，可折叠)；单入口页面不渲染 */}
      {!hideSecondary && (
        <div
          className={`sidebar-v2-secondary ${isSecondaryCollapsed ? 'collapsed' : ''}`}
          style={{ width: isSecondaryCollapsed ? 0 : '230px' }}
        >
          {secondaryItems && secondaryItems.length > 0 && (
            <nav className="sidebar-v2-secondary-nav">
              {secondaryItems.map(item => {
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
                    <span className="sidebar-v2-secondary-label">{item.label}</span>
                    {item.badge ? <span className="sidebar-v2-secondary-badge">{item.badge}</span> : null}
                  </div>
                );
              })}
            </nav>
          )}
        </div>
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
