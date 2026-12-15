/** 模型用量统计：调用次数与 Token 消耗（参考 Cherry Studio 用量分析） */

import { useEffect, useState } from 'react';
import { api } from './api';
import type { ModelUsageResponse } from './types';
import { IconBarChart, IconRefresh } from './icons';
import './UsageView.css';

type RangeKey = '7d' | '30d' | '90d' | 'all';

const RANGES: Array<{ value: RangeKey; label: string }> = [
  { value: '7d', label: '最近 7 天' },
  { value: '30d', label: '最近 30 天' },
  { value: '90d', label: '最近 90 天' },
  { value: 'all', label: '全部' },
];

const EMPTY: ModelUsageResponse = {
  range: '30d',
  summary: {
    requests: 0,
    prompt_tokens: 0,
    completion_tokens: 0,
    total_tokens: 0,
    cached_tokens: 0,
    active_days: 0,
    model_count: 0,
    avg_tokens_per_request: 0,
  },
  daily: [],
  models: [],
  providers: [],
  tasks: [],
};

function formatNumber(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(value || 0);
}

function formatTokens(value: number): string {
  if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(2)} 亿`;
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)} 万`;
  return formatNumber(value);
}

function formatDateTime(value: string): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value.slice(0, 16).replace('T', ' ');
  return parsed.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function heatLevel(tokens: number, max: number): number {
  if (tokens <= 0 || max <= 0) return 0;
  const ratio = tokens / max;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

export default function UsageView() {
  const [range, setRange] = useState<RangeKey>('30d');
  const [data, setData] = useState<ModelUsageResponse>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load(target: RangeKey) {
    setLoading(true);
    try {
      const result = await api.getUsage(target);
      setData(result);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '用量数据加载失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(range);
  }, [range]);

  const summary = data.summary;
  const daily = data.daily;
  const maxTokens = Math.max(1, ...daily.map(item => item.total_tokens));
  const maxModelTokens = Math.max(1, ...data.models.map(item => item.total_tokens));
  const maxTaskTokens = Math.max(1, ...data.tasks.map(item => item.total_tokens));
  const weekdayOffset = daily.length > 0 ? (new Date(`${daily[0].date}T00:00:00`).getDay() + 6) % 7 : 0;
  const trendDays = daily.slice(-60);
  const maxTrend = Math.max(1, ...trendDays.map(item => item.total_tokens));

  return (
    <section className="usage-view" aria-labelledby="usage-title">
      <header className="usage-head">
        <div>
          <span className="eyebrow">MODEL USAGE</span>
          <h2 id="usage-title" className="page-heading">
            <IconBarChart size={20} />
            用量
          </h2>
          <p>统计模型调用次数与 Token 消耗，了解本地与云端模型的使用情况。</p>
        </div>
        <div className="usage-head-actions">
          <div className="usage-ranges" role="tablist" aria-label="时间范围">
            {RANGES.map(item => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={range === item.value}
                className={`usage-range ${range === item.value ? 'active' : ''}`}
                onClick={() => setRange(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="button secondary usage-refresh"
            onClick={() => void load(range)}
            disabled={loading}
          >
            <IconRefresh size={14} />
            刷新
          </button>
        </div>
      </header>

      {error && (
        <div className="message error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="关闭提示">
            ×
          </button>
        </div>
      )}

      <div className="usage-overview">
        <div className="usage-metrics">
          <article className="usage-metric-card accent">
            <span className="usage-metric-label">总 Token</span>
            <strong>{formatTokens(summary.total_tokens)}</strong>
            <small>{formatNumber(summary.total_tokens)} tokens</small>
          </article>
          <article className="usage-metric-card">
            <span className="usage-metric-label">请求次数</span>
            <strong>{formatTokens(summary.requests)}</strong>
            <small>{formatNumber(summary.requests)} 次模型调用</small>
          </article>
          <article className="usage-metric-card">
            <span className="usage-metric-label">输入 Token</span>
            <strong>{formatTokens(summary.prompt_tokens)}</strong>
            <small>占总量 {summary.total_tokens ? Math.round((summary.prompt_tokens / summary.total_tokens) * 100) : 0}%</small>
          </article>
          <article className="usage-metric-card">
            <span className="usage-metric-label">输出 Token</span>
            <strong>{formatTokens(summary.completion_tokens)}</strong>
            <small>占总量 {summary.total_tokens ? Math.round((summary.completion_tokens / summary.total_tokens) * 100) : 0}%</small>
          </article>
        </div>
        <div className="usage-meta-row">
          <span>
            活跃天数 <strong>{summary.active_days}</strong>
          </span>
          <span>
            使用模型 <strong>{summary.model_count}</strong>
          </span>
          <span>
            平均每次 <strong>{formatNumber(summary.avg_tokens_per_request)}</strong> tokens
          </span>
          <span>
            缓存命中 <strong>{formatTokens(summary.cached_tokens)}</strong> tokens
          </span>
        </div>
      </div>

      <section className="usage-card usage-activity-card">
        <header className="usage-card-head">
          <div>
            <h3>每日活动</h3>
            <p>按天展示 Token 消耗强度</p>
          </div>
          <div className="usage-legend" aria-hidden="true">
            <span>少</span>
            {[0, 1, 2, 3, 4].map(level => (
              <i key={level} className={`usage-heatmap-cell level-${level}`} />
            ))}
            <span>多</span>
          </div>
        </header>
        {loading ? (
          <div className="usage-loading">正在读取用量数据…</div>
        ) : (
          <>
            <div className="usage-heatmap-scroll">
              <div className="usage-heatmap" role="img" aria-label="每日活动热力图">
                {Array.from({ length: weekdayOffset }).map((_, index) => (
                  <span className="usage-heatmap-blank" key={`blank-${index}`} />
                ))}
                {daily.map(item => (
                  <span
                    key={item.date}
                    className={`usage-heatmap-cell level-${heatLevel(item.total_tokens, maxTokens)}`}
                    title={`${item.date} · ${item.requests} 次请求 · ${formatNumber(item.total_tokens)} Token`}
                  />
                ))}
              </div>
            </div>
            <div className="usage-trend">
              <div className="usage-trend-head">
                <span>Token 趋势</span>
                <small>最近 {trendDays.length} 天</small>
              </div>
              <div className="usage-bars" role="img" aria-label="每日 Token 趋势">
                {trendDays.map(item => (
                  <span
                    key={item.date}
                    className="usage-bar"
                    title={`${item.date} · ${item.requests} 次 · ${formatNumber(item.total_tokens)} Token`}
                  >
                    <i style={{ height: `${Math.max(3, Math.round((item.total_tokens / maxTrend) * 100))}%` }} />
                  </span>
                ))}
              </div>
            </div>
          </>
        )}
      </section>

      <div className="usage-analysis-grid">
        <section className="usage-card usage-models">
          <header className="usage-card-head">
            <div>
              <h3>模型用量排行</h3>
              <p>按 Token 消耗从高到低排序</p>
            </div>
          </header>
          {data.models.length === 0 ? (
            <div className="usage-empty">
              <IconBarChart size={24} />
              <strong>暂无用量数据</strong>
              <span>发起一次模型请求后，这里会自动统计请求次数与 Token 消耗。</span>
            </div>
          ) : (
            <div className="usage-model-list">
              {data.models.map((row, index) => (
                <div className="usage-model-row" key={`${row.model}-${row.provider}`}>
                  <div className="usage-model-line">
                    <span className="usage-model-rank">{index + 1}</span>
                    <div className="usage-model-info">
                      <strong>{row.model}</strong>
                      <small>
                        {row.provider} · {row.profile_kind === 'local' ? '本地模型' : '云端模型'} ·{' '}
                        {formatDateTime(row.last_used)}
                      </small>
                    </div>
                    <div className="usage-model-numbers">
                      <strong>{formatTokens(row.total_tokens)}</strong>
                      <small>{formatNumber(row.requests)} 次</small>
                    </div>
                  </div>
                  <div className="usage-progress">
                    <span style={{ width: `${Math.max(4, Math.round((row.total_tokens / maxModelTokens) * 100))}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="usage-card usage-tasks-card">
          <header className="usage-card-head">
            <div>
              <h3>任务类型分布</h3>
              <p>按模型调用场景统计</p>
            </div>
          </header>
          {data.tasks.length === 0 ? (
            <div className="usage-empty compact">
              <span>暂无任务类型用量</span>
            </div>
          ) : (
            <div className="usage-task-list">
              {data.tasks.map(row => (
                <div className="usage-task-row" key={row.task}>
                  <div className="usage-task-line">
                    <span>{row.task}</span>
                    <strong>{formatTokens(row.total_tokens)}</strong>
                  </div>
                  <div className="usage-progress">
                    <span style={{ width: `${Math.max(4, Math.round((row.total_tokens / maxTaskTokens) * 100))}%` }} />
                  </div>
                  <small>
                    {formatNumber(row.requests)} 次 · 输入 {formatTokens(row.prompt_tokens)} · 输出{' '}
                    {formatTokens(row.completion_tokens)}
                  </small>
                </div>
              ))}
            </div>
          )}

          {data.providers.length > 0 && (
            <div className="usage-provider-list">
              <h4>服务商分布</h4>
              {data.providers.map(row => (
                <div className="usage-provider-row" key={row.provider}>
                  <span>{row.provider}</span>
                  <small>
                    {row.model_count} 个模型 · {formatNumber(row.requests)} 次
                  </small>
                  <strong>{formatTokens(row.total_tokens)}</strong>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
