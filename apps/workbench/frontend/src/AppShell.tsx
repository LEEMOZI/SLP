import React, { ReactNode } from 'react';
import './AppShell.css';

interface AppShellProps {
  sidebar: ReactNode;
  topbar: ReactNode;
  children: ReactNode;
  className?: string;
}

export default function AppShell({ sidebar, topbar, children, className = '' }: AppShellProps) {
  return (
    <div className={`app-shell ${className}`}>
      {sidebar}
      <div className="app-shell-main">
        {topbar}
        <main className="app-shell-content">
          {children}
        </main>
      </div>
    </div>
  );
}