import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiRequestError } from './api';
import { IconCheck, IconClock, IconSparkles } from './icons';
import type { AgentRunDetail, AgentRunStatus, TaskDetail } from './types';
import './AgentRunCard.css';

export type AgentResourceType = 'review' | 'litigation';

interface Props {
  resourceType: AgentResourceType;
  resourceId: string;
  archived: boolean;
  resourceConfirmed?: boolean;
  onDraftReady?: () => void;
  onApproved?: () => void;
}

const RESOURCE_LABELS: Record<
  AgentResourceType,
  { title: string; intro: string; draft: string; action: string; retry: string }
> = {
  review: {
    title: 'Agent 合同审查',
    intro:
      'Agent 会依次执行条款锚点识别、法条检索、结构化风险分析、业务校验，并生成一份可复核的 draft；确认后才成为正式审查版本。',
    draft: '审查草稿',
    action: '用 Agent 审查',
    retry: '重新用 Agent 审查',
  },
  litigation: {
    title: 'Agent 法律文书起草',
    intro:
      'Agent 会依次执行法条检索、结构化起草、业务校验，并由 SLP 统一组装当事人、诉请、证据清单和落款；确认后才成为正式文书版本。',
    draft: '文书草稿',
    action: '用 Agent 起草',
    retry: '重新用 Agent 起草',
  },
};

type Busy = 'start' | 'approve' | 'reject' | 'refresh' | null;

