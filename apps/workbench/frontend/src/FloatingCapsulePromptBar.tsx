import React, { useState, useRef, useEffect } from 'react';

interface ContextInfo {
  currentClause?: string;
 立场?: string;
  playbook?: string;
}

interface FloatingCapsulePromptBarProps {
  context?: ContextInfo;
  onSend: (query: string) => Promise<void>;
  disabled?: boolean;
  className?: string;
}

export default function FloatingCapsulePromptBar({
  context,
  onSend,
  disabled = false,
  className = '',
}: FloatingCapsulePromptBarProps) {
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Auto-focus on mount
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  const handleSubmit = async () => {
    if (!inputValue.trim() || isSending || disabled) return;

    setError(null);
    setIsSending(true);

    try {
      await onSend(inputValue);
      setInputValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败');
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div
      className={`floating-capsule-prompt-bar ${className}`}
      style={{
        position: 'sticky',
        bottom: '12px',
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'min(600px, calc(100% - 32px))',
        zIndex: 50,
      }}
    >
      <div
        style={{
          background: 'rgba(255, 255, 255, 0.95)',
          backdropFilter: 'blur(4px)',
          border: '1px solid #E2E8F0',
          borderRadius: '16px',
          padding: '10px 12px',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.1)',
        }}
      >
        {/* 上下文胶囊 */}
        {context && (
          <div
            style={{
              display: 'flex',
              gap: '8px',
              marginBottom: '8px',
              flexWrap: 'wrap',
            }}
          >
            {context.currentClause && (
              <span
                style={{
                  padding: '4px 8px',
                  background: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  borderRadius: '6px',
                  fontSize: '11px',
                  color: '#1E40AF',
                }}
              >
                定位: {context.currentClause}
              </span>
            )}
            {context.立场 && (
              <span
                style={{
                  padding: '4px 8px',
                  background: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                  borderRadius: '6px',
                  fontSize: '11px',
                  color: '#166534',
                }}
              >
                立场: {context.立场}
              </span>
            )}
            {context.playbook && (
              <span
                style={{
                  padding: '4px 8px',
                  background: '#FEF3C7',
                  border: '1px solid #FDE68A',
                  borderRadius: '6px',
                  fontSize: '11px',
                  color: '#92400E',
                }}
              >
                Playbook: {context.playbook}
              </span>
            )}
          </div>
        )}

        {/* 输入框 */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            alignItems: 'flex-end',
          }}
        >
          <textarea
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入自然语言指令... (Enter 发送, Shift+Enter 换行)"
            disabled={disabled || isSending}
            rows={1}
            style={{
              flex: 1,
              padding: '10px 12px',
              border: '1px solid #E2E8F0',
              borderRadius: '10px',
              fontSize: '14px',
              lineHeight: '1.5',
              resize: 'none',
              maxHeight: '120px',
              background: '#FFFFFF',
              color: '#1E3A8A',
            }}
          />

          {/* 发送按钮 */}
          <button
            onClick={handleSubmit}
            disabled={disabled || isSending || !inputValue.trim()}
            style={{
              padding: '10px 16px',
              background: disabled || isSending || !inputValue.trim()
                ? '#E2E8F0'
                : '#1E3A8A',
              border: 'none',
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: 500,
              color: disabled || isSending || !inputValue.trim() ? '#94A3B8' : '#FFFFFF',
              cursor: disabled || isSending || !inputValue.trim() ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            {isSending ? '发送中...' : '发送'}
          </button>
        </div>

        {/* 错误提示 */}
        {error && (
          <div
            style={{
              marginTop: '8px',
              padding: '8px 12px',
              background: '#FEF2F2',
              border: '1px solid #FECACA',
              borderRadius: '8px',
              fontSize: '12px',
              color: '#991B1B',
            }}
          >
            {error}
          </div>
        )}
      </div>
    </div>
  );
}