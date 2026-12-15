import { useState } from 'react';
import type { WorkspaceAgentExecutionEvent } from './types';

interface Props {
  events: WorkspaceAgentExecutionEvent[];
  running?: boolean;
}

const EVENT_LABELS: Record<string, { label: string; tone: string }> = {
  run_started: { label: '开始', tone: 'neutral' },
  plan: { label: '执行计划', tone: 'plan' },
  tool_call: { label: '工具调用', tone: 'tool' },
  tool_result: { label: '工具结果', tone: 'tool' },
  model_call: { label: '模型调用', tone: 'model' },
  model_result: { label: '结构化输出', tone: 'success' },
  run_completed: { label: '完成', tone: 'success' },
  run_failed: { label: '失败', tone: 'error' },
  run_cancelled: { label: '取消', tone: 'error' },
  progress: { label: '进度', tone: 'neutral' },
};

function payloadDetail(event: WorkspaceAgentExecutionEvent): string {
  const payload = event.payload || {};
  if (event.type === 'plan') {
    const steps = Array.isArray(payload.steps) ? payload.steps : [];
    return steps.length ? steps.map(String).join(' → ') : '';
  }
  if (event.type === 'tool_call') {
    const args = payload.args;
    if (!args || typeof args !== 'object') return '';
    return Object.entries(args as Record<string, unknown>)
      .filter(([, value]) => value !== '' && value !== null && value !== undefined)
      .map(([key, value]) => `${key}=${String(value).slice(0, 80)}`)
      .join(' · ');
  }
  if (event.type === 'tool_result') {
    const count = Number(payload.count ?? 0);
    const handles = Array.isArray(payload.handles) ? payload.handles.map(String) : [];
    const warning = typeof payload.warning === 'string' ? payload.warning : '';
    const base = handles.length ? `${count} 条（${handles.join('、')}）` : `${count} 条`;
    return warning ? `${base} · ${warning}` : base;
  }
  if (event.type === 'model_call') {
    return `模型 ${String(payload.model || '默认')} · 输入来源 ${Number(payload.source_count ?? 0)} 条`;
  }
  if (event.type === 'model_result') {
    const parts = [
      `${Number(payload.section_count ?? 0)} 个章节`,
      `${Number(payload.source_count ?? 0)} 条来源`,
    ];
    if (payload.actual_model) parts.push(String(payload.actual_model));
    if (payload.mode) parts.push(`模式 ${String(payload.mode)}`);
    return parts.join(' · ');
  }
  return '';
}

export default function AgentExecutionTrace({ events, running = false }: Props) {
  const [open, setOpen] = useState(true);
  if (!events.length && !running) return null;
  const steps = events.filter(event => event.type !== 'run_completed' && event.type !== 'run_started');
  return (
    <section className={`agent-execution-trace ${running ? 'running' : 'done'}`}>
      <button
        type="button"
        className="agent-execution-head"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
      >
        <span className={`agent-execution-dot ${running ? 'spin' : ''}`} />
        <strong>{running ? '正在执行任务' : '执行过程'}</strong>
        <span className="agent-execution-count">
          {running ? `${events.length} 个事件` : `${steps.length || events.length} 步`}
        </span>
        <span className="agent-execution-chevron">{open ? '收起' : '展开'}</span>
      </button>
      {open && (
        <ol className="agent-execution-events">
          {events.map((event, index) => {
            const meta = EVENT_LABELS[event.type] || { label: event.type, tone: 'neutral' };
            const detail = payloadDetail(event);
            return (
              <li key={`${event.id ?? event.sequence ?? index}-${event.type}`} className={`tone-${meta.tone}`}>
                <span className="agent-execution-badge">{meta.label}</span>
                <div className="agent-execution-body">
                  <span className="agent-execution-message">{event.message}</span>
                  {detail && <small>{detail}</small>}
                </div>
              </li>
            );
          })}
          {running && (
            <li className="agent-execution-pending">
              <span className="agent-execution-badge">执行中</span>
              <div className="agent-execution-body">
                <span className="agent-execution-message">等待下一步结果…</span>
              </div>
            </li>
          )}
        </ol>
      )}
    </section>
  );
}
