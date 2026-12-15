import type { WorkspaceAgentStructuredResult } from './types';

interface Props {
  result: WorkspaceAgentStructuredResult;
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

export default function StructuredAgentResult({ result }: Props) {
  const conclusions = Array.isArray(result.conclusions) ? result.conclusions.filter(Boolean) : [];
  const sections = Array.isArray(result.sections) ? result.sections : [];
  const tables = Array.isArray(result.tables) ? result.tables : [];
  const contractRisks = Array.isArray(result.contract_risks) ? result.contract_risks : [];
  const timeline = Array.isArray(result.timeline) ? result.timeline : [];
  const sources = Array.isArray(result.sources) ? result.sources : [];
  const nextActions = Array.isArray(result.next_actions) ? result.next_actions : [];
  const unresolved = Array.isArray(result.unresolved_questions) ? result.unresolved_questions : [];
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];

  return (
    <div className="structured-result">
      <header className="structured-result-head">
        <span className="structured-result-kicker">结构化输出</span>
        <h3>{result.title}</h3>
        <p>{result.summary}</p>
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
        <section className="structured-conclusions" aria-label="核心结论">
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
                <li key={`${conclusion}-${index}`}>{conclusion}</li>
              ))}
            </ol>
          )}
        </section>
      )}

      {contractRisks.length > 0 && (
        <section className="structured-section structured-visual structured-contract-risks">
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
                    <td>{item.basis || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {sections.map((section, index) => (
        <section className="structured-section" key={`${section.heading}-${index}`}>
          <h4>{section.heading}</h4>
          {section.content && <p>{section.content}</p>}
          {Array.isArray(section.points) && section.points.length > 0 && (
            <ul>
              {section.points.map((point, pointIndex) => (
                <li key={`${point}-${pointIndex}`}>{point}</li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {tables
        .filter(table => Array.isArray(table.columns) && table.columns.length > 0)
        .map((table, index) => (
          <section className="structured-section structured-visual" key={`table-${index}`}>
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
                      {table.columns.map((_, columnIndex) => (
                        <td key={columnIndex}>{row?.[columnIndex] ?? ''}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}

      {timeline.length > 0 && (
        <section className="structured-section structured-visual">
          <h4>时间线</h4>
          <ol className="structured-timeline">
            {timeline.map((item, index) => (
              <li key={`${item.title}-${index}`}>
                <span className="structured-timeline-dot" aria-hidden="true" />
                <div className="structured-timeline-content">
                  {item.date && <time>{item.date}</time>}
                  <strong>{item.title}</strong>
                  {item.description && <p>{item.description}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {sources.length > 0 && (
        <section className="structured-section structured-sources">
          <h4>引用来源（{sources.length}）</h4>
          <div className="structured-source-list">
            {sources.map((source, index) => (
              <article className="structured-source" key={`${source.handle || 'source'}-${index}`}>
                <div className="structured-source-head">
                  {source.handle && <span className="structured-source-handle">{source.handle}</span>}
                  <span className="structured-source-type">
                    {SOURCE_LABELS[source.source_type || ''] || source.source_type || '来源'}
                  </span>
                  <strong>
                    {source.title ||
                      [source.law_name, source.article].filter(Boolean).join(' ') ||
                      '未命名来源'}
                  </strong>
                </div>
                {source.snippet && <p>{source.snippet}</p>}
              </article>
            ))}
          </div>
        </section>
      )}

      {nextActions.length > 0 && (
        <section className="structured-section structured-actions">
          <h4>下一步建议</h4>
          <ol>
            {nextActions.map((action, index) => (
              <li key={`${action}-${index}`}>{action}</li>
            ))}
          </ol>
        </section>
      )}

      {unresolved.length > 0 && (
        <section className="structured-section structured-unresolved">
          <h4>待核实事项</h4>
          <ul>
            {unresolved.map((item, index) => (
              <li key={`${item}-${index}`}>{item}</li>
            ))}
          </ul>
        </section>
      )}

      {warnings.length > 0 && (
        <section className="structured-section structured-warnings">
          <h4>执行提示</h4>
          <ul>
            {warnings.map((item, index) => (
              <li key={`${item}-${index}`}>{item}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
