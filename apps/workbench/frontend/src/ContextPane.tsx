/** 右栏：当前视图的上下文 + 预留助手位 */

import { useEffect, useState } from 'react';
import { api } from './api';
import type { Deadline, SummarySource } from './types';
import './ContextPane.css';

export type ContextPaneView =
  | 'overview'
  | 'my-cases'
  | 'materials'
  | 'search'
  | 'law-search'
  | 'case-search'
  | 'research'
  | 'contract'
  | 'litigation'
  | 'facts'
  | 'template-tasks'
  | 'extraction-tables'
  | 'tasks'
  | 'consultations'
  | 'clients'
  | 'templates'
  | 'file-templates'
  | 'deadlines'
  | 'audit-logs'
  | 'playbook'
  | 'knowledge'
  | 'workflow'
  | 'case-package'
  | 'files'
  | 'inbox'
  | 'usage'
  | 'help'
  | 'settings'
  | 'model-config'
  | 'agent-runs'
  | 'mcp'
  | 'skill'
  | 'stat-detail';

interface Props {
  view: ContextPaneView;
  caseId?: string;
  caseName?: string;
  caseNo?: string;
  archived?: boolean;
  onCollapse: () => void;
  /** 点击某条引用：由父级负责跳转到对应视图并定位 */
  onOpenSource?: (source: SummarySource) => void;
}

type Tab = 'context' | 'assistant';

const TODAY = () => new Date().toISOString().slice(0, 10);

