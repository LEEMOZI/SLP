import React, { useState, useEffect } from 'react';
import './SidebarV2.css';

interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  route?: string;
  badge?: number;
}

interface SecondaryItem {
  id: string;
  label: string;
  route?: string;
  active?: boolean;
}

interface SidebarV2Props {
  primaryItems: NavItem[];
  secondaryItems?: SecondaryItem[];
  currentView: string;
  onNavigate: (route: string) => void;
  serviceStatus: { healthy: number; total: number };
}

export default function SidebarV2({
  primaryItems,
  secondaryItems,
  currentView,
  onNavigate,
  serviceStatus,
}: SidebarV2Props) {
  const [isSecondaryCollapsed, setIsSecondaryCollapsed] = useState(false);
  const [activeSecondary, setActiveSecondary] = useState<string | null>(null);

  // Load collapsed state from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('sidebar-secondary-collapsed');
    if (saved !== null) {
      setIsSecondaryCollapsed(saved === 'true');
    }
  }, []);

  // Save collapsed state to localStorage
  useEffect(() => {
    localStorage.setItem('sidebar-secondary-collapsed', String(isSecondaryCollapsed));
  }, [isSecondaryCollapsed]);

  // Handle Ctrl+\ shortcut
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

  const toggleSecondary = () => {
    setIsSecondaryCollapsed(prev => !prev);
  };

  return (
    <aside className="sidebar-v2">
      {/* Primary Icon Rail (52px) */}
      <div className="sidebar-v2-primary">
        {/* Brand Logo */}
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
            <span className="sidebar-v2-brand-text">SLP</span>
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="sidebar-v2-nav">
          {primaryItems.map((item) => (
            <div
              key={item.id}
              className={`sidebar-v2-nav-item ${currentView === item.id ? 'active' : ''}`}
              onClick={() => item.route && onNavigate(item.route)}
              title={item.label}
            >
              <div className="sidebar-v2-nav-icon">
                {item.icon}
              </div>
              {item.badge && (
                <span className="sidebar-v2-badge">
                  {item.badge}
                </span>
              )}
            </div>
          ))}
        </nav>

        {/* Service Status */}
        <div className="sidebar-v2-service">
          <div className="sidebar-v2-service-dot" style={{
            backgroundColor: serviceStatus.healthy === serviceStatus.total ? '#3D927A' : 
                           serviceStatus.healthy > 0 ? '#C49B4A' : '#BB5D53'
          }} />
          <span className="sidebar-v2-service-text">
            {serviceStatus.healthy}/{serviceStatus.total}
          </span>
        </div>
      </div>

      {/* Secondary Rail (230px, collapsible) */}
      <div
        className={`sidebar-v2-secondary ${isSecondaryCollapsed ? 'collapsed' : ''}`}
        style={{ width: isSecondaryCollapsed ? 0 : '230px' }}
      >
        {secondaryItems && (
          <nav className="sidebar-v2-secondary-nav">
            {secondaryItems.map((item) => (
              <div
                key={item.id}
                className={`sidebar-v2-secondary-item ${activeSecondary === item.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveSecondary(item.id);
                  if (item.route) onNavigate(item.route);
                }}
              >
                <span className="sidebar-v2-secondary-label">{item.label}</span>
              </div>
            ))}
          </nav>
        )}
      </div>

      {/* Toggle Button */}
      <div className="sidebar-v2-toggle" onClick={toggleSecondary} title="折叠/展开二级栏 (Ctrl+\\)">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2">
          <path d="M15 19L8 12L15 5" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M20 19H4" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M20 5H4" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </div>
    </aside>
  );
}