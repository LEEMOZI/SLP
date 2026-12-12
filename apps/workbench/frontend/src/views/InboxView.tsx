/** 通知：事项卡片，支持已读、重要/一般、待办/在办/已完成 */

import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import type { InboxItem } from '../types';
import { IconBell } from '../icons';
import './InboxView.css';

interface Props {
  onUnreadChange?: (count: number) => void;
}

type FilterValue = '' | 'unread' | 'todo' | 'doing' | 'done';

const KIND_LABEL: Record<string, string> = {
  deadline: '期限',
  task: '任务',
  update: '更新',
  agent: '审批',
  manual: '提醒',
};

const STATUS_LABEL: Record<string, string> = {
  todo: '待办',
  doing: '在办',
  done: '已完成',
};

const FILTERS: Array<{ value: FilterValue; label: string }> = [
  { value: '', label: '全部' },
  { value: 'unread', label: '未读' },
  { value: 'todo', label: '待办' },
  { value: 'doing', label: '在办' },
  { value: 'done', label: '已完成' },
];

export default function InboxView({ onUnreadChange }: Props) {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<FilterValue>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(
    async (nextFilter: FilterValue) => {
      setLoading(true);
      try {
        const params =
          nextFilter === 'unread'
            ? { unreadOnly: true }
            : nextFilter
              ? { status: nextFilter }
              : {};
        const result = await api.listInboxItems(params);
        setItems(result.items);
        setUnread(result.unread);
        onUnreadChange?.(result.unread);
        setError('');
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '消息加载失败');
      } finally {
        setLoading(false);
      }
    },
    [onUnreadChange],
  );

  useEffect(() => {
    void (async () => {
      try {
        await api.refreshInboxItems();
      } catch {
        // 刷新失败不阻塞展示
      }
      await load('');
    })();
  }, []);

  async function handleRefresh() {
    try {
      await api.refreshInboxItems();
    } catch {
      // 忽略刷新失败，继续读取
    }
    await load(filter);
  }

  async function patch(item: InboxItem, payload: { priority?: string; status?: string; read?: boolean }) {
    setBusyId(item.id);
    try {
      await api.updateInboxItem(item.id, payload);
      await load(filter);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '更新失败');
    } finally {
      setBusyId(null);
    }
  }

  async function readAll() {
    try {
      await api.readAllInbox();
      await load(filter);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作失败');
    }
  }

  return (
    <div className="inbox-main">
      <header className="inbox-head">
        <div>
          <h1 className="page-heading">
            <IconBell size={20} />
            通知
            {unread > 0 && <span className="inbox-unread-badge">{unread}</span>}
          </h1>
          <p>软件更新、期限到期、待办与未完成任务</p>
        </div>
        <div className="inbox-head-actions">
          <button className="btn-secondary" type="button" onClick={() => void handleRefresh()}>
            刷新
          </button>
          <button
            className="btn-secondary"
            type="button"
            onClick={() => void readAll()}
            disabled={unread === 0}
          >
            全部已读
          </button>
        </div>
      </header>

      <div className="inbox-filters">
        {FILTERS.map(item => (
          <button
            key={item.value}
            type="button"
            className={`inbox-filter ${filter === item.value ? 'active' : ''}`}
            onClick={() => {
              setFilter(item.value);
              void load(item.value);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && <div className="view-error" role="alert">{error}</div>}

      {loading ? (
        <div className="inbox-empty">加载中…</div>
      ) : items.length === 0 ? (
        <div className="inbox-empty">暂无消息</div>
      ) : (
        <ul className="inbox-list">
          {items.map(item => (
            <li
              key={item.id}
              className={[
                'inbox-item',
                item.priority === 'important' ? 'important' : '',
                item.read ? '' : 'unread',
                item.status === 'done' ? 'done' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <div className="inbox-item-top">
                <span className={`inbox-kind ${item.kind}`}>{KIND_LABEL[item.kind] ?? item.kind}</span>
                <span className="inbox-item-title">{item.title}</span>
                {!item.read && <span className="inbox-dot" aria-label="未读" />}
              </div>
              {item.body && <p className="inbox-item-body">{item.body}</p>}
              <div className="inbox-item-actions">
                <button
                  type="button"
                  className={`inbox-chip ${item.priority === 'important' ? 'on' : ''}`}
                  disabled={busyId === item.id}
                  onClick={() =>
                    void patch(item, {
                      priority: item.priority === 'important' ? 'normal' : 'important',
                    })
                  }
                >
                  {item.priority === 'important' ? '重要' : '设为重要'}
                </button>

                <div className="inbox-status-group">
                  {(['todo', 'doing', 'done'] as const).map(status => (
                    <button
                      key={status}
                      type="button"
                      className={`inbox-status ${item.status === status ? 'active' : ''}`}
                      disabled={busyId === item.id}
                      onClick={() => void patch(item, { status })}
                    >
                      {STATUS_LABEL[status]}
                    </button>
                  ))}
                </div>

                {!item.read && (
                  <button
                    type="button"
                    className="inbox-chip"
                    disabled={busyId === item.id}
                    onClick={() => void patch(item, { read: true })}
                  >
                    标记已读
                  </button>
                )}
                <span className="inbox-time">{item.created_at.slice(5, 16).replace('T', ' ')}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
