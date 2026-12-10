import { useEffect, useState } from 'react';
import { api } from './api';
import type { CaseFacts, FactSheet } from './types';

const EMPTY_FACTS: CaseFacts = {
  parties: [],
  claims: [],
  amounts: [],
  timeline: [],
  evidence: [],
  jurisdiction: '',
  issues: [],
  notes: '',
};

interface Props {
  caseId: string;
  archived: boolean;
  refreshToken: number;
}

function listText(items: string[]) {
  return items.join('\n');
}

export default function CaseFactSheetPanel({ caseId, archived, refreshToken }: Props) {
  const [facts, setFacts] = useState<CaseFacts>(EMPTY_FACTS);
  const [latest, setLatest] = useState<FactSheet | null>(null);
  const [history, setHistory] = useState<FactSheet[]>([]);
  const [busy, setBusy] = useState<null | 'save' | 'confirm'>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    api
      .latestFactSheet(caseId)
      .then(sheet => {
        if (!active) return;
        setLatest(sheet);
        setFacts(sheet.facts);
      })
      .catch(() => {
        if (!active) return;
        setLatest(null);
        setFacts(EMPTY_FACTS);
      });
    api
      .listFactSheets(caseId)
      .then(result => {
        if (active) setHistory(result.items);
      })
      .catch(() => {
        if (active) setHistory([]);
      });
    return () => {
      active = false;
    };
  }, [caseId, refreshToken]);

  function update<K extends keyof CaseFacts>(key: K, value: CaseFacts[K]) {
    setFacts(current => ({ ...current, [key]: value }));
  }

  async function handleSave() {
    setBusy('save');
    setError('');
    setNotice('');
    try {
      const sheet = await api.createFactSheet(caseId, facts);
      setLatest(sheet);
      setFacts(sheet.facts);
      setNotice(
        sheet.missing_fields.length
          ? `草稿已保存（v${sheet.version_number}）；仍缺：${sheet.missing_fields.join('、')}`
          : `草稿已保存（v${sheet.version_number}），可确认`
      );
      const listed = await api.listFactSheets(caseId);
      setHistory(listed.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '事实表保存失败');
    } finally {
      setBusy(null);
    }
  }

  async function handleConfirm() {
    if (!latest) return;
    setBusy('confirm');
    setError('');
    setNotice('');
    try {
      const sheet = await api.confirmFactSheet(caseId, latest.id);
      setLatest(sheet);
      setNotice(`事实表 v${sheet.version_number} 已确认`);
      const listed = await api.listFactSheets(caseId);
      setHistory(listed.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '事实表确认失败');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel fact-sheet-panel" aria-label="结构化事实表">
      <header className="panel-section-heading">
        <h4>结构化事实表</h4>
        <span>
          {latest
            ? `v${latest.version_number} · ${latest.status === 'confirmed' ? '已确认' : '草稿'}`
            : '尚未建立'}
        </span>
      </header>

      {(error || notice) && (
        <div className={`message ${error ? 'error' : 'success'}`} role={error ? 'alert' : 'status'}>
          <span>{error || notice}</span>
        </div>
      )}

      {latest && latest.missing_fields.length > 0 && (
        <div className="fact-missing">
          缺失关键项：{latest.missing_fields.join('、')}（缺失时不能确认，先询问补齐）
        </div>
      )}

      <div className="fact-grid">
        <label className="field-label" htmlFor="fact-jurisdiction">
          管辖
        </label>
        <input
          id="fact-jurisdiction"
          className="text-input"
          value={facts.jurisdiction}
          maxLength={200}
          placeholder="如：上海市第一中级人民法院"
          onChange={event => update('jurisdiction', event.target.value)}
          disabled={archived}
        />

        <label className="field-label">当事人</label>
        <div className="fact-rows">
          {facts.parties.map((party, index) => (
            <div className="fact-row" key={index}>
              <input
                className="text-input"
                placeholder="角色（原告/被告）"
                value={party.role}
                onChange={event => {
                  const next = [...facts.parties];
                  next[index] = { ...party, role: event.target.value };
                  update('parties', next);
                }}
                disabled={archived}
              />
              <input
                className="text-input"
                placeholder="名称"
                value={party.name}
                onChange={event => {
                  const next = [...facts.parties];
                  next[index] = { ...party, name: event.target.value };
                  update('parties', next);
                }}
                disabled={archived}
              />
              <button
                className="icon-button"
                type="button"
                aria-label="删除当事人"
                onClick={() =>
                  update(
                    'parties',
                    facts.parties.filter((_, i) => i !== index)
                  )
                }
                disabled={archived}
              >
                ×
              </button>
            </div>
          ))}
          <button
            className="button secondary"
            type="button"
            disabled={archived}
            onClick={() => update('parties', [...facts.parties, { role: '', name: '', notes: '' }])}
          >
            添加当事人
          </button>
        </div>

        <label className="field-label" htmlFor="fact-claims">
          诉讼/仲裁请求（每行一条）
        </label>
        <textarea
          id="fact-claims"
          className="text-input"
          rows={3}
          value={listText(facts.claims)}
          onChange={event => update('claims', event.target.value.split('\n'))}
          disabled={archived}
        />

        <label className="field-label">金额</label>
        <div className="fact-rows">
          {facts.amounts.map((amount, index) => (
            <div className="fact-row" key={index}>
              <input
                className="text-input"
                placeholder="项目"
                value={amount.label}
                onChange={event => {
                  const next = [...facts.amounts];
                  next[index] = { ...amount, label: event.target.value };
                  update('amounts', next);
                }}
                disabled={archived}
              />
              <input
                className="text-input"
                placeholder="金额"
                value={amount.amount}
                onChange={event => {
                  const next = [...facts.amounts];
                  next[index] = { ...amount, amount: event.target.value };
                  update('amounts', next);
                }}
                disabled={archived}
              />
              <input
                className="text-input"
                placeholder="币种"
                value={amount.currency}
                onChange={event => {
                  const next = [...facts.amounts];
                  next[index] = { ...amount, currency: event.target.value };
                  update('amounts', next);
                }}
                disabled={archived}
              />
              <button
                className="icon-button"
                type="button"
                aria-label="删除金额"
                onClick={() =>
                  update(
                    'amounts',
                    facts.amounts.filter((_, i) => i !== index)
                  )
                }
                disabled={archived}
              >
                ×
              </button>
            </div>
          ))}
          <button
            className="button secondary"
            type="button"
            disabled={archived}
            onClick={() =>
              update('amounts', [...facts.amounts, { label: '', amount: '', currency: '人民币' }])
            }
          >
            添加金额
          </button>
        </div>

        <label className="field-label">时间线</label>
        <div className="fact-rows">
          {facts.timeline.map((event, index) => (
            <div className="fact-row" key={index}>
              <input
                className="text-input"
                placeholder="日期（可写“日期不明”）"
                value={event.date}
                onChange={changeEvent => {
                  const next = [...facts.timeline];
                  next[index] = { ...event, date: changeEvent.target.value };
                  update('timeline', next);
                }}
                disabled={archived}
              />
              <input
                className="text-input"
                placeholder="事件"
                value={event.event}
                onChange={changeEvent => {
                  const next = [...facts.timeline];
                  next[index] = { ...event, event: changeEvent.target.value };
                  update('timeline', next);
                }}
                disabled={archived}
              />
              <button
                className="icon-button"
                type="button"
                aria-label="删除事件"
                onClick={() =>
                  update(
                    'timeline',
                    facts.timeline.filter((_, i) => i !== index)
                  )
                }
                disabled={archived}
              >
                ×
              </button>
            </div>
          ))}
          <button
            className="button secondary"
            type="button"
            disabled={archived}
            onClick={() => update('timeline', [...facts.timeline, { date: '', event: '' }])}
          >
            添加事件
          </button>
        </div>

        <label className="field-label" htmlFor="fact-evidence">
          证据（每行一条）
        </label>
        <textarea
          id="fact-evidence"
          className="text-input"
          rows={3}
          value={listText(facts.evidence)}
          onChange={event => update('evidence', event.target.value.split('\n'))}
          disabled={archived}
        />

        <label className="field-label" htmlFor="fact-issues">
          争议焦点（每行一条）
        </label>
        <textarea
          id="fact-issues"
          className="text-input"
          rows={3}
          value={listText(facts.issues)}
          onChange={event => update('issues', event.target.value.split('\n'))}
          disabled={archived}
        />

        <label className="field-label" htmlFor="fact-notes">
          备注
        </label>
        <textarea
          id="fact-notes"
          className="text-input"
          rows={2}
          value={facts.notes}
          onChange={event => update('notes', event.target.value)}
          disabled={archived}
        />
      </div>

      <div className="decision-actions">
        <button
          className="button primary"
          type="button"
          disabled={archived || busy !== null}
          onClick={() => void handleSave()}
        >
          {busy === 'save' ? '保存中…' : '保存新版本'}
        </button>
        <button
          className="button secondary"
          type="button"
          disabled={
            archived ||
            busy !== null ||
            !latest ||
            latest.status === 'confirmed' ||
            latest.missing_fields.length > 0
          }
          onClick={() => void handleConfirm()}
        >
          {busy === 'confirm' ? '确认中…' : '确认事实表'}
        </button>
      </div>

      <details className="fact-history">
        <summary>版本历史（{history.length}）</summary>
        <ul>
          {history.map(sheet => (
            <li key={sheet.id}>
              v{sheet.version_number} · {sheet.status === 'confirmed' ? '已确认' : '草稿'} ·{' '}
              {new Date(sheet.created_at).toLocaleString('zh-CN')}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
