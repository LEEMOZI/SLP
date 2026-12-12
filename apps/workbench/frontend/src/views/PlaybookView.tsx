/** 审查规则：前端页面 */

import React, { useState, useEffect } from 'react';
import { api } from '../api';
import type { PlaybookRule } from '../types';
import { IconScale } from '../icons';
import './PlaybookView.css';

export default function PlaybookView() {
  const [rules, setRules] = useState<PlaybookRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filterCategory, setFilterCategory] = useState<string | null>(null);
  const [filterActive, setFilterActive] = useState<boolean | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedRule, setSelectedRule] = useState<PlaybookRule | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [draft, setDraft] = useState({
    name: '',
    category: 'PAYMENT_TERMS',
    clause_topic: '',
    rule_text: '',
    severity: 'MEDIUM',
  });
  const [saving, setSaving] = useState(false);

  const categories = [
    { value: 'PAYMENT_TERMS', label: '付款条款' },
    { value: 'LIABILITY', label: '责任条款' },
    { value: 'CONFIDENTIALITY', label: '保密条款' },
    { value: 'INTELLECTUAL_PROPERTY', label: '知识产权' },
    { value: 'TERMINATION', label: '终止条款' },
    { value: 'DISPUTE_RESOLUTION', label: '争议解决' },
    { value: 'FORCE_MAJEURE', label: '不可抗力' },
    { value: 'OTHER', label: '其他' },
  ];

  useEffect(() => {
    loadRules();
  }, []);

  const loadRules = async () => {
    try {
      const result = await api.getPlaybookRules();
      setRules(result);
      setLoadError('');
    } catch (error) {
      console.error('Failed to load playbook rules:', error);
      setLoadError(error instanceof Error ? error.message : '加载失败');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleActive = async (ruleId: string, currentActive: boolean) => {
    try {
      await api.updatePlaybookRule(ruleId, { active: !currentActive });
      loadRules();
    } catch (error) {
      console.error('Failed to toggle rule:', error);
      alert('切换失败');
    }
  };

  const handleDelete = async (ruleId: string) => {
    if (!confirm('确定要删除这个规则吗？')) return;
    try {
      await api.deletePlaybookRule(ruleId);
      loadRules();
    } catch (error) {
      console.error('Failed to delete rule:', error);
      alert('删除失败');
    }
  };

  const handleCreate = async () => {
    if (!draft.name.trim() || !draft.clause_topic.trim() || !draft.rule_text.trim()) {
      alert('请填写规则名称、条款主题与规则文本');
      return;
    }
    setSaving(true);
    try {
      await api.createPlaybookRule({
        name: draft.name.trim(),
        category: draft.category,
        clause_topic: draft.clause_topic.trim(),
        rule_text: draft.rule_text.trim(),
        severity: draft.severity,
      });
      setShowCreateModal(false);
      setDraft({ name: '', category: 'PAYMENT_TERMS', clause_topic: '', rule_text: '', severity: 'MEDIUM' });
      loadRules();
    } catch (error) {
      console.error('Failed to create rule:', error);
      alert('创建失败');
    } finally {
      setSaving(false);
    }
  };

  const formatDateTime = (dateStr: string) => {
    return new Date(dateStr).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  };

  const severityMap: Record<string, { label: string; color: string }> = {
    HIGH: { label: '高危', color: '#dc2626' },
    MEDIUM: { label: '中等', color: '#f59e0b' },
    LOW: { label: '提示', color: '#3b82f6' },
  };

  const filteredRules = rules.filter((rule) => {
    if (filterCategory && rule.category !== filterCategory) return false;
    if (filterActive !== null && rule.active !== filterActive) return false;
    return true;
  });

  if (loading) {
    return <div className="playbook-loading">加载中...</div>;
  }

  return (
    <main className="playbook-main">
        <div className="playbook-header">
          <h1 className="page-heading">
            <IconScale size={20} />
            审查规则
          </h1>
          <div className="playbook-header-actions">
            <span className="playbook-header-count">
              启用 {rules.filter(rule => rule.active).length} / {rules.length}
            </span>
            <button
              className="btn-primary"
              onClick={() => setShowCreateModal(true)}
            >
              创建规则
            </button>
          </div>
        </div>

        <div className="playbook-filters">
          <select
            value={filterCategory || ''}
            onChange={(e) => setFilterCategory(e.target.value || null)}
          >
            <option value="">全部分类</option>
            {categories.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            value={filterActive === null ? '' : filterActive ? '1' : '0'}
            onChange={(e) => {
              if (e.target.value === '') setFilterActive(null);
              else setFilterActive(e.target.value === '1');
            }}
          >
            <option value="">全部状态</option>
            <option value="1">启用</option>
            <option value="0">禁用</option>
          </select>
        </div>

        {loadError && (
          <div className="view-error" role="alert">
            <strong>数据加载失败：</strong>
            <span>{loadError}</span>
            <span className="view-error-hint">请确认本地后端服务已启动（端口 8780）。</span>
          </div>
        )}

        <div className="playbook-list">
          {filteredRules.length === 0 ? (
            <div className="playbook-empty">暂无审查规则</div>
          ) : (
            filteredRules.map((rule) => (
              <div
                key={rule.id}
                className="playbook-item"
                onClick={() => {
                  setSelectedRule(rule);
                  setShowDetailModal(true);
                }}
              >
                <div className="playbook-item-header">
                  <div className="playbook-item-title">
                    {rule.name}
                    <span
                      className="badge"
                      style={{
                        backgroundColor: severityMap[rule.severity]?.color || '#6b7280',
                        color: 'white',
                      }}
                    >
                      {severityMap[rule.severity]?.label || rule.severity}
                    </span>
                    <span
                      className={`badge ${rule.active ? 'active' : 'inactive'}`}
                    >
                      {rule.active ? '启用' : '禁用'}
                    </span>
                  </div>
                  <div className="playbook-item-actions">
                    <button
                      className="btn-secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleActive(rule.id, rule.active);
                      }}
                    >
                      {rule.active ? '停用' : '启用'}
                    </button>
                    <button
                      className="btn-danger"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(rule.id);
                      }}
                    >
                      删除
                    </button>
                  </div>
                </div>
                <div className="playbook-item-body">
                  <div className="playbook-item-meta">
                    <span className="playbook-item-category">
                      {categories.find((c) => c.value === rule.category)?.label || rule.category}
                    </span>
                    <span className="playbook-item-role">
                      {rule.our_role || '通用'}
                    </span>
                  </div>
                  <div className="playbook-item-clause">
                    <span className="playbook-item-label">主题:</span>
                    <span className="playbook-item-value">{rule.clause_topic}</span>
                  </div>
                  <div className="playbook-item-created">
                    <span className="playbook-item-label">创建时间:</span>
                    <span className="playbook-item-value">{formatDateTime(rule.created_at)}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {showCreateModal && (
          <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h2>创建审查规则</h2>
              <div className="form-group">
                <label>规则名称</label>
                <input type="text" placeholder="请输入规则名称" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
              </div>
              <div className="form-group">
                <label>分类</label>
                <select value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value })}>
                  {categories.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>条款主题</label>
                <input type="text" placeholder="请输入条款主题" value={draft.clause_topic} onChange={e => setDraft({ ...draft, clause_topic: e.target.value })} />
              </div>
              <div className="form-group">
                <label>规则文本</label>
                <textarea rows={4} placeholder="请输入规则文本" value={draft.rule_text} onChange={e => setDraft({ ...draft, rule_text: e.target.value })} />
              </div>
              <div className="form-group">
                <label>严重性</label>
                <select value={draft.severity} onChange={e => setDraft({ ...draft, severity: e.target.value })}>
                  <option value="LOW">提示 (LOW)</option>
                  <option value="MEDIUM">中等 (MEDIUM)</option>
                  <option value="HIGH">高危 (HIGH)</option>
                </select>
              </div>
              <div className="modal-actions">
                <button className="btn-secondary" onClick={() => setShowCreateModal(false)}>
                  取消
                </button>
                <button className="btn-primary" onClick={handleCreate} disabled={saving}>
                  {saving ? '创建中…' : '创建'}
                </button>
              </div>
            </div>
          </div>
        )}

        {showDetailModal && selectedRule && (
          <div className="modal-overlay" onClick={() => setShowDetailModal(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h2>规则详情</h2>
              <div className="playbook-detail">
                <div className="playbook-detail-row">
                  <span className="playbook-detail-label">名称:</span>
                  <span className="playbook-detail-value">{selectedRule.name}</span>
                </div>
                <div className="playbook-detail-row">
                  <span className="playbook-detail-label">分类:</span>
                  <span className="playbook-detail-value">
                    {categories.find((c) => c.value === selectedRule.category)?.label || selectedRule.category}
                  </span>
                </div>
                <div className="playbook-detail-row">
                  <span className="playbook-detail-label">角色:</span>
                  <span className="playbook-detail-value">
                    {selectedRule.our_role || '通用'}
                  </span>
                </div>
                <div className="playbook-detail-row">
                  <span className="playbook-detail-label">主题:</span>
                  <span className="playbook-detail-value">{selectedRule.clause_topic}</span>
                </div>
                <div className="playbook-detail-row">
                  <span className="playbook-detail-label">严重性:</span>
                  <span
                    className="playbook-detail-value"
                    style={{ color: severityMap[selectedRule.severity]?.color }}
                  >
                    {severityMap[selectedRule.severity]?.label || selectedRule.severity}
                  </span>
                </div>
                <div className="playbook-detail-row">
                  <span className="playbook-detail-label">规则文本:</span>
                  <pre className="playbook-detail-value">
                    {selectedRule.rule_text}
                  </pre>
                </div>
                <div className="playbook-detail-row">
                  <span className="playbook-detail-label">状态:</span>
                  <span className="playbook-detail-value">
                    {selectedRule.active ? '启用' : '禁用'}
                  </span>
                </div>
                <div className="playbook-detail-row">
                  <span className="playbook-detail-label">创建时间:</span>
                  <span className="playbook-detail-value">
                    {formatDateTime(selectedRule.created_at)}
                  </span>
                </div>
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