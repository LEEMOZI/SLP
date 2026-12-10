import { useEffect, useMemo, useState } from 'react';
import type {
  ContractReview,
  ContractReviewDetail,
  DeliveryVersion,
  Material,
  RiskDecision,
  RiskDecisionUpsert,
  RiskItem,
} from './types';
import { api } from './api';

type RiskLevel = RiskItem['level'];
const RISK_LEVEL_ORDER: RiskLevel[] = ['高危', '中等', '提示'];
const RISK_LEVEL_CLASS: Record<RiskLevel, string> = {
  高危: 'risk-high',
  中等: 'risk-medium',
  提示: 'risk-low',
};

interface Props {
  caseId: string;
  archived: boolean;
  refreshToken: number;
}

export default function ContractReviewWorkspace({ caseId, archived, refreshToken }: Props) {
  const [reviews, setReviews] = useState<ContractReview[]>([]);
  const [detail, setDetail] = useState<ContractReviewDetail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<
    null | 'create' | 'generate' | 'save' | 'confirm' | 'export' | 'redline'
  >(null);
  const [adding, setAdding] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftType, setDraftType] = useState('服务合同');
  const [draftFocus, setDraftFocus] = useState('违约责任、争议解决');
  const [draftMaterialId, setDraftMaterialId] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [dirty, setDirty] = useState(false);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryVersion[]>([]);
  const [exportIssues, setExportIssues] = useState<{
    issues: { code: string; message: string; handle?: string | null }[];
    format: 'markdown' | 'docx';
  } | null>(null);
  const [decisions, setDecisions] = useState<RiskDecision[]>([]);
  const [editingRisk, setEditingRisk] = useState<number | null>(null);
  const [editRevision, setEditRevision] = useState('');
  const [decisionBusy, setDecisionBusy] = useState<number | null>(null);
  const [selectedClauseId, setSelectedClauseId] = useState<string | null>(null);
  const [selectedRiskTab, setSelectedRiskTab] = useState('risks');

  useEffect(() => {
    if (!caseId) return;
    let current = true;
    api.listReviews(caseId).then(r => {
      if (current) setReviews(r.items);
    });
    api.listMaterials(caseId).then(r => {
      if (current) setMaterials(r.items);
    });
    api
      .listDeliveries(caseId)
      .then(result => {
        if (current)
          setDeliveries(
            result.items.filter(d => d.kind === 'contract_review' || d.kind === 'redline')
          );
      })
      .catch(() => {
        if (current) setDeliveries([]);
      });
    return () => {
      current = false;
    };
  }, [caseId, refreshToken]);

  useEffect(() => {
    setDetail(null);
    setDraftBody('');
    setDraftTitle('');
    setDirty(false);
    setError('');
    setNotice('');
    setExportIssues(null);
  }, [caseId, refreshToken]);

  useEffect(() => {
    if (!detail) return;
    setDraftBody(detail.current_version?.body || '');
    setDirty(false);
  }, [detail?.review.id]);

  async function handleSelectReview(reviewId: string) {
    setNotice('');
    setError('');
    try {
      setDetail(await api.getReview(reviewId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '加载合同审查失败');
    }
  }

  async function handleCreate() {
    if (archived || !draftMaterialId.trim()) return;
    setAction('create');
    setError('');
    setAdding(true);
    try {
      const created = await api.createReview(
        caseId,
        draftMaterialId,
        draftTitle.trim() || '合同审查',
        draftType.trim(),
        draftFocus.trim()
      );
      setReviews(prev => [created.review, ...prev]);
      setDetail(created);
      setDraftTitle('');
      setNotice('已创建合同审查，点击「生成合同审查」让模型检索法条并生成风险清单');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '创建失败');
    } finally {
      setAction(null);
      setAdding(false);
    }
  }

  async function handleGenerate() {
    if (!detail || archived) return;
    setAction('generate');
    setError('');
    try {
      const task = await api.generateReview(detail.review.id, `review-${detail.review.id}`);
      await new Promise<void>(resolve => {
        api.streamTask(
          task.id,
          current => {
            if (current.status === 'failed') {
              setError(`合同审查失败：${current.progress_detail || '未知错误'}`);
            }
          },
          () => resolve()
        );
      });
      setDetail(await api.getReview(detail.review.id));
      setNotice('合同审查已生成 — 请复核风险清单与法条引用，确认后形成不可变版本');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '生成失败');
    } finally {
      setAction(null);
    }
  }

  async function handleSaveVersion() {
    if (!detail || archived) return;
    setAction('save');
    setError('');
    try {
      const updated = await api.saveReviewVersion(
        detail.review.id,
        draftBody,
        detail.current_version?.id
      );
      setDetail(updated);
      setDirty(false);
      setNotice(`已保存为新版本 v${updated.review.current_version_number}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败');
    } finally {
      setAction(null);
    }
  }

  async function handleConfirm() {
    if (!detail || archived) return;
    setAction('confirm');
    setError('');
    try {
      const updated = await api.confirmReview(detail.review.id);
      setDetail(updated);
      setNotice('合同审查已确认 — 法条引用完整，可导出交付版本');
    } catch (cause) {
      if (cause instanceof Error && cause.message.includes('引用校验')) {
        setError(`引用校验未通过：请补齐法条 [[handle]] 或重新生成后再确认。`);
      } else {
        setError(cause instanceof Error ? cause.message : '确认失败');
      }
    } finally {
      setAction(null);
    }
  }

  async function handleRedline() {
    if (!detail || archived) return;
    setAction('redline');
    setError('');
    try {
      const result = await api.exportRedline(detail.review.id);
      setDeliveries(currentDeliveries => [result.delivery, ...currentDeliveries]);
      setNotice(
        `修订版已生成：应用 ${result.report.applied} 条修订、跳过 ${result.report.skipped} 条`
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '生成修订版失败');
    } finally {
      setAction(null);
    }
  }

  async function handleExport(format: 'markdown' | 'docx', keepIssues: boolean) {
    if (!detail || archived) return;
    setAction('export');
    setError('');
    try {
      const delivery = await api.createReviewExport(detail.review.id, format, keepIssues);
      setExportIssues(null);
      setDeliveries(current => [delivery, ...current]);
      setNotice(
        delivery.status === 'official'
          ? `已导出正式交付版本（${format === 'markdown' ? 'Markdown' : 'DOCX'}）`
          : `已导出草稿交付版本（${format === 'markdown' ? 'Markdown' : 'DOCX'}）· ${delivery.issues.length} 个未核实问题`
      );
    } catch (cause) {
      if (cause instanceof Error && (cause as any).issues && (cause as any).issues.length > 0) {
        setExportIssues({ issues: (cause as any).issues, format });
      } else {
        setError(cause instanceof Error ? cause.message : '导出失败');
      }
    } finally {
      setAction(null);
    }
  }

  const current = detail?.current_version;
  const risksByLevel = useMemo(() => {
    const grouped: Record<RiskLevel, Array<{ risk: RiskItem; index: number }>> = {
      高危: [],
      中等: [],
      提示: [],
    };
    (current?.risks || []).forEach((risk, index) => {
      grouped[risk.level].push({ risk, index });
    });
    return grouped;
  }, [current]);

  useEffect(() => {
    const reviewId = detail?.review.id;
    if (!reviewId) {
      setDecisions([]);
      return;
    }
    let active = true;
    api
      .listRiskDecisions(reviewId)
      .then(result => {
        if (active) setDecisions(result.items);
      })
      .catch(() => {
        if (active) setDecisions([]);
      });
    return () => {
      active = false;
    };
  }, [detail?.review.id, detail?.current_version?.id]);

  function decisionFor(index: number) {
    return decisions.find(item => item.risk_index === index);
  }

  async function decideRisk(index: number, payload: RiskDecisionUpsert) {
    if (!detail) return;
    setDecisionBusy(index);
    setError('');
    try {
      const updated = await api.putRiskDecision(detail.review.id, index, payload);
      setDecisions(currentDecisions => {
        const rest = currentDecisions.filter(item => item.risk_index !== index);
        return [...rest, updated].sort((left, right) => left.risk_index - right.risk_index);
      });
      const label =
        payload.decision === 'accept' ? '接受' : payload.decision === 'edit' ? '编辑' : '驳回';
      setNotice(`风险 #${index + 1} 已记录决策：${label}`);
      setEditingRisk(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '决策保存失败');
    } finally {
      setDecisionBusy(null);
    }
  }

  function handleReject(index: number) {
    const reason = window.prompt('驳回原因（必填）');
    if (reason === null) return;
    if (!reason.trim()) {
      setError('驳回必须填写原因');
      return;
    }
    void decideRisk(index, { decision: 'reject', reason: reason.trim() });
  }

  // Clause click handler for G2 anchor定位
  const handleClauseClick = (clauseId: string) => {
    setSelectedClauseId(clauseId);
    // Scroll to clause in document canvas
    const element = document.getElementById(`clause-${clauseId}`);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element.classList.add('active');
      setTimeout(() => element.classList.remove('active'), 2000);
    }
  };

  // Scroll to risk card when clicking clause ref in risk card
  const handleRiskClauseClick = (clauseId: string) => {
    setSelectedClauseId(clauseId);
    const element = document.getElementById(`clause-${clauseId}`);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="contract-review-workspace">
      {/* 左侧大纲 - G1 CSS 已实现 */}
      <div className="outline-rail">
        <h3 style={{ fontSize: '13px', fontWeight: 600, marginBottom: '12px', color: 'var(--text-primary)' }}>
          合同大纲
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {/* 条款列表：从 risks 中提取唯一的 clause_id */}
          {(() => {
            const clauseIds = new Set<string>();
            current?.risks.forEach(r => {
              if (r.excerpt) clauseIds.add(r.excerpt.substring(0, 20));
            });
            
            if (clauseIds.size === 0) {
              return (
                <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                  暂无条款数据
                </div>
              );
            }
            
            return Array.from(clauseIds).map((clauseId, idx) => (
              <div
                key={idx}
                className="outline-item"
                onClick={() => handleClauseClick(clauseId)}
                style={{ cursor: 'pointer' }}
              >
                <span className="outline-clause-id">条款 {idx + 1}</span>
                <span className="outline-clause-title">{clauseId}</span>
              </div>
            ));
          })()}
        </div>
      </div>

      {/* 中央画布 - G1 CSS 已实现 */}
      <div className="document-canvas">
        <div className="document-paper">
          {detail ? (
            <>
              <h1>{detail.review.title}</h1>
              
              {/* 渲染审查报告正文 */}
              {current?.body && (
                <div
                  style={{
                    whiteSpace: 'pre-wrap',
                    fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif',
                    fontSize: '15px',
                    lineHeight: '1.75',
                    color: 'var(--text-primary)',
                  }}
                >
                  {current.body}
                </div>
              )}

              {/* 渲染条款锚点（用于 G2 锚点定位） */}
              {current?.risks.length ? (
                <>
                  <h2 style={{ marginTop: '32px' }}>合同条款</h2>
                  <div style={{ marginTop: '16px' }}>
                    {(() => {
                      const clauseMap = new Map<string, { count: number; level: RiskLevel }>();
                      current.risks.forEach(r => {
                        if (r.excerpt) {
                          const key = r.excerpt.substring(0, 20);
                          const existing = clauseMap.get(key) || { count: 0, level: '提示' as RiskLevel };
                          clauseMap.set(key, {
                            count: existing.count + 1,
                            level: r.level === '高危' ? '高危' : r.level === '中等' ? '中等' : existing.level,
                          });
                        }
                      });
                      
                      return Array.from(clauseMap.entries()).map(([clauseId, { count, level }], idx) => (
                        <div
                          key={idx}
                          id={`clause-${clauseId}`}
                          className="clause"
                          onClick={() => handleRiskClauseClick(clauseId)}
                          style={{ cursor: 'pointer' }}
                        >
                          <div className="clause-id">条款 {idx + 1}</div>
                          <div className="clause-content">
                            <span style={{ color: 'var(--text-secondary)' }}>{clauseId}...</span>
                            <span style={{ marginLeft: '8px', color: 'var(--brand-primary)', fontSize: '11px' }}>
                              {count} 个风险
                            </span>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                </>
              ) : null}
            </>
          ) : (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '48px' }}>
              <p style={{ fontSize: '14px', marginBottom: '8px' }}>选择一个合同审查开始查看</p>
              <p style={{ fontSize: '12px' }}>左侧点击条款可定位到中央画布</p>
            </div>
          )}
        </div>
      </div>

      {/* 右侧面板 - G1 CSS 已实现 */}
      <div className="review-panel">
        <div className="review-panel-header">
          <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
            风险审查
          </h3>
          <span
            className="status-badge"
            style={{
              backgroundColor: current?.status === 'confirmed' ? 'var(--brand-primary)' : '#e5e7eb',
              color: current?.status === 'confirmed' ? '#fff' : '#6b7280',
            }}
          >
            {current?.status === 'confirmed' ? '已确认' : '草稿'}
          </span>
        </div>

        <div className="review-panel-tabs">
          <button
            className="review-panel-tab"
            style={{ fontWeight: selectedRiskTab === 'risks' ? 600 : 400 }}
            onClick={() => setSelectedRiskTab('risks')}
          >
            风险列表 ({current?.risks.length || 0})
          </button>
          <button
            className="review-panel-tab"
            style={{ fontWeight: selectedRiskTab === 'sources' ? 600 : 400 }}
            onClick={() => setSelectedRiskTab('sources')}
          >
            法条来源 ({detail?.sources.length || 0})
          </button>
        </div>

        <div className="review-panel-content">
          {selectedRiskTab === 'risks' ? (
            <RiskSectionList
              risks={current?.risks || []}
              decisions={decisions}
              decisionFor={decisionFor}
              archived={archived}
              busyIndex={decisionBusy}
              editingIndex={editingRisk}
              editRevision={editRevision}
              onAccept={index => void decideRisk(index, { decision: 'accept' })}
              onStartEdit={(index, revision) => {
                setEditingRisk(index);
                setEditRevision(revision);
              }}
              onEditChange={setEditRevision}
              onSaveEdit={index =>
                void decideRisk(index, { decision: 'edit', revision: editRevision })
              }
              onCancelEdit={() => setEditingRisk(null)}
              onReject={handleReject}
              onClauseClick={handleRiskClauseClick}
            />
          ) : (
            <SourcesPanel
              citations={detail?.sources || []}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// 风险列表组件
function RiskSectionList(props: {
  risks: RiskItem[];
  decisions: RiskDecision[];
  decisionFor: (index: number) => RiskDecision | undefined;
  archived: boolean;
  busyIndex: number | null;
  editingIndex: number | null;
  editRevision: string;
  onAccept: (index: number) => void;
  onStartEdit: (index: number, revision: string) => void;
  onEditChange: (value: string) => void;
  onSaveEdit: (index: number) => void;
  onCancelEdit: () => void;
  onReject: (index: number) => void;
  onClauseClick: (clauseId: string) => void;
}) {
  const { risks, decisions, decisionFor, archived, busyIndex, editingIndex, editRevision, onAccept, onStartEdit, onEditChange, onSaveEdit, onCancelEdit, onReject, onClauseClick } = props;
  const [selectedRiskTab, setSelectedRiskTab] = useState('risks');

  if (risks.length === 0) {
    return (
      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
        暂无风险项
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {risks.map((risk, index) => {
        const decision = decisionFor(index);
        const riskLevelClass = RISK_LEVEL_CLASS[risk.level];

        return (
          <div key={index} className={`risk-card ${riskLevelClass}`}>
            <div className="risk-card-header">
              <span className={`risk-level-tag ${riskLevelClass}`}>
                {risk.level}
              </span>
              <span
                className="risk-clause-ref"
                onClick={() => onClauseClick(risk.excerpt?.substring(0, 20) || '')}
                style={{ display: risk.excerpt ? 'inline-block' : 'none', cursor: 'pointer' }}
              >
                {risk.excerpt?.substring(0, 20) || '条款'}
              </span>
            </div>

            {risk.risk_issue && (
              <div className="risk-title">{risk.risk_issue}</div>
            )}

            {risk.suggestion && (
              <div className="risk-rationale">
                <strong>建议：</strong> {risk.suggestion}
              </div>
            )}

            {risk.legal_basis && (
              <div className="risk-legal-basis">
                <strong>法律依据：</strong> {risk.legal_basis}
              </div>
            )}

            <div className="risk-texts">
              <div className="risk-original">
                {risk.excerpt || '（未标注原文）'}
              </div>

              {decision?.decision === 'edit' ? (
                <div className="risk-suggested">
                  {decision.revision}
                </div>
              ) : decision?.decision === 'reject' ? (
                <div className="risk-suggested" style={{ color: 'var(--text-muted)' }}>
                  已驳回：不纳入修订版
                </div>
              ) : (
                <div className="risk-suggested">
                  {risk.revision || '（未提供修改后条款）'}
                </div>
              )}
            </div>

            <div className="risk-actions">
              {!decision ? (
                <>
                  <button
                    className="button accept"
                    type="button"
                    onClick={() => onAccept(index)}
                    disabled={archived || busyIndex !== null}
                  >
                    采纳
                  </button>
                  <button
                    className="button edit"
                    type="button"
                    onClick={() => onStartEdit(index, risk.revision || '')}
                    disabled={archived || busyIndex !== null}
                  >
                    编辑
                  </button>
                  <button
                    className="button reject"
                    type="button"
                    onClick={() => onReject(index)}
                    disabled={archived || busyIndex !== null}
                  >
                    驳回
                  </button>
                </>
              ) : (
                <>
                  {decision.decision === 'accept' && (
                    <button
                      className="button revert"
                      type="button"
                      onClick={() => onReject(index)}
                      disabled={archived || busyIndex !== null}
                    >
                      撤销采纳
                    </button>
                  )}
                  {decision.decision === 'edit' && (
                    <>
                      <button
                        className="button accept"
                        type="button"
                        onClick={() => onAccept(index)}
                        disabled={archived || busyIndex !== null}
                      >
                        确认编辑
                      </button>
                      <button
                        className="button revert"
                        type="button"
                        onClick={() => onReject(index)}
                        disabled={archived || busyIndex !== null}
                      >
                        撤销编辑
                      </button>
                    </>
                  )}
                  {decision.decision === 'reject' && (
                    <button
                      className="button accept"
                      type="button"
                      onClick={() => onAccept(index)}
                      disabled={archived || busyIndex !== null}
                    >
                      重新采纳
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// 来源面板组件
function SourcesPanel(props: { citations: any[] }) {
  const { citations } = props;

  if (!citations || citations.length === 0) {
    return (
      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
        暂无法条来源
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {citations.map((source, idx) => (
        <div
          key={idx}
          style={{
            padding: '10px',
            background: 'var(--paper)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '8px',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--brand-primary)', marginBottom: '4px' }}>
            [[{source.handle}]]
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: 500 }}>
            {source.law_name || source.title}
          </div>
          {source.article != null && (
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              第 {source.article} 条
            </div>
          )}
        </div>
      ))}
    </div>
  );
}