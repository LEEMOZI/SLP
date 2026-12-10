/** D2 跨案知识库：关键词检索全部案件的材料与证据 */

import { useState } from 'react';
import { api } from '../api';
import './KnowledgeView.css';

type Hit = Awaited<ReturnType<typeof api.searchKnowledge>>[number];

export default function KnowledgeView() {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setError('请输入至少 2 个字');
      return;
    }
    setLoading(true);
    setError('');
    try {
      setHits(await api.searchKnowledge(trimmed));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '检索失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="knowledge-main">
      <div className="knowledge-header">
        <h1>跨案知识库</h1>
        <p className="knowledge-sub">在全部案件的材料段落与检索证据中查找，只返回可回溯结果</p>
      </div>

      <div className="knowledge-search">
        <input
          className="text-input"
          placeholder="输入关键词，如：试用期"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') void run();
          }}
        />
        <button className="btn-primary" type="button" onClick={() => void run()} disabled={loading}>
          {loading ? '检索中…' : '检索'}
        </button>
      </div>

      {error && <div className="view-error" role="alert">{error}</div>}

      {hits === null ? (
        <div className="knowledge-empty">输入关键词开始检索</div>
      ) : hits.length === 0 ? (
        <div className="knowledge-empty">没有匹配结果</div>
      ) : (
        <ul className="knowledge-list">
          {hits.map(hit => (
            <li key={`${hit.kind}:${hit.source_id}`} className="knowledge-item">
              <div className="knowledge-item-head">
                <span className="knowledge-case">{hit.case_name}</span>
                <span className="knowledge-kind">{hit.kind === 'evidence' ? '检索证据' : '材料段落'}</span>
                <span className="knowledge-title">{hit.title}</span>
              </div>
              <p className="knowledge-snippet">{hit.snippet}</p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
