import React, { useState, useEffect, useRef } from 'react';

interface Command {
  id: string;
  label: string;
  description: string;
  action: () => void;
  shortcut?: string;
}

interface LegalCommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  commands: Command[];
  className?: string;
}

export default function LegalCommandPalette({
  isOpen,
  onClose,
  commands,
  className = '',
}: LegalCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Handle Cmd+K to open
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        // Open would be handled by parent
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Close on Esc
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => Math.min(prev + 1, commands.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (commands[selectedIndex]) {
          commands[selectedIndex].action();
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, commands, selectedIndex, onClose]);

  const filteredCommands = commands.filter((cmd) =>
    cmd.label.toLowerCase().includes(query.toLowerCase()) ||
    cmd.description.toLowerCase().includes(query.toLowerCase())
  );

  if (!isOpen) return null;

  return (
    <div
      className={`legal-command-palette ${className}`}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(15, 23, 42, 0.5)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backdropFilter: 'blur(4px)',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: 'min(500px, 90vw)',
          background: '#FFFFFF',
          borderRadius: '16px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.2)',
          overflow: 'hidden',
          animation: 'fadeIn 0.15s ease',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #E2E8F0',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#1E3A8A"
              strokeWidth="2"
            >
              <path d="M21 21L16.65 16.65" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="11" cy="11" r="8" />
            </svg>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              placeholder="输入命令或搜索..."
              style={{
                flex: 1,
                border: 'none',
                background: 'transparent',
                fontSize: '16px',
                color: '#1E3A8A',
                outline: 'none',
              }}
            />
            <span
              style={{
                fontSize: '11px',
                color: '#94A3B8',
                background: '#F1F5F9',
                padding: '4px 8px',
                borderRadius: '6px',
              }}
            >
              ⌘K
            </span>
          </div>
        </div>

        {/* Results List */}
        <ul
          ref={listRef}
          style={{
            listStyle: 'none',
            margin: 0,
            padding: '8px 0',
            maxHeight: '400px',
            overflowY: 'auto',
          }}
        >
          {filteredCommands.length === 0 ? (
            <li
              style={{
                padding: '20px',
                textAlign: 'center',
                color: '#94A3B8',
              }}
            >
              未找到匹配的命令
            </li>
          ) : (
            filteredCommands.map((cmd, idx) => (
              <li
                key={cmd.id}
                onClick={() => {
                  cmd.action();
                  onClose();
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                style={{
                  padding: '12px 20px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                  background: idx === selectedIndex ? '#EFF6FF' : 'transparent',
                }}
              >
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 500,
                    color: idx === selectedIndex ? '#1E3A8A' : '#1E3A8A',
                  }}
                >
                  {cmd.label}
                </div>
                <div
                  style={{
                    fontSize: '12px',
                    color: idx === selectedIndex ? '#64748B' : '#64748B',
                  }}
                >
                  {cmd.description}
                </div>
                {cmd.shortcut && (
                  <div
                    style={{
                      fontSize: '10px',
                      color: '#94A3B8',
                    }}
                  >
                    {cmd.shortcut}
                  </div>
                )}
              </li>
            ))
          )}
        </ul>

        {/* Footer */}
        <div
          style={{
            padding: '12px 20px',
            background: '#F8FAFC',
            borderTop: '1px solid #E2E8F0',
            fontSize: '11px',
            color: '#94A3B8',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>{filteredCommands.length} 个结果</span>
          <div style={{ display: 'flex', gap: '12px' }}>
            <span>↑↓ 选择</span>
            <span>Enter 执行</span>
            <span>Esc 关闭</span>
          </div>
        </div>
      </div>
    </div>
  );
}