/** 首页统计明细：待办 / 进行中任务 / 待审核成果 */

import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import type { HomeItem } from '../types';
import { IconList } from '../icons';
import './StatDetailView.css';

type Kind = 'todo' | 'active' | 'review';

const TABS: Array<{ value: Kind; label: string }> = [
  { value: 'todo', label: '待办事项' },
  { value: 'active', label: '进行中任务' },
  { value: 'review', label: '待审核成果' },
];

const SUGGESTIONS: Record<Kind, string> = {
  todo: '优先处理已逾期期限；材料解析失败可进入「材料管理」重试，完成后待办会自动减少。',
  active: '任务正在后台执行，可进入「任务中心」查看进度；失败任务可在对应功能页重新发起。',
  review: '确认前先核对正文引用与来源；研究摘要、合同审查、诉讼文书分别在对应功能页打开后确认。',
};

function formatTime(value: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 16).replace('T', ' ');
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

interface Props {
  initialKind?: Kind;
  onBack: () => void;
}

export default function StatDetailView({ initialKind = 'todo', onBack }: Props) {
  const [kind, setKind] = useState<Kind>(initialKind);
  const [items, setItems] = useState<HomeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (nextKind: Kind) => {
    setLoading(true);
    try {
      const result = await api.homeItems(nextKind, 200);
      setItems(result.items);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '明细加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(kind);
  }, [kind, load]);

  return (
    <main className="stat-detail-main">
      <header className="stat-detail-head">
        <div>
          <button className="stat-detail-back" type="button" onClick={onBack}>
            ← 返回概览
          </button>
          <h1 className="page-heading">
            <IconList size={20} />
            事项明细
          </h1>
          <p>按当前状态汇总；可切换页签查看不同事项。</p>
        </div>
        <span className="stat-detail-count">{items.length} 项</span>
      </header>

      <div className="stat-detail-tabs" role="tablist">
        {TABS.map(tab => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={kind === tab.value}
            className={`stat-detail-tab ${kind === tab.value ? 'active' : ''}`}
            onClick={() => setKind(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && <div className="view-error" role="alert">{error}</div>}

      {loading ? (
        <div className="stat-detail-empty">加载中…</div>
      ) : items.length === 0 ? (
        <div className="stat-detail-empty">暂无事项。</div>
      ) : (
        <div className="stat-detail-table-wrap">
          <table className="stat-detail-table">
            <thead>
              <tr>
                <th>序号</th>
                <th>事项名称</th>
                <th>类型</th>
                <th>关联案件</th>
                <th>开始时间</th>
                <th>完成时间</th>
                <th>当前状态</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={item.id}>
                  <td>{index + 1}</td>
                  <td className="stat-detail-name">{item.name}</td>
                  <td>{item.item_type}</td>
                  <td>{item.case_name}</td>
                  <td>{formatTime(item.start_at)}</td>
                  <td>{formatTime(item.end_at)}</td>
                  <td>
                    <span className={`stat-detail-status ${item.status}`}>{item.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="stat-detail-tip">
        <strong>建议</strong>
        <span>{SUGGESTIONS[kind]}</span>
      </div>
    </main>
  );
}
