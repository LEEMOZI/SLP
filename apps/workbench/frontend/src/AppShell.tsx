import React, { ReactNode } from 'react';
import './AppShell.css';

interface AppShellProps {
  sidebar: ReactNode;
  topbar: ReactNode;
  children: ReactNode;
  /** 右侧上下文栏；不传则不渲染，中间区占满 */
  rightPane?: ReactNode;
  className?: string;
}

export default function AppShell({
  sidebar,
  topbar,
  children,
  rightPane,
  className = '',
}: AppShellProps) {
  return (
    <div className={`app-shell ${className}`}>
      {sidebar}
      <div className="app-shell-main">
        {topbar}
        <div className="app-body">
          <main className="app-shell-content">{children}</main>
          {rightPane}
        </div>
      </div>
    </div>
  );
}
