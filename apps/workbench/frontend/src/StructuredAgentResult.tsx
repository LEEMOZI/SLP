import { Fragment } from 'react';
import type {
  WorkspaceAgentFlowEdge,
  WorkspaceAgentFlowNode,
  WorkspaceAgentStructuredResult,
} from './types';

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

const FLOW_KIND_LABELS: Record<string, string> = {
  start: '开始',
  process: '步骤',
  decision: '判断',
  end: '结束',
};

function orderFlowNodes(
  nodes: WorkspaceAgentFlowNode[],
  edges: WorkspaceAgentFlowEdge[],
): WorkspaceAgentFlowNode[] {
  if (nodes.length === 0) return [];
  const ids = new Set(nodes.map(node => node.id));
  const indegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const node of nodes) {
    indegree.set(node.id, 0);
    outgoing.set(node.id, []);
  }
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target) || edge.source === edge.target) continue;
    outgoing.get(edge.source)!.push(edge.target);
    indegree.set(edge.target, (indegree.get(edge.target) || 0) + 1);
  }
  const queue = nodes.filter(node => (indegree.get(node.id) || 0) === 0).map(node => node.id);
  const orderedIds: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (orderedIds.includes(id)) continue;
    orderedIds.push(id);
    for (const next of outgoing.get(id) || []) {
      const value = (indegree.get(next) || 0) - 1;
      indegree.set(next, value);
      if (value <= 0) queue.push(next);
    }
  }
  for (const node of nodes) {
    if (!orderedIds.includes(node.id)) orderedIds.push(node.id);
  }
  return orderedIds
    .map(id => nodes.find(node => node.id === id))
    .filter((node): node is WorkspaceAgentFlowNode => Boolean(node));
}

export default function StructuredAgentResult({ result }: Props) {
  const sections = Array.isArray(result.sections) ? result.sections : [];
  const tables = Array.isArray(result.tables) ? result.tables : [];
  const timeline = Array.isArray(result.timeline) ? result.timeline : [];
  const sources = Array.isArray(result.sources) ? result.sources : [];
  const nextActions = Array.isArray(result.next_actions) ? result.next_actions : [];
  const unresolved = Array.isArray(result.unresolved_questions) ? result.unresolved_questions : [];
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];

  const flowNodes = Array.isArray(result.flowchart?.nodes)
    ? result.flowchart!.nodes.filter(node => node && typeof node.id === 'string' && node.id && node.label)
    : [];
  const flowEdges = Array.isArray(result.flowchart?.edges)
    ? result.flowchart!.edges.filter(edge => edge && edge.source && edge.target)
    : [];
  const orderedFlowNodes = orderFlowNodes(flowNodes, flowEdges);
  const edgeLabel = (source: string, target: string) =>
    flowEdges.find(edge => edge.source === source && edge.target === target)?.label || '';
  const chainEdgeKeys = new Set(
    orderedFlowNodes.slice(1).map((node, index) => `${orderedFlowNodes[index].id}->${node.id}`),
  );
  const extraEdges = flowEdges.filter(edge => !chainEdgeKeys.has(`${edge.source}->${edge.target}`));
  const nodeLabel = (id: string) => flowNodes.find(node => node.id === id)?.label || id;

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

      {orderedFlowNodes.length > 0 && (
        <section className="structured-section structured-visual">
          <h4>流程图</h4>
          <div className="structured-flow" role="list">
            {orderedFlowNodes.map((node, index) => (
              <Fragment key={node.id}>
                {index > 0 && (
                  <div className="structured-flow-arrow" aria-hidden="true">
                    <span>{edgeLabel(orderedFlowNodes[index - 1].id, node.id)}</span>
                    <i>→</i>
                  </div>
                )}
                <article
                  className={`structured-flow-node kind-${node.kind || 'process'}`}
                  role="listitem"
                >
                  <span className="structured-flow-kind">
                    {FLOW_KIND_LABELS[node.kind || 'process'] || '步骤'}
                  </span>
                  <strong>{node.label}</strong>
                  {node.detail && <p>{node.detail}</p>}
                </article>
              </Fragment>
            ))}
          </div>
          {extraEdges.length > 0 && (
            <div className="structured-flow-extra">
              {extraEdges.map((edge, index) => (
                <span key={`${edge.source}-${edge.target}-${index}`}>
                  {nodeLabel(edge.source)} → {nodeLabel(edge.target)}
                  {edge.label ? `（${edge.label}）` : ''}
                </span>
              ))}
            </div>
          )}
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
