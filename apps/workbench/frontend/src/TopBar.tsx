import React, { ReactNode } from 'react';
import './TopBar.css';

interface TopBarProps {
  title: string;
  subtitle?: string;
  rightActions?: ReactNode;
  className?: string;
}

export default function TopBar({ title, subtitle, rightActions, className = '' }: TopBarProps) {
  return (
    <header className={`topbar ${className}`}>
      <div className="topbar-content">
        <div className="topbar-left">
          <h1 className="topbar-title">{title}</h1>
          {subtitle && <p className="topbar-subtitle">{subtitle}</p>}
        </div>
        {rightActions && <div className="topbar-right">{rightActions}</div>}
      </div>
    </header>
  );
}