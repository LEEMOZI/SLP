import React, { useState, useEffect } from 'react';

interface AgentTraceAccordionProps {
  trace?: {
    retrieved_laws?: Array<{
      law_name: string;
      article: number;
      text: string;
    }>;
    playbook_rules?: Array<{
      name: string;
      category: string;
      rule_text: string;
    }>;
    reasoning_summary?: string;
  };
  className?: string;
}

export default function AgentTraceAccordion({ trace, className = '' }: AgentTraceAccordionProps) {
  const [isOpen, setIsOpen] = useState(false);

  // Default to collapsed if no trace data
  useEffect(() => {
    if (trace) {
      setIsOpen(false); // 默认折叠
    }
  }, [trace]);

  if (!trace) {
    return (
      <div className={`agent-trace-accordion ${className}`} style={{
        padding: '12px 16px',
        background: '#F8FAFC',
        border: '1px solid #E2E8F0',
        borderRadius: '8px',
        fontSize: '13px',
        color: '#64748B',
      }}>
        本次审查未命中法条/规则
      </div>
    );
  }

  const hasLaws = (trace.retrieved_laws?.length || 0) > 0;
  const hasPlaybook = (trace.playbook_rules?.length || 0) > 0;
  const hasReasoning = !!trace.reasoning_summary;

  if (!hasLaws && !hasPlaybook && !hasReasoning) {
    return (
      <div className={`agent-trace-accordion ${className}`} style={{
        padding: '12px 16px',
        background: '#F8FAFC',
        border: '1px solid #E2E8F0',
        borderRadius: '8px',
        fontSize: '13px',
        color: '#64748B',
      }}>
        本次审查未命中法条/规则
      </div>
    );
  }

  return (
    <div className={`agent-trace-accordion ${className}`} style={{
      border: '1px solid #E2E8F0',
      borderRadius: '8px',
      overflow: 'hidden',
    }}>
      {/* 折叠头部 */}
      <div
        className="agent-trace-header"
        onClick={() => setIsOpen(!isOpen)}
        style={{
          padding: '10px 16px',
          background: '#F8FAFC',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          borderBottom: isOpen ? '1px solid #E2E8F0' : 'none',
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#64748B"
          strokeWidth="2"
          style={{
            transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
            transition: 'transform 0.15s ease',
          }}
        >
          <path d="M9 18L15 12L9 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span style={{ fontSize: '13px', color: '#475569', fontWeight: 500 }}>
          检索与推理过程
        </span>
        <span style={{ fontSize: '11px', color: '#94A3B8', marginLeft: 'auto' }}>
          {trace.retrieved_laws?.length || 0} 条法条
          {trace.playbook_rules?.length ? ` | ${trace.playbook_rules.length} 条规则` : ''}
        </span>
      </div>

      {/* 展开内容 */}
      {isOpen && (
        <div className="agent-trace-content" style={{
          padding: '12px 16px',
          background: '#FFFFFF',
        }}>
          {/* 法条检索结果 */}
          {hasLaws && (
            <div style={{ marginBottom: '12px' }}>
              <div style={{
                fontSize: '11px',
                fontWeight: 600,
                color: '#1E3A8A',
                marginBottom: '8px',
                paddingLeft: '4px',
                borderLeft: '2px solid #1E3A8A',
              }}>
                检索命中的法条
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {trace.retrieved_laws!.map((law, idx) => (
                  <div key={idx} style={{
                    padding: '10px',
                    background: '#F8FAFC',
                    borderRadius: '6px',
                    fontSize: '13px',
                    lineHeight: '1.6',
                  }}>
                    <div style={{ fontSize: '12px', fontWeight: 500, marginBottom: '4px' }}>
                      《{law.law_name}》第 {law.article} 条
                    </div>
                    <div style={{ color: '#475569' }}>{law.text}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Playbook 规则 */}
          {hasPlaybook && (
            <div style={{ marginBottom: '12px' }}>
              <div style={{
                fontSize: '11px',
                fontWeight: 600,
                color: '#1E3A8A',
                marginBottom: '8px',
                paddingLeft: '4px',
                borderLeft: '2px solid #1E3A8A',
              }}>
                Playbook 规则匹配
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {trace.playbook_rules!.map((rule, idx) => (
                  <div key={idx} style={{
                    padding: '10px',
                    background: '#F8FAFC',
                    borderRadius: '6px',
                    fontSize: '13px',
                    lineHeight: '1.6',
                  }}>
                    <div style={{ fontSize: '12px', fontWeight: 500, marginBottom: '4px' }}>
                      {rule.name} ({rule.category})
                    </div>
                    <div style={{ color: '#475569' }}>{rule.rule_text}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 推理摘要 */}
          {hasReasoning && (
            <div style={{ marginBottom: '12px' }}>
              <div style={{
                fontSize: '11px',
                fontWeight: 600,
                color: '#1E3A8A',
                marginBottom: '8px',
                paddingLeft: '4px',
                borderLeft: '2px solid #1E3A8A',
              }}>
                推理摘要
              </div>
              <div style={{
                padding: '10px',
                background: '#F8FAFC',
                borderRadius: '6px',
                fontSize: '13px',
                lineHeight: '1.6',
                color: '#475569',
              }}>
                {trace.reasoning_summary}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}