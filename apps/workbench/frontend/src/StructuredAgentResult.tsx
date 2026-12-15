import { Fragment, useEffect, useMemo, useState } from 'react';
import type {
  WorkspaceAgentStructuredResult,
  WorkspaceAgentStructuredSource,
} from './types';

interface Props {
  result: WorkspaceAgentStructuredResult;
  idPrefix: string;
}

interface ActiveSource {
  handle: string;
  source: WorkspaceAgentStructuredSource;
}

const CONFIDENCE_LABELS: Record<string, string> = {
  high: '高置信度',
  medium: '中置信度',
  low: '低置信度',
};

const SOURCE_LABELS: Record<string, string> = {
  law: '法规',
  case: '案例',
  material: '案件材料',
  evidence: '证据',
};

function riskTone(level?: string | null): 'high' | 'medium' | 'low' {
  const value = (level || '').trim();
  if (value.includes('高')) return 'high';
  if (value.includes('中')) return 'medium';
  return 'low';
}

function sourceTitle(source: WorkspaceAgentStructuredSource): string {
  return (
    source.title ||
    [source.law_name, source.article].filter(Boolean).join(' ') ||
    '未命名来源'
  );
}

export default function StructuredAgentResult({ result, idPrefix }: Props) {
  const conclusions = Array.isArray(result.conclusions) ? result.conclusions.filter(Boolean) : [];
  const sections = Array.isArray(result.sections) ? result.sections : [];
  const tables = Array.isArray(result.tables) ? result.tables : [];
  const visibleTables = tables.filter(table => Array.isArray(table.columns) && table.columns.length > 0);
  const contractRisks = Array.isArray(result.contract_risks) ? result.contract_risks : [];
  const timeline = Array.isArray(result.timeline) ? result.timeline : [];
  const sources = Array.isArray(result.sources) ? result.sources : [];
  const nextActions = Array.isArray(result.next_actions) ? result.next_actions : [];
  const unresolved = Array.isArray(result.unresolved_questions) ? result.unresolved_questions : [];
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  const [activeSource, setActiveSource] = useState<ActiveSource | null>(null);
  const [resultOpen, setResultOpen] = useState(true);
  const conclusionsId = `${idPrefix}-conclusions`;
  const contractRisksId = `${idPrefix}-contract-risks`;
  const timelineId = `${idPrefix}-timeline`;
  const sourcesId = `${idPrefix}-sources`;
  const actionsId = `${idPrefix}-actions`;
  const unresolvedId = `${idPrefix}-unresolved`;
  const warningsId = `${idPrefix}-warnings`;
  const sectionId = (index: number) => `${idPrefix}-section-${index}`;
  const tableId = (index: number) => `${idPrefix}-table-${index}`;

  const sourceByHandle = useMemo(() => {
    const map = new Map<string, WorkspaceAgentStructuredSource>();
    sources.forEach((source, index) => {
      const handle = (source.handle || `S${index + 1}`).trim();
      if (handle) map.set(handle, source);
    });
    return map;
  }, [sources]);

  useEffect(() => {
    if (!activeSource) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveSource(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSource]);

  const openSource = (handle: string) => {
    const source = sourceByHandle.get(handle);
    if (source) setActiveSource({ handle, source });
  };

  const renderCitationText = (text: string) => {
    const parts = text.split(/(\[S\d+\])/g);
    return parts.map((part, index) => {
      const match = /^\[(S\d+)\]$/.exec(part);
      if (match && sourceByHandle.has(match[1])) {
        return (
          <button
            type="button"
            className="structured-citation-link"
            key={`${part}-${index}`}
            onClick={() => openSource(match[1])}
            title={`查看引用来源 ${match[1]}`}
          >
            {part}
          </button>
        );
      }
      return <Fragment key={`${part}-${index}`}>{part}</Fragment>;
    });
  };

  const renderBasis = (value?: string) => {
    const text = (value || '').trim();
    if (!text) return '—';
    const parts = text.split(/(\[?S\d+\]?)/g);
    return parts.map((part, index) => {
      const handle = part.replace(/^\[|\]$/g, '');
      if (/^S\d+$/.test(handle) && sourceByHandle.has(handle)) {
        return (
          <button
            type="button"
            className="structured-citation-link"
            key={`${part}-${index}`}
            onClick={() => openSource(handle)}
            title={`查看引用来源 ${handle}`}
          >
            {handle}
          </button>
        );
      }
      return <Fragment key={`${part}-${index}`}>{part}</Fragment>;
    });
  };

  const sourceLabel = (source: WorkspaceAgentStructuredSource) =>
    SOURCE_LABELS[source.source_type || ''] || source.source_type || '来源';

  return (
    <div className="structured-result">
      <button
        type="button"
        className="structured-result-toggle"
        onClick={() => setResultOpen(open => !open)}
        aria-expanded={resultOpen}
      >
        <span className="structured-result-dot" aria-hidden="true" />
        <strong>结构化输出</strong>
        <span className="structured-result-toggle-meta">
          {sections.length} 个章节
        </span>
        <span className="structured-result-chevron">{resultOpen ? '收起' : '展开'}</span>
      </button>
      {resultOpen && (
      <div className="structured-result-content">
      <header className="structured-result-head">
        <h3>{result.title}</h3>
        <p>{renderCitationText(result.summary)}</p>
        <div className="structured-result-badges">
          {result.confidence && (
            <span className={`structured-badge confidence-${result.confidence}`}>
              {CONFIDENCE_LABELS[result.confidence] || result.confidence}
            </span>
          )}
          {result.actual_model && <span className="structured-badge">{result.actual_model}</span>}
          {result.structured_mode && (
            <span className="structured-badge">结构化模式：{result.structured_mode}</span>
          )}
        </div>
      </header>

      {(conclusions.length > 0 || result.overall_risk) && (
        <section className="structured-conclusions" id={conclusionsId} aria-label="核心结论">
          <div className="structured-conclusions-head">
            <h4>核心结论</h4>
            {result.overall_risk && (
              <span className={`structured-risk-badge risk-${riskTone(result.overall_risk)}`}>
                总体风险：{result.overall_risk}
              </span>
            )}
          </div>
          {conclusions.length > 0 && (
            <ol>
              {conclusions.map((conclusion, index) => (
                <li key={`${conclusion}-${index}`}>{renderCitationText(conclusion)}</li>
              ))}
            </ol>
          )}
        </section>
      )}

      {contractRisks.length > 0 && (
        <section
          className="structured-section structured-visual structured-contract-risks"
          id={contractRisksId}
        >
          <h4>合同风险与修订意见表</h4>
          <div className="structured-table-wrap">
            <table className="structured-table structured-risk-table">
              <thead>
                <tr>
                  <th>序号</th>
                  <th>条款位置</th>
                  <th>原文要点</th>
                  <th>风险等级</th>
                  <th>风险说明</th>
                  <th>修改建议</th>
                  <th>建议条款文本</th>
                  <th>依据</th>
                </tr>
              </thead>
              <tbody>
                {contractRisks.map((item, index) => (
                  <tr key={`${item.clause}-${index}`}>
                    <td className="structured-risk-index">{index + 1}</td>
                    <td>{item.clause || '—'}</td>
                    <td>{item.original || '—'}</td>
                    <td>
                      <span className={`structured-risk-badge risk-${riskTone(item.risk_level)}`}>
                        {item.risk_level || '提示'}
                      </span>
                    </td>
                    <td>{item.risk || '—'}</td>
                    <td>{item.suggestion || '—'}</td>
                    <td>{item.replacement || '—'}</td>
                    <td>{renderBasis(item.basis)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {sections.map((section, index) => (
        <section
          className="structured-section"
          id={sectionId(index)}
          key={`${section.heading}-${index}`}
        >
          <h4>{section.heading}</h4>
          {section.content && (
            <div className="structured-paragraphs">
              {section.content
                .split(/\n{2,}/)
                .map(paragraph => paragraph.trim())
                .filter(Boolean)
                .map((paragraph, paragraphIndex) => (
                  <p key={`${index}-${paragraphIndex}`}>
                    {renderCitationText(paragraph)}
                  </p>
                ))}
            </div>
          )}
          {Array.isArray(section.points) && section.points.length > 0 && (
            <ul>
              {section.points.map((point, pointIndex) => (
                <li key={`${point}-${pointIndex}`}>{renderCitationText(point)}</li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {visibleTables.map((table, index) => (
          <section
            className="structured-section structured-visual"
            id={tableId(index)}
            key={`table-${index}`}
          >
            <h4>{table.title || `对比表 ${index + 1}`}</h4>
            <div className="structured-table-wrap">
              <table className="structured-table">
                <thead>
                  <tr>
                    {table.columns.map((column, columnIndex) => (
                      <th key={`${column}-${columnIndex}`}>{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(table.rows || []).map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {table.columns.map((_, columnIndex) => {
                        const cell = row?.[columnIndex] ?? '';
                        return (
                          <td key={columnIndex}>
                            {cell ? renderCitationText(cell) : ''}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}

      {timeline.length > 0 && (
        <section className="structured-section structured-visual" id={timelineId}>
          <h4>时间线</h4>
          <ol className="structured-timeline">
            {timeline.map((item, index) => (
              <li key={`${item.title}-${index}`}>
                <span className="structured-timeline-dot" aria-hidden="true" />
                <div className="structured-timeline-content">
                  {item.date && <time>{item.date}</time>}
                  <strong>{item.title}</strong>
                  {item.description && <p>{renderCitationText(item.description)}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {sources.length > 0 && (
        <section className="structured-section structured-sources" id={sourcesId}>
          <h4>引用来源（{sources.length}）</h4>
          <div className="structured-source-links">
            {sources.map((source, index) => {
              const handle = (source.handle || `S${index + 1}`).trim();
              const title = sourceTitle(source);
              return (
                <button
                  type="button"
                  className="structured-source-link"
                  key={`${handle}-${index}`}
                  onClick={() => openSource(handle)}
                  title={`点击查看引用原文：${title}`}
                >
                  <span className="structured-source-handle">{handle}</span>
                  <span className="structured-source-type">{sourceLabel(source)}</span>
                  <span className="structured-source-link-title">{title}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {nextActions.length > 0 && (
        <section className="structured-section structured-actions" id={actionsId}>
          <h4>下一步建议</h4>
          <ol>
            {nextActions.map((action, index) => (
              <li key={`${action}-${index}`}>{action}</li>
            ))}
          </ol>
        </section>
      )}

      {unresolved.length > 0 && (
        <section className="structured-section structured-unresolved" id={unresolvedId}>
          <h4>待核实事项</h4>
          <ul>
            {unresolved.map((item, index) => (
              <li key={`${item}-${index}`}>{item}</li>
            ))}
          </ul>
        </section>
      )}

      {warnings.length > 0 && (
        <section className="structured-section structured-warnings" id={warningsId}>
          <h4>执行提示</h4>
          <ul>
            {warnings.map((item, index) => (
              <li key={`${item}-${index}`}>{item}</li>
            ))}
          </ul>
        </section>
      )}
      </div>
      )}

      {activeSource && (
        <div
          className="structured-source-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setActiveSource(null);
          }}
        >
          <section
            className="structured-source-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`引用来源 ${activeSource.handle}`}
          >
            <header className="structured-source-dialog-head">
              <div className="structured-source-dialog-tags">
                <span className="structured-source-handle">{activeSource.handle}</span>
                <span className="structured-source-type">{sourceLabel(activeSource.source)}</span>
              </div>
              <button
                type="button"
                className="structured-source-dialog-close"
                onClick={() => setActiveSource(null)}
                aria-label="关闭引用来源"
              >
                ×
              </button>
            </header>
            <h3>{sourceTitle(activeSource.source)}</h3>
            <div className="structured-source-dialog-body">
              {activeSource.source.snippet ? (
                <p>{activeSource.source.snippet}</p>
              ) : (
                <p className="structured-source-empty">该来源未提供可展示的原文摘录。</p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