const STATUS_LABEL: Record<AgentRunStatus, string> = {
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

function statusClass(status: AgentRunStatus): string {
  if (status === 'waiting_approval') return 'waiting';
  if (status === 'approved' || status === 'completed') return 'done';
  if (status === 'rejected' || status === 'failed' || status === 'cancelled') return 'error';
  return 'running';
}

function formatTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export default function AgentRunCard({
  resourceType,
  resourceId,
  archived,
  resourceConfirmed = false,
  onDraftReady,
  onApproved,
}: Props) {
  const labels = RESOURCE_LABELS[resourceType];
  const [run, setRun] = useState<AgentRunDetail | null>(null);
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [comment, setComment] = useState('');
  const [showEvents, setShowEvents] = useState(false);
  const closeStream = useRef<null | (() => void)>(null);
  const onDraftReadyRef = useRef(onDraftReady);

  useEffect(() => {
    onDraftReadyRef.current = onDraftReady;
  }, [onDraftReady]);

  useEffect(() => {
    if (!resourceConfirmed || !run || run.run.status !== 'waiting_approval') return;
    let cancelled = false;
    api
      .getAgentRun(run.run.id)
      .then(detail => {
        if (!cancelled) setRun(detail);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // 审查/文书页确认后同步 Agent 运行状态；run 只用于取当前 id，不参与触发。
  }, [resourceConfirmed]);

  useEffect(() => {
    let cancelled = false;
    setRun(null);
    setTask(null);
    setError('');
    setNotice('');
    setComment('');
    setShowEvents(false);
    const loadRun = resourceType === 'review' ? api.getReviewAgentRun : api.getLitigationAgentRun;
    loadRun(resourceId)
      .then(detail => {
        if (cancelled) return;
        setRun(detail);
        if (detail.run.status === 'waiting_approval') onDraftReadyRef.current?.();
      })
      .catch(cause => {
        if (cancelled) return;
        if (cause instanceof ApiRequestError && cause.status === 404) return;
        setError(cause instanceof Error ? cause.message : '加载 Agent 运行记录失败');
      });
    return () => {
      cancelled = true;
      closeStream.current?.();
      closeStream.current = null;
    };
  }, [resourceType, resourceId]);

  const waiting = run?.run.status === 'waiting_approval';
  const warnings = useMemo(() => {
    const result = run?.run.result || {};
    return [...stringList(result.validation_warnings), ...stringList(result.warnings)];
  }, [run]);
  const recentEvents = useMemo(() => (run ? run.events.slice(-8) : []), [run]);
  const versionNumber = run?.run.result?.version_number ?? run?.run.state.version_number;

  async function finishTask(taskId: string) {
    try {
      const detail = await api.getTask(taskId);
      setTask(detail);
      if (detail.status === 'queued' || detail.status === 'running') {
        window.setTimeout(() => void finishTask(taskId), 1200);
        return;
      }
      if (detail.status === 'failed') {
        setError(`Agent 审查失败：${detail.error || detail.progress_detail || '未知错误'}`);
        return;
      }
      if (detail.status === 'cancelled') {
        setNotice('Agent 审查已取消。');
        return;
      }
      const result = detail.result || {};
      const runId = typeof result.run_id === 'string' ? result.run_id : null;
      if (!runId) {
        setError('Agent 任务已结束，但未返回运行标识');
        return;
      }
      const runDetail = await api.getAgentRun(runId);
      setRun(runDetail);
      if (runDetail.run.status === 'waiting_approval') {
        setNotice('Agent 草稿已生成，请先阅读下方正文，再确认或驳回。');
        onDraftReady?.();
      } else if (runDetail.run.status === 'approved') {
        setNotice('Agent 审查已通过。');
        onApproved?.();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '加载 Agent 运行记录失败');
    } finally {
      setBusy(null);
    }
  }

  async function start() {
    if (archived || busy !== null) return;
    setBusy('start');
    setError('');
    setNotice('');
    setRun(null);
    setTask(null);
    try {
      const startAgent =
        resourceType === 'review' ? api.generateAgentReview : api.generateAgentLitigation;
      const created = await startAgent(
        resourceId,
        `agent-${resourceType}-${resourceId}-${Date.now()}`
      );
      setTask(created);
      closeStream.current?.();
      closeStream.current = api.streamTask(
        created.id,
        current => {
          setTask(current);
          if (current.status === 'failed') {
            setError(`Agent 审查失败：${current.error || current.progress_detail || '未知错误'}`);
          }
        },
        () => {
          closeStream.current = null;
          void finishTask(created.id);
        }
      );
    } catch (cause) {
      setBusy(null);
      setError(cause instanceof ApiRequestError ? cause.message : '启动 Agent 审查失败');
    }
  }

  async function decide(decision: 'approve' | 'reject') {
    if (!run || busy !== null) return;
    setBusy(decision);
    setError('');
    try {
      const updated = await api.resumeAgentRun(run.run.id, decision, comment.trim());
      setRun(updated);
      setNotice(decision === 'approve' ? '已确认并采用 Agent 草稿。' : '已驳回 Agent 草稿，草稿保留。');
      window.dispatchEvent(new Event('slp-inbox-changed'));
      if (decision === 'approve') onApproved?.();
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.issues.length > 0) {
        setError(`确认未通过：${cause.issues.map(issue => issue.message).join('；')}`);
      } else {
        setError(cause instanceof Error ? cause.message : '审批失败');
      }
    } finally {
      setBusy(null);
    }
  }

  async function refresh() {
    if (!run || busy !== null) return;
    setBusy('refresh');
    setError('');
    try {
      setRun(await api.getAgentRun(run.run.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '刷新失败');
    } finally {
      setBusy(null);
    }
  }

  const running = task !== null && (task.status === 'queued' || task.status === 'running');

  return (
    <section className="agent-review-card" aria-label={labels.title}>
      <header className="agent-review-head">
        <div className="agent-review-title">
          <IconSparkles size={14} />
          <span>{labels.title}</span>
          {run && (
            <span className={`agent-review-badge ${statusClass(run.run.status)}`}>
              {STATUS_LABEL[run.run.status]}
            </span>
          )}
        </div>
        <div className="agent-review-head-actions">
          {run && (
            <button
              className="agent-review-link"
              type="button"
              onClick={() => void refresh()}
              disabled={busy !== null}
            >
              {busy === 'refresh' ? '刷新中…' : '刷新'}
            </button>
          )}
          {run && recentEvents.length > 0 && (
            <button
              className="agent-review-link"
              type="button"
              onClick={() => setShowEvents(current => !current)}
            >
              {showEvents ? '收起事件' : `事件 ${run.events.length}`}
            </button>
          )}
        </div>
      </header>

      {notice && <div className="notice success compact">{notice}</div>}
      {error && (
        <div className="notice error compact" role="alert">
          {error}
        </div>
      )}

      {!run && !running && (
        <div className="agent-review-intro">
          <p>{labels.intro}</p>
          <button
            className="button primary"
            type="button"
            onClick={() => void start()}
            disabled={archived || busy !== null}
          >
            {busy === 'start' ? '启动中…' : labels.action}
          </button>
        </div>
      )}

      {running && task && (
        <div className="agent-review-running" aria-live="polite">
          <div className="agent-review-running-line">
            <span>{task.current_stage || '排队中'}</span>
            <span>{task.progress ?? 0}%</span>
          </div>
          <div className="agent-review-progress">
            <span style={{ width: `${task.progress ?? 5}%` }} />
          </div>
          <p>{task.progress_detail || 'Agent 正在执行…'}</p>
        </div>
      )}

      {run && !running && (
        <div className="agent-review-body">
          <div className="agent-review-summary">
            <span>
              {versionNumber ? `草稿 v${String(versionNumber)}` : labels.draft}
              {run.run.workflow === 'litigation_draft' ? (
                <>
                  {typeof run.run.result?.section_count === 'number'
                    ? ` · ${run.run.result.section_count} 个章节`
                    : ''}
                  {typeof run.run.result?.evidence_count === 'number'
                    ? ` · ${run.run.result.evidence_count} 项证据`
                    : ''}
                  {typeof run.run.result?.authority_count === 'number'
                    ? ` · ${run.run.result.authority_count} 条法条来源`
                    : ''}
                </>
              ) : (
                <>
                  {typeof run.run.result?.risk_count === 'number'
                    ? ` · ${run.run.result.risk_count} 条风险`
                    : ''}
                  {typeof run.run.result?.high_risk_count === 'number' &&
                  run.run.result.high_risk_count > 0
                    ? ` · ${run.run.result.high_risk_count} 条高危`
                    : ''}
                  {typeof run.run.result?.authority_count === 'number'
                    ? ` · ${run.run.result.authority_count} 条法条来源`
                    : ''}
                </>
              )}
            </span>
            <span className="agent-review-time">
              <IconClock size={12} />
              {formatTime(run.run.updated_at)}
            </span>
          </div>

          {warnings.length > 0 && (
            <ul className="agent-review-warnings">
              {warnings.slice(0, 6).map((warning, index) => (
                <li key={`${warning}-${index}`}>{warning}</li>
              ))}
            </ul>
          )}

          {waiting && (
            <div className="agent-review-approval">
              <p>
                草稿已保存。点击「确认并采用」会执行现有确认校验，并把该版本变为
                confirmed；驳回则保留 draft，便于继续手工修改。
              </p>
              <textarea
                rows={2}
                value={comment}
                placeholder="审批意见（可选）"
                onChange={event => setComment(event.target.value)}
                disabled={busy !== null}
              />
              <div className="agent-review-approval-actions">
                <button
                  className="button primary"
                  type="button"
                  onClick={() => void decide('approve')}
                  disabled={archived || busy !== null}
                >
                  {busy === 'approve' ? '确认中…' : '确认并采用'}
                </button>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => void decide('reject')}
                  disabled={archived || busy !== null}
                >
                  {busy === 'reject' ? '驳回中…' : '驳回'}
                </button>
              </div>
            </div>
          )}

          {run.run.status === 'approved' && (
            <div className="agent-review-result done">
              <IconCheck size={14} />
              <span>律师已确认，当前版本已变为 confirmed。</span>
            </div>
          )}
          {run.run.status === 'rejected' && (
            <div className="agent-review-result rejected">
              <span>律师已驳回，草稿保留，可继续手工编辑或重新生成。</span>
            </div>
          )}
          {run.run.status === 'failed' && run.run.error && (
            <div className="agent-review-result error">{run.run.error}</div>
          )}

          {['approved', 'rejected', 'failed', 'cancelled', 'recovery_pending'].includes(
            run.run.status
          ) && (
            <button
              className="button"
              type="button"
              onClick={() => void start()}
              disabled={archived || busy !== null}
            >
              {busy === 'start' ? '启动中…' : labels.retry}
            </button>
          )}

          {showEvents && (
            <ol className="agent-review-events">
              {recentEvents.map(event => (
                <li key={event.id}>
                  <span className="agent-review-event-node">{event.node || event.type}</span>
                  <span>{event.message}</span>
                  <time>{formatTime(event.created_at)}</time>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
