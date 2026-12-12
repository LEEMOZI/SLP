import { useMemo } from 'react';
import type { CaseItem, HomeData, HomeItem, HomeItemKind } from './types';
import { IconGrid, IconPin, IconStar } from './icons';
import QuickActions, { type AssociationChoice } from './QuickActions';

interface Props {
  home: HomeData | null;
  loading: boolean;
  cases: CaseItem[];
  selectedCaseId: string | null;
  homeItems: Record<HomeItemKind, HomeItem[]>;
  pinnedCaseIds: string[];
  onTogglePinnedCase: (caseId: string) => void;
  onOpenCaseManagement: () => void;
  onQuickAction: (choice: AssociationChoice) => void;
  onOpenCase: (caseId: string) => void;
  onOpenStatDetail: (kind: HomeItemKind) => void;
}

const CARDS: Array<{
  kind: HomeItemKind;
  label: string;
  hint: string;
  empty: string;
}> = [
  {
    kind: 'todo',
    label: '待办事项',
    hint: '逾期期限与材料异常',
    empty: '暂无逾期或失败事项',
  },
  {
    kind: 'active',
    label: '进行中任务',
    hint: '排队中与执行中的生成任务',
    empty: '当前没有进行中的任务',
  },
  {
    kind: 'review',
    label: '待审核成果',
    hint: '尚未确认的摘要、审查与文书',
    empty: '暂无待审核成果',
  },
];

function countFor(home: HomeData | null, kind: HomeItemKind): number {
  if (!home) return 0;
  if (kind === 'todo') return home.counts.todos;
  if (kind === 'active') return home.counts.active_tasks;
  return home.counts.unconfirmed_outputs;
}

export default function HomeOverview({
  home,
  loading,
  cases,
  selectedCaseId,
  homeItems,
  pinnedCaseIds,
  onTogglePinnedCase,
  onOpenCaseManagement,
  onQuickAction,
  onOpenCase,
  onOpenStatDetail,
}: Props) {
  const pinnedSet = useMemo(() => new Set(pinnedCaseIds), [pinnedCaseIds]);
  const activeRecent = useMemo(() => {
    const byId = new Map<string, CaseItem>();
    for (const item of [...(home?.recent_cases ?? []), ...cases]) {
      if (!item.archived_at) byId.set(item.id, item);
    }
    return [...byId.values()].sort((left, right) =>
      (right.updated_at || '').localeCompare(left.updated_at || ''),
    );
  }, [home, cases]);
  const pinnedCases = useMemo(
    () =>
      pinnedCaseIds
        .map(caseId => activeRecent.find(item => item.id === caseId))
        .filter((item): item is CaseItem => Boolean(item)),
    [activeRecent, pinnedCaseIds],
  );
  const recentCases = activeRecent.filter(item => !pinnedSet.has(item.id)).slice(0, 9);

  return (
    <section className="home-overview" aria-labelledby="home-title">
      <div className="section-heading">
        <div>
          <span className="eyebrow">WORKBENCH OVERVIEW</span>
          <h2 id="home-title" className="page-heading">
            <IconGrid size={20} />
            工作台概览
            <small>汇总进行中的工作任务与待审核成果，常用功能可直接在下方开始。</small>
          </h2>
        </div>
      </div>

      <div className="home-counts">
        {CARDS.map(card => {
          const count = countFor(home, card.kind);
          const preview = homeItems[card.kind].slice(0, 3);
          return (
            <article key={card.kind} className={`home-count-card tone-${card.kind}`}>
              <div className="home-count-top">
                <div className="home-count-main">
                  <strong>{loading ? '…' : count}</strong>
                  <span className="home-count-label">{card.label}</span>
                </div>
                <span className="home-count-hint">{card.hint}</span>
              </div>

              <ul className="home-count-preview">
                {loading ? (
                  <li className="muted">正在读取…</li>
                ) : preview.length === 0 ? (
                  <li className="muted">{card.empty}</li>
                ) : (
                  preview.map(item => (
                    <li key={item.id}>
                      <span className="home-count-item-name" title={item.name}>{item.name}</span>
                      <span className="home-count-item-meta">{item.case_name || '未关联案件'}</span>
                    </li>
                  ))
                )}
              </ul>

              <button
                className="home-count-link"
                type="button"
                onClick={() => onOpenStatDetail(card.kind)}
              >
                查看全部（{loading ? '…' : count}）
                <span aria-hidden="true">→</span>
              </button>
            </article>
          );
        })}
      </div>

      <QuickActions
        cases={cases}
        selectedCaseId={selectedCaseId}
        onConfirm={onQuickAction}
      />

      {activeRecent.length > 0 && (
        <div className="home-block home-recent">
          <div className="home-recent-head">
            <h3>最近案件</h3>
            <button
              className="home-recent-more"
              type="button"
              onClick={onOpenCaseManagement}
            >
              更多 <span aria-hidden="true">→</span>
            </button>
          </div>

          <div className="home-pinned-row" aria-label="置顶案件">
            {pinnedCases.length === 0 ? (
              <span className="home-pinned-empty">置顶案件：点击案件后的图钉可置顶</span>
            ) : (
              pinnedCases.map(item => (
                <div className="home-pinned-chip" key={item.id}>
                  <button
                    type="button"
                    className="home-pinned-open"
                    onClick={() => onOpenCase(item.id)}
                    title={item.case_no || item.name}
                  >
                    <span className="home-pinned-mark" title="置顶案件" aria-label="置顶案件">
                      <IconStar size={12} />
                    </span>
                    <span className="home-pinned-name">{item.name}</span>
                    {item.stage && <em>{item.stage}</em>}
                  </button>
                  <button
                    type="button"
                    className="home-case-pin active"
                    onClick={() => onTogglePinnedCase(item.id)}
                    aria-label={`取消置顶 ${item.name}`}
                    title="取消置顶"
                  >
                    <IconPin size={13} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="home-recent-grid">
            {recentCases.map((item, index) => (
              <article className="home-recent-card" key={item.id}>
                <button
                  type="button"
                  className="home-recent-open"
                  onClick={() => onOpenCase(item.id)}
                  title={item.case_no || item.name}
                >
                  <span className="home-recent-index">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="home-recent-main">
                    <span className="home-recent-name">{item.name}</span>
                    <span className="home-recent-meta">
                      {item.case_no || item.stage || '未填写案号'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="home-case-pin"
                  onClick={() => onTogglePinnedCase(item.id)}
                  aria-label={`置顶 ${item.name}`}
                  title="置顶案件"
                >
                  <IconPin size={13} />
                </button>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
