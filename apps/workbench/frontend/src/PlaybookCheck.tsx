/** C2：按审查规则检查合同条款（确定性，不调模型） */

import { useState } from 'react';
import { api } from './api';
import './PlaybookCheck.css';

interface Props {
  caseId: string;
  materialId: string;
  archived: boolean;
  ourRole?: string;
  onManageRules?: () => void;
}

type CheckResult = Awaited<ReturnType<typeof api.runPlaybookCheck>>;

const SEVERITY_LABEL: Record<string, string> = {
  HIGH: '高危',
  MEDIUM: '中等',
  LOW: '提示',
};

export default function PlaybookCheck({
  caseId,
  materialId,
  archived,
  ourRole,
  onManageRules,
}: Props) {
  const [result, setResult] = useState<CheckResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  const run = async () => {
    setRunning(true);
    setError('');
    try {
      const data = await api.runPlaybookCheck(caseId, materialId, ourRole);
      setResult(data);
      setOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '检查失败');
    } finally {
      setRunning(false);
    }
  };

  const missing = result?.findings.filter(item => item.status === 'missing') ?? [];
  const matched = result?.findings.filter(item => item.status === 'matched') ?? [];

  return (
    <div className="playbook-check">
      <div className="playbook-check-bar">
        <button
          className="btn-secondary"
          type="button"
          onClick={() => void run()}
          disabled={running || archived}
        >
          {running ? '检查中…' : '按审查规则检查'}
        </button>
        {onManageRules && (
          <button className="playbook-manage-link" type="button" onClick={onManageRules}>
            管理审查规则
          </button>
        )}
        {result && (
          <button className="playbook-check-toggle" type="button" onClick={() => setOpen(v => !v)}>
            {open ? '收起结果' : '展开结果'}
          </button>
        )}
        {result && (
          <span className="playbook-check-summary">
            规则 {result.rule_count} · 缺失 <strong>{result.missing_count}</strong> · 命中{' '}
            {result.matched_count} · 条款 {result.clause_count}
          </span>
        )}
      </div>

      {error && <div className="view-error" role="alert">{error}</div>}

      {open && result && (
        <div className="playbook-check-body">
          {result.rule_count === 0 && (
            <div className="playbook-check-empty">
              没有启用中的 Playbook 规则。请到「审查规则」新增或启用规则后重试。
            </div>
          )}

          {missing.length > 0 && (
            <section className="playbook-check-section">
              <h4>缺失条款（{missing.length}）</h4>
              <ul>
                {missing.map(item => (
                  <li key={item.rule_id} className="playbook-check-item missing">
                    <span className={`playbook-sev ${item.severity.toLowerCase()}`}>
                      {SEVERITY_LABEL[item.severity] || item.severity}
                    </span>
                    <span className="playbook-check-name">{item.rule_name}</span>
                    <span className="playbook-check-topic">主题：{item.clause_topic}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {matched.length > 0 && (
            <section className="playbook-check-section">
              <h4>命中条款（{matched.length}）</h4>
              <ul>
                {matched.map(item => (
                  <li key={item.rule_id} className="playbook-check-item">
                    <span className={`playbook-sev ${item.severity.toLowerCase()}`}>
                      {SEVERITY_LABEL[item.severity] || item.severity}
                    </span>
                    <span className="playbook-check-name">{item.rule_name}</span>
                    <ul className="playbook-check-matches">
                      {item.matches.map(match => (
                        <li key={match.clause_id}>
                          <strong>{match.number || match.clause_id}</strong>
                          {match.title ? ` ${match.title}` : ''}
                          <span className="playbook-check-snippet">{match.snippet}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
