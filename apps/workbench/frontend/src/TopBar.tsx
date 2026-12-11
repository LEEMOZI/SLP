import React, { ReactNode } from 'react';
import './TopBar.css';

interface TopBarProps {
  title: string;
  /** 与标题同行的次要信息（案号、编号等） */
  meta?: ReactNode;
  subtitle?: string;
  rightActions?: ReactNode;
  className?: string;
}

export default function TopBar({ title, meta, subtitle, rightActions, className = '' }: TopBarProps) {
  return (
    <header className={`topbar ${className}`}>
      <div className="topbar-content">
        <div className="topbar-left">
          {(title || meta || subtitle) && (
            <h1 className="topbar-title">
              {title && <span className="topbar-title-text">{title}</span>}
              {meta && <span className="topbar-meta">{meta}</span>}
            </h1>
          )}
          {subtitle && <p className="topbar-subtitle">{subtitle}</p>}
        </div>
        {rightActions && <div className="topbar-right">{rightActions}</div>}
      </div>
    </header>
  );
}
