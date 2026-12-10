import { useState } from 'react';
import type { TaskItem, TaskStatus, TaskDetail } from './types';
import type { CaseItem } from './types';

const statusLabels: Record<TaskStatus, string> = {
  queued: '排队中',
  running: '运行中',
  completed: '已完成',
  partial: '部分完成',
  failed: '失败',
  cancelled: '已取消',
  recovery_pending: '状态待恢复',
};

const statusIcons: Record<TaskStatus, string> = {
  queued: '⏳',
  running: '▶',
  completed: '✓',
  partial: '◐',
  failed: '✗',
  cancelled: '⊘',
  recovery_pending: '?',
};

const taskTypeLabels: Record<string, string> = {
  demo: '隔离演示',
  search: '统一检索',
  parse: '材料解析',
  generation: '内容生成',
  summarize: '研究摘要',
  contract_review: '合同审查',
  litigation_draft: '诉讼文书',
  legal_research: '法律研究',
};

function formatElapsed(start: string, end: string | null, active: boolean, fallback: string) {
  const startTime = new Date(start).getTime();
  const endTime = end
    ? new Date(end).getTime()
    : active
      ? Date.now()
      : new Date(fallback).getTime();
  const seconds = Math.max(0, Math.floor((endTime - startTime) / 1000));
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分 ${seconds % 60} 秒`;
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
}

function taskElapsed(task: TaskItem) {
  if (task.status === 'recovery_pending') return '待确认';
  return formatElapsed(
    task.started_at || task.created_at,
    task.finished_at,
    task.status === 'queued' || task.status === 'running',
    task.updated_at
  );
}

interface TaskCardProps {
  task: TaskItem;
  caseName?: string;
  onRetry?: (task: TaskItem) => void;
  onCancel?: (task: TaskItem) => void;
  onExpand?: (taskId: string) => void;
  expanded?: boolean;
  compact?: boolean;
}

export default function TaskCard({
  task,
  caseName,
  onRetry,
  onCancel,
  onExpand,
  expanded,
  compact = false,
}: TaskCardProps) {
  const [showHistory, setShowHistory] = useState(false);

  const handleRetry = () => {
    if (onRetry) {
      onRetry(task);
    }
  };

  const handleCancel = () => {
    if (onCancel) {
      onCancel(task);
    }
  };

  const handleExpand = () => {
    if (onExpand) {
      onExpand(task.id);
    }
    setShowHistory(!showHistory);
  };

  const taskTypeLabel = taskTypeLabels[task.task_type] || task.task_type;
  const statusLabel = statusLabels[task.status] || task.status;
  const statusIcon = statusIcons[task.status] || '•';

  return (
    <article className={`task-card ${compact ? 'compact' : ''}`} key={task.id}>
      {/* 卡片头部 */}
      <div className="task-card-top">
        <div className="task-title-group">
          <span className="task-type">{taskTypeLabel}</span>
          <h3>{task.title}</h3>
        </div>
        <div className="task-card-header-right">
          <span className={`task-status ${task.status}`} title={`状态：${statusLabel}`}>
            {statusIcon} {statusLabel}
          </span>
          {caseName && (
            <span className="task-case-name" title={`案件：${caseName}`}>
              {caseName}
            </span>
          )}
        </div>
      </div>

      {/* 卡片元数据 */}
      <div className="task-meta">
        <span>执行次数：第 {task.attempt_number} 次</span>
        <span>已用时 {taskElapsed(task)}</span>
        {task.model_role && <span>模型角色：{task.model_role}</span>}
      </div>

      {/* 卡片进度 */}
      {task.progress !== null && (
        <div
          className="task-progress"
          role="progressbar"
          aria-valuenow={task.progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${task.title}进度`}
        >
          <div className="task-progress-track">
            <i style={{ width: `${task.progress}%` }} />
          </div>
          <span>{task.progress}%</span>
        </div>
      )}

      {/* 卡片阶段 */}
      <div className="task-stage">
        <strong>{task.current_stage}</strong>
        <span>{task.progress_detail}</span>
      </div>

      {/* 卡片错误信息 */}
      {task.error && (
        <p className="task-error" title={task.error}>
          {task.error}
        </p>
      )}

      {/* 卡片操作按钮 */}
      <div className="task-actions">
        <button className="button secondary" type="button" onClick={handleExpand}>
          {showHistory ? '收起历史' : '执行历史'}
        </button>
        {(task.status === 'queued' || task.status === 'running') && (
          <button
            className="button danger-quiet"
            type="button"
            disabled={task.cancel_requested}
            onClick={handleCancel}
          >
            {task.cancel_requested ? '等待取消' : '取消任务'}
          </button>
        )}
        {['failed', 'partial', 'cancelled', 'recovery_pending'].includes(task.status) &&
          onRetry && (
            <button className="button primary" type="button" onClick={handleRetry}>
              重试任务
            </button>
          )}
      </div>

      {/* 执行历史展开内容 */}
      {showHistory && (
        <div className="task-history">
          <details className="snapshot-details">
            <summary>当前输入快照</summary>
            <pre>{JSON.stringify(task.input_snapshot || {}, null, 2)}</pre>
          </details>
          {task.result && <pre className="task-result">{JSON.stringify(task.result, null, 2)}</pre>}
          <h4>执行记录</h4>
          <div className="empty-state compact">执行历史需通过任务详情获取</div>
        </div>
      )}
    </article>
  );
}
