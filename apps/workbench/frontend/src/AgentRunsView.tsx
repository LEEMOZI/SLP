import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiRequestError } from './api';
import AgentRuntimeSettingsCard from './AgentRuntimeSettingsCard';
import {
  IconActivity,
  IconArrowRight,
  IconCheck,
  IconClock,
  IconFileText,
  IconRefresh,
  IconScale,
} from './icons';
import type {
  AgentRun,
  AgentRunDetail,
  AgentRunList,
  AgentRunStatus,
  CaseItem,
} from './types';
import './AgentRunsView.css';

interface Props {
  cases: CaseItem[];
  onOpenResource: (run: AgentRun) => void;
  onNotify?: (message: string, isError?: boolean) => void;
}

const STATUS_LABELS: Record<AgentRunStatus, string> = {
  queued: '排队中',
  running: '执行中',
  waiting_approval: '等待审批',
  approved: '已通过',
  rejected: '已驳回',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
  recovery_pending: '待恢复',
};

const STATUS_FILTERS: Array<{ value: AgentRunStatus | 'all'; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'waiting_approval', label: '等待审批' },
  { value: 'running', label: '执行中' },
  { value: 'approved', label: '已通过' },
  { value: 'failed', label: '失败' },
];

const WORKFLOW_LABELS: Record<string, string> = {
  contract_review: '合同审查',
  litigation_draft: '法律文书起草',
};

const WORKFLOW_ICONS: Record<string, typeof IconFileText> = {
  contract_review: IconFileText,
  litigation_draft: IconScale,
};

const EMPTY_COUNTS: Record<string, number> = {};
const PAGE_SIZES = [5, 10, 20] as const;
type PageSize = (typeof PAGE_SIZES)[number];
const DEFAULT_PAGE_SIZE: PageSize = 5;

