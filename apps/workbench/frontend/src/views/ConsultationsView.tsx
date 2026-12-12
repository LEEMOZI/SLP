/** 法律咨询：录入咨询、关联客户、转案件 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../api';
import type { ClientItem, ConsultationItem } from '../types';
import { IconUsers } from '../icons';
import './ConsultationsView.css';

type StatusFilter = 'open' | 'converted' | 'all';

const TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'open', label: '进行中' },
  { value: 'converted', label: '已转案件' },
  { value: 'all', label: '全部' },
];

const STATUS_LABELS: Record<string, string> = {
  open: '进行中',
  converted: '已转案件',
  closed: '已关闭',
};

interface Props {
  initialTitle?: string;
  initialSummary?: string;
  onInitialConsumed?: () => void;
  onConverted?: (caseId: string) => void;
}

function formatTime(value: string): string {
  if (!value) return '';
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

export default function ConsultationsView({
  initialTitle,
  initialSummary,
  onInitialConsumed,
  onConverted,
}: Props) {
  const [items, setItems] = useState<ConsultationItem[]>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [filter, setFilter] = useState<StatusFilter>('open');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [clientId, setClientId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);
  const seedConsumed = useRef(false);

  const load = useCallback(async (nextFilter: StatusFilter) => {
    setLoading(true);
    try {
      const result = await api.listConsultations(
        nextFilter === 'all' ? undefined : nextFilter,
      );
      setItems(result.items);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '咨询列表加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(filter);
  }, [filter, load]);

  useEffect(() => {
    void api
      .listClients()
      .then(result => setClients(result.items))
      .catch(() => setClients([]));
  }, []);

  useEffect(() => {
    if (!initialTitle || seedConsumed.current) return;
    seedConsumed.current = true;
    setTitle(initialTitle);
    if (initialSummary) setSummary(initialSummary);
    onInitialConsumed?.();
    const timer = window.setTimeout(() => titleRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [initialTitle, initialSummary, onInitialConsumed]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    const text = title.trim();
    if (!text) return;
    setBusy(true);
    try {
      const created = await api.createConsultation({
        title: text,
        summary: summary.trim(),
        client_id: clientId || null,
      });
      setTitle('');
      setSummary('');
      setNotice(`已创建咨询：${created.title}`);
      setError('');
      if (filter !== 'open') {
        setFilter('open');
      } else {
        await load('open');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '创建咨询失败');
      setNotice('');
    } finally {
      setBusy(false);
    }
  }

  async function handleConvert(item: ConsultationItem) {
    if (!window.confirm(`将咨询“${item.title}”转为案件？`)) return;
    setBusyId(item.id);
    try {
      const created = await api.convertConsultation(item.id);
      setNotice(`已转为案件：${created.name}`);
      setError('');
      await load(filter);
      onConverted?.(created.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '咨询转案件失败');
      setNotice('');
    } finally {
      setBusyId(null);
    }
  }

  const clientName = (id: string | null) =>
    id ? clients.find(item => item.id === id)?.name : undefined;

  return (
    <main className="consultations-main">
      <header className="consultations-head">
        <div>
          <span className="eyebrow">LEGAL CONSULTATION</span>
          <h1 className="page-heading">
            <IconUsers size={20} />
            法律咨询
          </h1>
          <p>录入咨询问题，沉淀沟通记录；需要立案时可直接转为案件。</p>
        </div>
        <span className="consultations-count">{items.length} 条</span>
      </header>

      <form className="consultation-create" onSubmit={event => void handleCreate(event)}>
        <label className="consultation-field grow">
          <span>咨询问题</span>
          <input
            ref={titleRef}
            className="text-input"
            value={title}
            onChange={event => setTitle(event.target.value)}
            placeholder="例如：员工拒签劳动合同应如何处理？"
            maxLength={160}
            disabled={busy}
          />
        </label>
        <label className="consultation-field">
          <span>关联客户（可选）</span>
          <select
            className="text-input"
            value={clientId}
            onChange={event => setClientId(event.target.value)}
            disabled={busy}
          >
            <option value="">不关联客户</option>
            {clients.map(client => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </label>
        <label className="consultation-field full">
          <span>补充说明（可选）</span>
          <textarea
            className="text-input"
            rows={2}
            value={summary}
            onChange={event => setSummary(event.target.value)}
            placeholder="记录事实背景、客户诉求或待核实事项"
            maxLength={5000}
            disabled={busy}
          />
        </label>
        <div className="consultation-form-actions">
          <button className="btn-primary" type="submit" disabled={busy || !title.trim()}>
            {busy ? '创建中…' : '创建咨询'}
          </button>
        </div>
      </form>

      {(error || notice) && (
        <div className={`message ${error ? 'error' : 'success'}`} role={error ? 'alert' : 'status'}>
          <span>{error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
            }}
            aria-label="关闭提示"
          >
            ×
          </button>
        </div>
      )}

      <div className="consultation-tabs" role="tablist" aria-label="咨询状态">
        {TABS.map(tab => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={filter === tab.value}
            className={`consultation-tab ${filter === tab.value ? 'active' : ''}`}
            onClick={() => setFilter(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="consultations-empty">加载中…</div>
      ) : items.length === 0 ? (
        <div className="consultations-empty">
          {filter === 'open'
            ? '暂无进行中的咨询。'
            : filter === 'converted'
              ? '暂无已转案件的咨询。'
              : '暂无咨询记录。'}
        </div>
      ) : (
        <ul className="consultations-list">
          {items.map(item => (
            <li key={item.id} className="consultation-card">
              <div className="consultation-card-head">
                <span className={`consultation-status ${item.status}`}>
                  {STATUS_LABELS[item.status] ?? item.status}
                </span>
                <strong>{item.title}</strong>
                <span className="consultation-time">{formatTime(item.updated_at)}</span>
              </div>
              {item.summary && <p className="consultation-summary">{item.summary}</p>}
              <div className="consultation-card-foot">
                <span className="consultation-meta">
                  {clientName(item.client_id) ?? '未关联客户'}
                  {item.case_id ? ' · 已关联案件' : ''}
                </span>
                {item.status === 'open' && (
                  <button
                    className="consultation-convert"
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleConvert(item)}
                  >
                    {busyId === item.id ? '转换中…' : '转为案件'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
