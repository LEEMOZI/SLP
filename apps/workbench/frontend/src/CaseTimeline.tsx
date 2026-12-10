import { useEffect, useState } from 'react';
import { api } from './api';
import type { TimelineEvent } from './types';

interface Props {
  caseId: string;
  refreshToken: number;
}

const TYPE_ICONS: Record<string, string> = {
  'case.created': '📁',
  'case.archived': '🗄️',
  'material.uploaded': '📄',
  'material.parsed': '🧾',
  'consultation.created': '💬',
  'summary.created': '📝',
  'summary.confirmed': '✅',
  'review.created': '📋',
  'review.confirmed': '✅',
  'litigation.created': '⚖️',
  'litigation.confirmed': '✅',
  'delivery.exported': '📦',
};

function iconFor(type: string) {
  if (TYPE_ICONS[type]) return TYPE_ICONS[type];
  const prefix = type.split('.')[0];
  return TYPE_ICONS[`${prefix}.created`] || '•';
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function CaseTimeline({ caseId, refreshToken }: Props) {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!caseId) return;
    let current = true;
    setLoading(true);
    api
      .caseTimeline(caseId, 0, 15)
      .then(page => {
        if (!current) return;
        setEvents(page.items);
        setNextCursor(page.next_cursor);
        setError('');
      })
      .catch(cause => {
        if (current) setError(cause instanceof Error ? cause.message : '时间线加载失败');
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [caseId, refreshToken]);

  async function loadMore() {
    if (nextCursor === null) return;
    setLoadingMore(true);
    try {
      const page = await api.caseTimeline(caseId, nextCursor, 15);
      setEvents(current => [...current, ...page.items]);
      setNextCursor(page.next_cursor);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '时间线加载失败');
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className="panel timeline-panel" aria-label="案件时间线">
      <header className="panel-section-heading">
        <h4>案件时间线</h4>
        <span>{loading ? '加载中…' : `最近 ${events.length} 条事件`}</span>
      </header>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {!loading && events.length === 0 ? (
        <div className="empty-state compact">暂无事件。</div>
      ) : (
        <ul className="timeline-list">
          {events.map(event => (
            <li key={event.id} className="timeline-item">
              <span className="timeline-icon" aria-hidden>
                {iconFor(event.type)}
              </span>
              <div className="timeline-body">
                <strong>{event.title}</strong>
                <span>
                  {formatTime(event.at)} · {event.type}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <button
          className="button secondary"
          type="button"
          onClick={() => void loadMore()}
          disabled={loadingMore}
        >
          {loadingMore ? '正在加载…' : '加载更多'}
        </button>
      )}
    </section>
  );
}
