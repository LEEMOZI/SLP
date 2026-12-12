/** H1 期限中心：前端页面 */

import React, { useState, useEffect } from 'react';
import { api } from '../api';
import { notifySystem } from '../notifications';
import type { Deadline, CaseItem } from '../types';
import DeadlineCalendar from '../DeadlineCalendar';
import ICloudCard from '../ICloudCard';
import { IconCalendar, IconClock } from '../icons';
import './DeadlinesView.css';

interface Props {
  onNotify: (message: string, isError?: boolean) => void;
}

export default function DeadlinesView({ onNotify }: Props) {
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filterCase, setFilterCase] = useState<string | null>(null);
  const [filterDate, setFilterDate] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCalendarSync, setShowCalendarSync] = useState(false);
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [newDeadline, setNewDeadline] = useState({
    case_id: '',
    title: '',
    due_date: '',
  });

  useEffect(() => {
    loadDeadlines();
    loadCases();
  }, []);

  const loadDeadlines = async () => {
    try {
      const result = await api.getReminders();
      setDeadlines(result);
      setLoadError('');
    } catch (error) {
      console.error('Failed to load deadlines:', error);
      setLoadError(error instanceof Error ? error.message : '加载失败');
    } finally {
      setLoading(false);
    }
  };

  const loadCases = async () => {
    try {
      const result = await api.listCases(false);
      setCases(result.items);
    } catch (error) {
      console.error('Failed to load cases:', error);
    }
  };

  const handleCreate = async () => {
    if (!newDeadline.case_id || !newDeadline.title || !newDeadline.due_date) {
      alert('请填写所有必填字段');
      return;
    }

    try {
      await api.createDeadline(newDeadline.case_id, {
        title: newDeadline.title,
        due_date: newDeadline.due_date,
      });
      setShowCreateModal(false);
      setNewDeadline({ case_id: '', title: '', due_date: '' });
      loadDeadlines();
    } catch (error) {
      console.error('Failed to create deadline:', error);
      alert('创建失败');
    }
  };

  const handleComplete = async (deadlineId: string) => {
    const target = deadlines.find(d => d.id === deadlineId);
    if (!target) return;
    try {
      await api.updateDeadline(target.case_id, deadlineId, { is_completed: true });
      loadDeadlines();
    } catch (error) {
      console.error('Failed to complete deadline:', error);
      alert('完成失败');
    }
  };

  const handleDelete = async (deadlineId: string) => {
    if (!confirm('确定要删除这个期限吗？')) return;
    const target = deadlines.find(d => d.id === deadlineId);
    if (!target) return;
    try {
      await api.deleteDeadline(target.case_id, deadlineId);
      loadDeadlines();
    } catch (error) {
      console.error('Failed to delete deadline:', error);
      alert('删除失败');
    }
  };

  const handleEdit = async (deadlineId: string) => {
    const deadline = deadlines.find(d => d.id === deadlineId);
    if (!deadline) return;

    const newTitle = prompt('修改标题:', deadline.title);
    if (newTitle === null) return;

    const newDueDate = prompt('修改截止日期 (YYYY-MM-DD):', deadline.due_date);
    if (newDueDate === null) return;

    try {
      await api.updateDeadline(deadline.case_id, deadlineId, {
        title: newTitle,
        due_date: newDueDate,
      });
      loadDeadlines();
    } catch (error) {
      console.error('Failed to update deadline:', error);
      alert('更新失败');
    }
  };

  const isOverdue = (dueDate: string, isCompleted: boolean) => {
    const today = new Date().toISOString().split('T')[0];
    return dueDate < today && !isCompleted;
  };

  const filteredDeadlines = deadlines.filter(d => {
    if (filterCase && d.case_id !== filterCase) return false;
    if (filterDate && d.due_date.slice(0, 10) !== filterDate) return false;
    return true;
  });

  if (loading) {
    return <div className="deadlines-loading">加载中...</div>;
  }

  return (
    <main className="deadlines-main">
        <div className="deadlines-header">
          <h1 className="page-heading">
            <IconClock size={20} />
            期限中心
          </h1>
          <div className="deadlines-header-actions">
            <button
              className="btn-secondary"
              type="button"
              onClick={async () => {
                try {
                  const result = await api.checkAndNotify();
                  onNotify(result.message);
                  window.dispatchEvent(new Event('slp-inbox-changed'));
                  if (result.created > 0) {
                    void notifySystem('SLP 期限提醒', result.message);
                  }
                } catch (cause) {
                  onNotify(cause instanceof Error ? cause.message : '同步提醒失败', true);
                }
              }}
            >
              同步提醒
            </button>
            <button
              className="btn-secondary"
              type="button"
              onClick={async () => {
                try {
                  const ics = await api.exportDeadlinesIcs(filterCase || undefined);
                  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const anchor = document.createElement('a');
                  anchor.href = url;
                  anchor.download = 'slp-deadlines.ics';
                  anchor.click();
                  URL.revokeObjectURL(url);
                } catch (cause) {
                  alert(cause instanceof Error ? cause.message : '导出失败');
                }
              }}
            >
              导出 .ics
            </button>
            <button
              className="btn-primary"
              onClick={() => setShowCreateModal(true)}
            >
              创建期限
            </button>
          </div>
        </div>

        <section className="deadline-sync-card">
          <div className="deadline-sync-info">
            <span className="deadline-sync-icon" aria-hidden="true"><IconCalendar size={18} /></span>
            <div>
              <h2>iCloud 日历同步</h2>
              <p>把未完成期限推送为全天事件，重复同步不会产生重复事件。</p>
            </div>
          </div>
          <button className="btn-secondary" type="button" onClick={() => setShowCalendarSync(true)}>
            配置
          </button>
        </section>

        <div className="deadlines-filter">
          <select
            value={filterCase || ''}
            onChange={(e) => setFilterCase(e.target.value || null)}
          >
            <option value="">全部案件</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {loadError && (
          <div className="view-error" role="alert">
            <strong>数据加载失败：</strong>
            <span>{loadError}</span>
            <span className="view-error-hint">请确认本地后端服务已启动（端口 8780）。</span>
          </div>
        )}

        <DeadlineCalendar
          deadlines={filterCase ? deadlines.filter(d => d.case_id === filterCase) : deadlines}
          selectedDate={filterDate}
          onSelectDate={setFilterDate}
        />

        <div className="deadlines-list">
          {filteredDeadlines.length === 0 ? (
            <div className="deadlines-empty">暂无期限</div>
          ) : (
            filteredDeadlines.map((deadline) => (
              <div
                key={deadline.id}
                className={`deadlines-item ${deadline.is_completed ? 'completed' : ''}`}
              >
                <div className="deadlines-item-content">
                  <div className="deadlines-item-title">
                    {deadline.title}
                    {deadline.is_completed && <span className="badge completed">已完成</span>}
                  </div>
                  <div className="deadlines-item-meta">
                    <span className="case-name">{deadline.case_name}</span>
                    <span className={`due-date ${isOverdue(deadline.due_date, deadline.is_completed) ? 'overdue' : ''}`}>
                      {deadline.due_date}
                    </span>
                    {deadline.task_title && (
                      <span
                        className={`task-link ${deadline.task_status === 'success' ? 'done' : ''}`}
                        title={`关联任务：${deadline.task_title}`}
                      >
                        任务 · {deadline.task_title}
                        {deadline.task_status === 'success' ? '（已完成）' : ''}
                      </span>
                    )}
                  </div>
                </div>
                <div className="deadlines-item-actions">
                  {!deadline.is_completed && (
                    <>
                      <button
                        className="btn-secondary"
                        onClick={() => handleEdit(deadline.id)}
                      >
                        编辑
                      </button>
                      <button
                        className="btn-secondary"
                        onClick={() => handleComplete(deadline.id)}
                      >
                        完成
                      </button>
                    </>
                  )}
                  <button
                    className="btn-danger"
                    onClick={() => handleDelete(deadline.id)}
                  >
                    删除
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {showCalendarSync && (
          <div className="modal-overlay" onClick={() => setShowCalendarSync(false)}>
            <div className="modal deadline-sync-modal" onClick={(e) => e.stopPropagation()}>
              <div className="deadline-sync-modal-head">
                <h2>iCloud 日历同步</h2>
                <button
                  type="button"
                  className="deadline-sync-close"
                  onClick={() => setShowCalendarSync(false)}
                  aria-label="关闭日历同步配置"
                >
                  ×
                </button>
              </div>
              <ICloudCard onNotify={onNotify} />
            </div>
          </div>
        )}

        {showCreateModal && (
          <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h2>创建期限</h2>
              <div className="form-group">
                <label>案件</label>
                <select
                  value={newDeadline.case_id}
                  onChange={(e) => setNewDeadline({ ...newDeadline, case_id: e.target.value })}
                >
                  <option value="">请选择案件</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>标题</label>
                <input
                  type="text"
                  value={newDeadline.title}
                  onChange={(e) => setNewDeadline({ ...newDeadline, title: e.target.value })}
                  placeholder="请输入期限标题"
                />
              </div>
              <div className="form-group">
                <label>截止日期</label>
                <input
                  type="date"
                  value={newDeadline.due_date}
                  onChange={(e) => setNewDeadline({ ...newDeadline, due_date: e.target.value })}
                />
              </div>
              <div className="modal-actions">
                <button className="btn-secondary" onClick={() => setShowCreateModal(false)}>
                  取消
                </button>
                <button className="btn-primary" onClick={handleCreate}>
                  创建
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
  );
}