/** H3 审计日志：前端页面 */

import React, { useState, useEffect } from 'react';
import { api } from '../api';
import type { AuditLog, CaseItem } from '../types';
import { IconScroll } from '../icons';
import './AuditView.css';

export default function AuditView() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filterCase, setFilterCase] = useState<string | null>(null);
  const [filterAction, setFilterAction] = useState<string | null>(null);
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);

  useEffect(() => {
    loadLogs();
    loadCases();
  }, []);

  const loadLogs = async () => {
    try {
      // 先获取所有日志（分页）
      const allLogs: AuditLog[] = [];
      let offset = 0;
      const limit = 100;

      while (limit > 0) {
        const result = await api.getAuditLogs(
          filterCase || undefined,
          filterAction || undefined,
          limit,
          offset,
        );
        if (!result || result.length === 0) break;
        allLogs.push(...result);
        if (result.length < limit) break;
        offset += limit;
      }

      setLogs(allLogs);
      setLoadError('');
    } catch (error) {
      console.error('Failed to load audit logs:', error);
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

  const formatDateTime = (dateStr: string) => {
    return new Date(dateStr).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const actionTypeMap: Record<string, string> = {
    'CASE_CREATED': '创建案件',
    'CASE_UPDATED': '更新案件',
    'CASE_ARCHIVED': '归档案件',
    'MATERIAL_UPLOADED': '上传材料',
    'MATERIAL_PARSED': '解析材料',
    'REVIEW_CONFIRMED': '确认审查',
    'RISK_DECISION': '风险决策',
    'DELIVERY_EXPORTED': '导出交付物',
    'DEADLINE_COMPLETED': '完成期限',
    'PLAYBOOK_RULE_CREATED': '创建审查规则',
    'PLAYBOOK_RULE_UPDATED': '更新审查规则',
    'PLAYBOOK_RULE_DELETED': '删除审查规则',
    'agent.contract_review.persist': 'Agent 合同审查写入',
    'agent.litigation_draft.persist': 'Agent 法律文书写入',
    'settings.model.update': '更新模型配置',
    'settings.agent_runtime.update': '更新 Agent 参数',
    'settings.agent_runtime.reset': '恢复 Agent 参数',
  };

  const filteredLogs = logs.filter((log) => {
    if (filterCase && log.case_id !== filterCase) return false;
    if (filterAction && log.action_type !== filterAction) return false;
    return true;
  });

  if (loading) {
    return <div className="audit-loading">加载中...</div>;
  }

  return (
    <main className="audit-main">
        <div className="audit-header">
          <h1 className="page-heading">
            <IconScroll size={20} />
            审计日志
          </h1>
          <span className="audit-header-count">{filteredLogs.length} 条</span>
        </div>

        <div className="audit-filters">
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

          <select
            value={filterAction || ''}
            onChange={(e) => setFilterAction(e.target.value || null)}
          >
            <option value="">全部操作</option>
            {Object.entries(actionTypeMap).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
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

        <div className="audit-list">
          {filteredLogs.length === 0 ? (
            <div className="audit-empty">暂无审计日志</div>
          ) : (
            filteredLogs.map((log) => (
              <div
                key={log.id}
                className="audit-item"
                onClick={() => {
                  setSelectedLog(log);
                  setShowDetailModal(true);
                }}
              >
                <div className="audit-item-header">
                  <span className="audit-item-action">
                    {actionTypeMap[log.action_type] || log.action_type}
                  </span>
                  <span className="audit-item-time">
                    {formatDateTime(log.created_at)}
                  </span>
                </div>
                <div className="audit-item-body">
                  <div className="audit-item-entity">
                    <span className="audit-item-entity-label">实体:</span>
                    <span className="audit-item-entity-value">
                      {log.target_entity}#{log.target_id}
                    </span>
                  </div>
                  {log.actor !== 'system' && (
                    <div className="audit-item-actor">
                      <span className="audit-item-actor-label">操作人:</span>
                      <span className="audit-item-actor-value">{log.actor}</span>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {showDetailModal && selectedLog && (
          <div className="modal-overlay" onClick={() => setShowDetailModal(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h2>日志详情</h2>
              <div className="audit-detail">
                <div className="audit-detail-row">
                  <span className="audit-detail-label">ID:</span>
                  <span className="audit-detail-value">{selectedLog.id}</span>
                </div>
                <div className="audit-detail-row">
                  <span className="audit-detail-label">操作类型:</span>
                  <span className="audit-detail-value">
                    {actionTypeMap[selectedLog.action_type] || selectedLog.action_type}
                  </span>
                </div>
                <div className="audit-detail-row">
                  <span className="audit-detail-label">实体:</span>
                  <span className="audit-detail-value">
                    {selectedLog.target_entity}#{selectedLog.target_id}
                  </span>
                </div>
                <div className="audit-detail-row">
                  <span className="audit-detail-label">操作人:</span>
                  <span className="audit-detail-value">{selectedLog.actor}</span>
                </div>
                <div className="audit-detail-row">
                  <span className="audit-detail-label">时间:</span>
                  <span className="audit-detail-value">
                    {formatDateTime(selectedLog.created_at)}
                  </span>
                </div>
                {selectedLog.case_id && (
                  <div className="audit-detail-row">
                    <span className="audit-detail-label">案件:</span>
                    <span className="audit-detail-value">{selectedLog.case_id}</span>
                  </div>
                )}
                {selectedLog.diff_snapshot && (
                  <div className="audit-detail-row audit-detail-row-full">
                    <span className="audit-detail-label">变更快照:</span>
                    <pre className="audit-detail-value">
                      {JSON.stringify(selectedLog.diff_snapshot, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
              <div className="modal-actions">
                <button
                  className="btn-primary"
                  onClick={() => setShowDetailModal(false)}
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
  );
}