function daysBetween(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00`).getTime();
  const b = new Date(`${to}T00:00:00`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export default function ContextPane({
  view,
  caseId,
  caseName,
  caseNo,
  archived,
  onCollapse,
  onOpenSource,
}: Props) {
  const [tab, setTab] = useState<Tab>('context');
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [sources, setSources] = useState<SummarySource[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [reply, setReply] = useState<{
    answer: string;
    warning: string;
    citations: Array<{ source_id: string; title: string; locator: Record<string, unknown>; source_label: string }>;
  } | null>(null);
  const [askError, setAskError] = useState('');
  const [counts, setCounts] = useState<{ audit?: number; playbookActive?: number }>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      const nextCounts: { audit?: number; playbookActive?: number } = {};

      try {
        if (caseId) {
          const list = await api.getReminders();
          if (!cancelled) {
            setDeadlines(list.filter(item => item.case_id === caseId));
          }
        } else if (!cancelled) {
          setDeadlines([]);
        }
      } catch {
        if (!cancelled) setDeadlines([]);
      }

      // 引用来源：聚合本案最近 3 份研究摘要的 sources（按 kind+source_id 去重）
      if (caseId) {
        setSourcesLoading(true);
        try {
          const summaries = await api.listSummaries(caseId);
          const recent = [...summaries.items]
            .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))
            .slice(0, 3);

          const seen = new Set<string>();
          const collected: SummarySource[] = [];
          for (const item of recent) {
            const detail = await api.getSummary(item.id);
            for (const source of detail.sources) {
              const key = `${source.kind}:${source.source_id}`;
              if (seen.has(key)) continue;
              seen.add(key);
              collected.push(source);
            }
          }
          if (!cancelled) setSources(collected);
        } catch {
          if (!cancelled) setSources([]);
        } finally {
          if (!cancelled) setSourcesLoading(false);
        }
      } else {
        setSources([]);
        setSourcesLoading(false);
      }

      try {
        if (view === 'audit-logs') {
          const logs = await api.getAuditLogs(caseId, undefined, 200, 0);
          nextCounts.audit = logs.length;
        }
        if (view === 'playbook') {
          const rules = await api.getPlaybookRules();
          nextCounts.playbookActive = rules.filter(rule => rule.active).length;
        }
      } catch {
        // 统计失败不影响上下文展示
      }

      if (!cancelled) {
        setCounts(nextCounts);
        setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [view, caseId]);

  const today = TODAY();
  const open = deadlines.filter(item => !item.is_completed);
  const overdue = open.filter(item => item.due_date < today);
  const soon = open.filter(item => {
    const gap = daysBetween(today, item.due_date);
    return gap >= 0 && gap <= 7;
  });

  const ask = async () => {
    const trimmed = question.trim();
    if (!caseId || !trimmed || asking) return;
    setAsking(true);
    setAskError('');
    setReply(null);
    try {
      const result = await api.askAssistant(caseId, trimmed);
      setReply({
        answer: result.answer,
        warning: result.warning,
        citations: result.citations,
      });
    } catch (error) {
      setAskError(error instanceof Error ? error.message : '案内问答请求失败');
    } finally {
      setAsking(false);
    }
  };

  const showMatter = Boolean(caseId);

  return (
    <aside className="context-pane" aria-label="案件上下文与案内问答">
      <div className="context-pane-header">
        <div className="context-pane-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'context'}
            className={`context-pane-tab ${tab === 'context' ? 'active' : ''}`}
            onClick={() => setTab('context')}
          >
            上下文
          </button>
          {caseId && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'assistant'}
              className={`context-pane-tab ${tab === 'assistant' ? 'active' : ''}`}
              onClick={() => setTab('assistant')}
            >
              案内问答
            </button>
          )}
        </div>
        <button
          type="button"
          className="context-pane-collapse"
          onClick={onCollapse}
          title="收起右栏 (Ctrl+.)"
          aria-label="收起右栏"
        >
          ›
        </button>
      </div>

      {tab === 'context' ? (
        <div className="context-pane-body">
          {showMatter && (
            <section className="context-section">
              <h3 className="context-section-title">当前案件</h3>
              <div className="context-matter-name">{caseName || '未命名案件'}</div>
              <div className="context-matter-meta">
                <span>案号：{caseNo || '无'}</span>
                {archived && <span className="context-tag">已归档</span>}
              </div>
            </section>
          )}

          {!showMatter && (
            <section className="context-section">
              <h3 className="context-section-title">当前案件</h3>
              <div className="context-empty">
                尚未选择案件。在「我的案件」中选中后，这里会显示案件摘要、逾期与临期期限。
              </div>
            </section>
          )}

          {showMatter && (
            <section className="context-section">
              <h3 className="context-section-title">期限</h3>
              {loading ? (
                <div className="context-empty">读取中…</div>
              ) : (
                <div className="context-stats">
                  <div className={`context-stat ${overdue.length > 0 ? 'danger' : ''}`}>
                    <strong>{overdue.length}</strong>
                    <span>已逾期</span>
                  </div>
                  <div className={`context-stat ${soon.length > 0 ? 'warning' : ''}`}>
                    <strong>{soon.length}</strong>
                    <span>7 天内</span>
                  </div>
                  <div className="context-stat">
                    <strong>{open.length}</strong>
                    <span>未完成</span>
                  </div>
                </div>
              )}
              {!loading && overdue.length > 0 && (
                <ul className="context-list">
                  {overdue.slice(0, 5).map(item => (
                    <li key={item.id} className="context-list-item danger">
                      <span className="context-list-title">{item.title}</span>
                      <span className="context-list-date">{item.due_date}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {view === 'audit-logs' && (
            <section className="context-section">
              <h3 className="context-section-title">日志统计</h3>
              <div className="context-stats">
                <div className="context-stat">
                  <strong>{counts.audit ?? '—'}</strong>
                  <span>本次查询条数</span>
                </div>
              </div>
            </section>
          )}

          {view === 'playbook' && (
            <section className="context-section">
              <h3 className="context-section-title">规则统计</h3>
              <div className="context-stats">
                <div className="context-stat">
                  <strong>{counts.playbookActive ?? '—'}</strong>
                  <span>启用中的规则</span>
                </div>
              </div>
            </section>
          )}

          <section className="context-section">
            <h3 className="context-section-title">
              引用来源
              {sources.length > 0 && <span className="context-section-count">{sources.length}</span>}
            </h3>
            {sourcesLoading ? (
              <div className="context-empty">读取中…</div>
            ) : sources.length === 0 ? (
              <div className="context-empty">
                暂无来源。在「智能检索」中把结果加入研究，生成研究摘要后，这里会汇总可追溯的引用。
              </div>
            ) : (
              <ul className="context-source-list">
                {sources.slice(0, 12).map(source => {
                  const locator = source.locator || {};
                  const locatorText =
                    (typeof locator.article === 'string' && locator.article) ||
                    (typeof locator.page === 'string' && `第 ${locator.page} 页`) ||
                    (typeof locator.paragraph === 'string' && `第 ${locator.paragraph} 段`) ||
                    '';
                  return (
                    <li key={`${source.kind}:${source.source_id}`}>
                      <button
                        type="button"
                        className="context-source-item"
                        onClick={() => onOpenSource?.(source)}
                        title={`定位到来源：${source.title || source.source_id}`}
                      >
                        <div className="context-source-title">{source.title || '未命名来源'}</div>
                        <div className="context-source-meta">
                          <span className="context-source-kind">
                            {source.kind === 'evidence' ? '检索' : '材料'}
                          </span>
                          {source.source_label && (
                            <span className="context-source-label" title={source.source_label}>
                              {source.source_label}
                            </span>
                          )}
                          {locatorText && <span className="context-source-locator">{locatorText}</span>}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      ) : (
        <div className="context-pane-body">
          {!caseId ? (
            <div className="context-empty">请先选择案件，案内问答才能基于本案来源作答。</div>
          ) : (
            <div className="context-assistant">
              <textarea
                className="context-assistant-input"
                placeholder="就本案提问，例如：付款节点是否明确？"
                rows={3}
                value={question}
                onChange={event => setQuestion(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    void ask();
                  }
                }}
                disabled={asking}
              />
              <div className="context-assistant-actions">
                <span className="context-assistant-hint">⌘/Ctrl + Enter 发送</span>
                <button
                  type="button"
                  className="context-assistant-send"
                  onClick={() => void ask()}
                  disabled={asking || !question.trim()}
                >
                  {asking ? '回答中…' : '发送'}
                </button>
              </div>

              {askError && (
                <div className="context-assistant-error" role="alert">{askError}</div>
              )}

              {reply && (
                <div className="context-assistant-reply">
                  {reply.answer ? (
                    <p className="context-assistant-answer">{reply.answer}</p>
                  ) : (
                    <p className="context-assistant-empty">案内问答未给出回答。</p>
                  )}
                  {reply.warning && (
                    <div className="context-assistant-warning">{reply.warning}</div>
                  )}
                  {reply.citations.length > 0 && (
                    <>
                      <div className="context-assistant-cite-title">引用</div>
                      <ul className="context-assistant-cites">
                        {reply.citations.map(citation => (
                          <li key={citation.source_id}>
                            <button
                              type="button"
                              className="context-assistant-cite"
                              onClick={() =>
                                onOpenSource?.({
                                  kind: 'material_segment',
                                  source_id: citation.source_id,
                                } as never)
                              }
                              title="定位到来源"
                            >
                              {citation.source_label || citation.title || citation.source_id}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
