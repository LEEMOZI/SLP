/** 知识库：关键词检索全部案件的材料与证据 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { IconDatabase } from '../icons';
import './KnowledgeView.css';

type Hit = Awaited<ReturnType<typeof api.searchKnowledge>>[number];

interface Props {
  initialQuery?: string;
  onInitialConsumed?: () => void;
}

export default function KnowledgeView({ initialQuery, onInitialConsumed }: Props) {
  const [query, setQuery] = useState(initialQuery ?? '');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const seedConsumed = useRef(false);

  const runQuery = useCallback(async (raw: string) => {
    const trimmed = raw.trim();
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
  }, []);

  useEffect(() => {
    if (!initialQuery || seedConsumed.current) return;
    seedConsumed.current = true;
    setQuery(initialQuery);
    onInitialConsumed?.();
    void runQuery(initialQuery);
  }, [initialQuery, onInitialConsumed, runQuery]);

  return (
    <main className="knowledge-main">
      <div className="knowledge-header">
        <h1 className="page-heading">
          <IconDatabase size={20} />
          知识库
        </h1>
        <p className="knowledge-sub">在全部案件的材料段落与检索证据中查找，只返回可回溯结果</p>
      </div>

      <div className="knowledge-search">
        <input
          className="text-input"
          placeholder="输入关键词，如：试用期"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') void runQuery(query);
          }}
        />
        <button
          className="btn-primary"
          type="button"
          onClick={() => void runQuery(query)}
          disabled={loading}
        >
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
