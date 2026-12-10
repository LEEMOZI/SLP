import React, { ReactNode } from 'react';
import './Sidebar.css';

interface SidebarProps {
  children?: ReactNode;
  className?: string;
}

export default function Sidebar({ children, className = '' }: SidebarProps) {
  return (
    <aside className={`sidebar ${className}`}>
      {children}
    </aside>
  );
}