function formatTime(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusClass(status: AgentRunStatus): string {
  if (status === 'waiting_approval') return 'waiting';
  if (status === 'approved' || status === 'completed') return 'done';
  if (status === 'rejected' || status === 'failed' || status === 'cancelled') return 'error';
  return 'running';
}

function runMetrics(run: AgentRun): string {
  const result = run.result || {};
  if (run.workflow === 'litigation_draft') {
    const parts = [
      typeof result.section_count === 'number' ? `${result.section_count} 章` : '',
      typeof result.evidence_count === 'number' ? `${result.evidence_count} 证据` : '',
      typeof result.authority_count === 'number' ? `${result.authority_count} 法条` : '',
    ].filter(Boolean);
    return parts.join(' · ') || '文书草稿';
  }
  const parts = [
    typeof result.risk_count === 'number' ? `${result.risk_count} 风险` : '',
    typeof result.high_risk_count === 'number' && result.high_risk_count > 0
      ? `${result.high_risk_count} 高危`
      : '',
    typeof result.authority_count === 'number' ? `${result.authority_count} 法条` : '',
  ].filter(Boolean);
  return parts.join(' · ') || '审查草稿';
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export default function AgentRunsView({ cases, onOpenResource, onNotify }: Props) {
  const [listing, setListing] = useState<AgentRunList | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(DEFAULT_PAGE_SIZE);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState<AgentRunStatus | 'all'>('all');
  const [workflowFilter, setWorkflowFilter] = useState('all');
  const [caseFilter, setCaseFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AgentRunDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [comment, setComment] = useState('');
  const [action, setAction] = useState<'approve' | 'reject' | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchBusy, setBatchBusy] = useState(false);

  const caseNames = useMemo(() => {
    const map = new Map<string, string>();
    cases.forEach(item => map.set(item.id, item.name));
    return map;
  }, [cases]);

  const load = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      try {
        const result = await api.listAgentRuns({
          status: statusFilter === 'all' ? undefined : statusFilter,
          workflow: workflowFilter === 'all' ? undefined : workflowFilter,
          caseId: caseFilter === 'all' ? undefined : caseFilter,
          limit: pageSize,
          offset: (page - 1) * pageSize,
        });
        setListing(result);
        setError('');
        const lastPage = Math.max(1, Math.ceil((result.total || 0) / pageSize));
        if (page > lastPage) setPage(lastPage);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Agent 运行列表加载失败');
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [statusFilter, workflowFilter, caseFilter, page, pageSize]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const hasActive = (listing?.items ?? []).some(
    run => run.status === 'queued' || run.status === 'running'
  );
  useEffect(() => {
    if (!hasActive) return;
    const timer = window.setInterval(() => void load(false), 2000);
    return () => window.clearInterval(timer);
  }, [hasActive, load]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let active = true;
    setDetailLoading(true);
    api
      .getAgentRun(selectedId)
      .then(result => {
        if (active) setDetail(result);
      })
      .catch(cause => {
        if (active) setError(cause instanceof Error ? cause.message : 'Agent 运行详情加载失败');
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  const counts = listing?.counts ?? EMPTY_COUNTS;
  const totalPages = Math.max(1, Math.ceil((listing?.total ?? 0) / pageSize));
  const safePage = Math.min(page, totalPages);
  const selectedRun = detail?.run ?? null;
  const waitingRuns = (listing?.items ?? []).filter(
    run => run.status === 'waiting_approval',
  );
  const selectedWaiting = waitingRuns.filter(run => selectedIds.has(run.id));

  function toggleSelected(runId: string, checked: boolean) {
    setSelectedIds(current => {
      const next = new Set(current);
      if (checked) next.add(runId);
      else next.delete(runId);
      return next;
    });
  }

  function toggleAllWaiting(checked: boolean) {
    setSelectedIds(checked ? new Set(waitingRuns.map(run => run.id)) : new Set());
  }

  async function batchDecide(decision: 'approve' | 'reject') {
    if (batchBusy || selectedWaiting.length === 0) return;
    setBatchBusy(true);
    setError('');
    const results = await Promise.allSettled(
      selectedWaiting.map(run => api.resumeAgentRun(run.id, decision, '')),
    );
    const succeeded = results.filter(item => item.status === 'fulfilled').length;
    const failed = results.length - succeeded;
    setNotice(
      `批量${decision === 'approve' ? '通过' : '驳回'}：成功 ${succeeded} 条${
        failed > 0 ? `，失败 ${failed} 条` : ''
      }`,
    );
    if (failed > 0) setError(`${failed} 条审批未完成，请查看具体运行的校验信息`);
    setSelectedIds(new Set());
    window.dispatchEvent(new Event('slp-inbox-changed'));
    await load(false);
    if (selectedId) {
      try {
        setDetail(await api.getAgentRun(selectedId));
      } catch {
        // 详情刷新失败不覆盖批量结果
      }
    }
    setBatchBusy(false);
  }

  function handleRuntimeNotify(message: string, isError?: boolean) {
    if (isError) {
      setError(message);
      setNotice('');
    } else {
      setNotice(message);
      setError('');
    }
    onNotify?.(message, isError);
  }

  async function decide(decision: 'approve' | 'reject') {
    if (!selectedRun || action !== null) return;
    setAction(decision);
    setError('');
    try {
      const updated = await api.resumeAgentRun(selectedRun.id, decision, comment.trim());
      setDetail(updated);
      setComment('');
      setNotice(decision === 'approve' ? '已确认采用该 Agent 草稿' : '已驳回该 Agent 草稿，草稿保留');
      onNotify?.(
        decision === 'approve' ? 'Agent 草稿已确认' : 'Agent 草稿已驳回',
        false
      );
      window.dispatchEvent(new Event('slp-inbox-changed'));
      await load(false);
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.issues.length > 0) {
        setError(`审批未通过：${cause.issues.map(issue => issue.message).join('；')}`);
      } else {
        setError(cause instanceof Error ? cause.message : '审批失败');
      }
    } finally {
      setAction(null);
    }
  }

  const warnings = selectedRun
    ? [
        ...stringList(selectedRun.result?.validation_warnings),
        ...stringList(selectedRun.result?.warnings),
      ]
    : [];
  const events = detail?.events ?? [];

  return (
    <section className="agent-runs-view" aria-labelledby="agent-runs-title">
      <header className="agent-runs-head">
        <div>
          <span className="eyebrow">AGENT RUNTIME</span>
          <h2 id="agent-runs-title" className="page-heading">
            <IconActivity size={20} />
            运行中心
          </h2>
          <p>查看合同审查与法律文书起草的运行状态、事件、审批队列及运行框架设置。</p>
        </div>
        <button className="button secondary" type="button" onClick={() => void load()}>
          <IconRefresh size={14} />
          刷新
        </button>
      </header>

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

      <div className="agent-runs-stats">
        {STATUS_FILTERS.map(filter => (
          <button
            key={filter.value}
            type="button"
            className={`agent-runs-stat ${statusFilter === filter.value ? 'active' : ''} ${
              filter.value === 'all' ? '' : `status-${filter.value}`
            }`}
            onClick={() => {
              setStatusFilter(filter.value);
              setPage(1);
            }}
          >
            <strong>
              {filter.value === 'all'
                ? Object.values(counts).reduce((sum, value) => sum + value, 0)
                : counts[filter.value] ?? 0}
            </strong>
            <span>{filter.label}</span>
          </button>
        ))}
      </div>

      <div className="agent-runs-toolbar">
        <label>
          <span>工作流</span>
          <select
            value={workflowFilter}
            onChange={event => {
              setWorkflowFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">全部工作流</option>
            <option value="contract_review">合同审查</option>
            <option value="litigation_draft">法律文书起草</option>
          </select>
        </label>
        <label>
          <span>案件</span>
          <select
            value={caseFilter}
            onChange={event => {
              setCaseFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">全部案件</option>
            {cases.map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.archived_at ? '（已归档）' : ''}
              </option>
            ))}
          </select>
        </label>
        <span className="agent-runs-total">
          共 {listing?.total ?? 0} 条{statusFilter === 'all' ? '' : `（${STATUS_LABELS[statusFilter]}）`}
        </span>
      </div>

      {waitingRuns.length > 0 && (
        <div className="agent-runs-batch">
          <label>
            <input
              type="checkbox"
              checked={selectedWaiting.length === waitingRuns.length}
              onChange={event => toggleAllWaiting(event.target.checked)}
            />
            全选等待审批（{waitingRuns.length}）
          </label>
          <span>已选 {selectedWaiting.length} 条</span>
          <button
            className="button primary"
            type="button"
            disabled={selectedWaiting.length === 0 || batchBusy}
            onClick={() => void batchDecide('approve')}
          >
            {batchBusy ? '处理中…' : '批量通过'}
          </button>
          <button
            className="button secondary"
            type="button"
            disabled={selectedWaiting.length === 0 || batchBusy}
            onClick={() => void batchDecide('reject')}
          >
            批量驳回
          </button>
        </div>
      )}

      <div className="agent-runs-layout">
        <div className="agent-runs-list">
          {loading ? (
            <div className="empty-state compact">正在加载 Agent 运行…</div>
          ) : (listing?.items.length ?? 0) === 0 ? (
            <div className="agent-runs-empty">
              <IconActivity size={26} />
              <strong>暂无 Agent 运行</strong>
              <span>在合同审查或法律文书起草模块中启动 Agent 后，这里会显示运行记录。</span>
            </div>
          ) : (
            listing?.items.map(run => {
              const WorkflowIcon = WORKFLOW_ICONS[run.workflow] ?? IconActivity;
              return (
                <div className="agent-run-row-wrap" key={run.id}>
                  {run.status === 'waiting_approval' && (
                    <input
                      type="checkbox"
                      className="agent-run-select"
                      aria-label={`选择 ${run.resource_title || run.id}`}
                      checked={selectedIds.has(run.id)}
                      onChange={event => toggleSelected(run.id, event.target.checked)}
                    />
                  )}
                  <button
                    type="button"
                    className={`agent-run-row ${selectedId === run.id ? 'selected' : ''}`}
                    onClick={() => setSelectedId(run.id)}
                  >
                    <span className={`agent-run-status ${statusClass(run.status)}`}>
                      {STATUS_LABELS[run.status]}
                    </span>
                    <span className="agent-run-icon">
                      <WorkflowIcon size={16} />
                    </span>
                    <span className="agent-run-main">
                      <strong>{run.resource_title || run.id.slice(0, 8)}</strong>
                      <span>
                        {WORKFLOW_LABELS[run.workflow] ?? run.workflow} ·{' '}
                        {caseNames.get(run.case_id) || '未知案件'} · {runMetrics(run)}
                      </span>
                    </span>
                    <span className="agent-run-time">
                      <IconClock size={12} />
                      {formatTime(run.updated_at)}
                    </span>
                    <IconArrowRight size={14} />
                  </button>
                </div>
              );
            })
          )}
          {listing && listing.total > 0 && (
            <div className="agent-runs-pagination">
              <label className="agent-runs-page-size">
                每页显示
                <select
                  value={pageSize}
                  aria-label="每页显示运行数"
                  onChange={event => {
                    setPageSize(Number(event.target.value) as PageSize);
                    setPage(1);
                  }}
                >
                  {PAGE_SIZES.map(size => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
                条
              </label>
              <div className="agent-runs-pager" role="group" aria-label="运行记录翻页">
                <button
                  type="button"
                  className="agent-runs-page-btn"
                  onClick={() => setPage(1)}
                  disabled={safePage <= 1}
                  aria-label="第一页"
                  title="第一页"
                >
                  «
                </button>
                <button
                  type="button"
                  className="agent-runs-page-btn"
                  onClick={() => setPage(current => Math.max(1, current - 1))}
                  disabled={safePage <= 1}
                  aria-label="上一页"
                  title="上一页"
                >
                  ‹
                </button>
                <span className="agent-runs-page-info">
                  第 {safePage} / {totalPages} 页
                </span>
                <button
                  type="button"
                  className="agent-runs-page-btn"
                  onClick={() => setPage(current => Math.min(totalPages, current + 1))}
                  disabled={safePage >= totalPages}
                  aria-label="下一页"
                  title="下一页"
                >
                  ›
                </button>
                <button
                  type="button"
                  className="agent-runs-page-btn"
                  onClick={() => setPage(totalPages)}
                  disabled={safePage >= totalPages}
                  aria-label="最后一页"
                  title="最后一页"
                >
                  »
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="agent-runs-detail">
          {!selectedId ? (
            <div className="agent-runs-empty compact">
              <IconActivity size={22} />
              <strong>选择一条运行</strong>
              <span>查看事件时间线、校验结果和审批操作。</span>
            </div>
          ) : detailLoading || !selectedRun ? (
            <div className="empty-state compact">正在加载运行详情…</div>
          ) : (
            <>
              <header className="agent-run-detail-head">
                <div>
                  <span className={`agent-run-status ${statusClass(selectedRun.status)}`}>
                    {STATUS_LABELS[selectedRun.status]}
                  </span>
                  <h3>{selectedRun.resource_title || 'Agent 运行'}</h3>
                  <p>
                    {WORKFLOW_LABELS[selectedRun.workflow] ?? selectedRun.workflow} ·{' '}
                    {caseNames.get(selectedRun.case_id) || '未知案件'} · 创建于{' '}
                    {formatTime(selectedRun.created_at)}
                  </p>
                </div>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => onOpenResource(selectedRun)}
                >
                  打开所在模块
                  <IconArrowRight size={14} />
                </button>
              </header>

              <div className="agent-run-detail-metrics">
                <span>{runMetrics(selectedRun)}</span>
                {typeof selectedRun.result?.version_number === 'number' && (
                  <span>草稿 v{selectedRun.result.version_number}</span>
                )}
                <span>{selectedRun.workflow === 'litigation_draft' ? '文书' : '审查'}草稿</span>
              </div>

              {warnings.length > 0 && (
                <div className="agent-run-warnings">
                  {warnings.slice(0, 8).map((warning, index) => (
                    <p key={`${warning}-${index}`}>{warning}</p>
                  ))}
                </div>
              )}

              {selectedRun.error && <p className="task-error">{selectedRun.error}</p>}

              {selectedRun.status === 'waiting_approval' && (
                <div className="agent-run-approval">
                  <p>
                    草稿已保存。确认后会执行现有确认校验，并把版本变为 confirmed；驳回则保留 draft。
                  </p>
                  <textarea
                    rows={2}
                    placeholder="审批意见（可选）"
                    value={comment}
                    onChange={event => setComment(event.target.value)}
                    disabled={action !== null}
                  />
                  <div>
                    <button
                      className="button primary"
                      type="button"
                      disabled={action !== null}
                      onClick={() => void decide('approve')}
                    >
                      {action === 'approve' ? '确认中…' : '确认并采用'}
                    </button>
                    <button
                      className="button secondary"
                      type="button"
                      disabled={action !== null}
                      onClick={() => void decide('reject')}
                    >
                      {action === 'reject' ? '驳回中…' : '驳回'}
                    </button>
                  </div>
                </div>
              )}

              {selectedRun.status === 'approved' && (
                <div className="agent-run-decision done">
                  <IconCheck size={14} /> 律师已确认，当前版本已变为 confirmed。
                </div>
              )}
              {selectedRun.status === 'rejected' && (
                <div className="agent-run-decision rejected">
                  律师已驳回，草稿保留，可在所在模块继续编辑或重新发起。
                </div>
              )}

              <h4 className="agent-run-events-title">事件时间线（{events.length}）</h4>
              <ol className="agent-run-events">
                {events.map(event => (
                  <li key={event.id}>
                    <span className="agent-run-event-type">{event.type}</span>
                    <span className="agent-run-event-node">{event.node || '—'}</span>
                    <span className="agent-run-event-message">{event.message}</span>
                    <time>{formatTime(event.created_at)}</time>
                  </li>
                ))}
              </ol>
            </>
          )}
        </aside>
      </div>

      <AgentRuntimeSettingsCard onNotify={handleRuntimeNotify} />
    </section>
  );
}
