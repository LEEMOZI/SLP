import type { CaseItem, HomeData } from './types';
import QuickActions, { type AssociationChoice } from './QuickActions';

interface Props {
  home: HomeData | null;
  loading: boolean;
  cases: CaseItem[];
  selectedCaseId: string | null;
  onQuickAction: (choice: AssociationChoice) => void;
  onOpenCase: (caseId: string) => void;
  onOpenClients: () => void;
  onOpenTemplates: () => void;
}

export default function HomeOverview({
  home,
  loading,
  cases,
  selectedCaseId,
  onQuickAction,
  onOpenCase,
  onOpenClients,
  onOpenTemplates,
}: Props) {
  return (
    <section className="home-overview" aria-labelledby="home-title">
      <div className="section-heading">
        <div>
          <span className="eyebrow">WORKBENCH OVERVIEW</span>
          <h2 id="home-title">工作台概览</h2>
          <p>汇总进行中的工作任务与待审核成果，常用功能可直接在下方开始。</p>
        </div>
        <div className="workspace-actions">
          <button className="button secondary" type="button" onClick={onOpenClients}>
            客户与联系人
          </button>
          <button className="button secondary" type="button" onClick={onOpenTemplates}>
            模板库
          </button>
        </div>
      </div>

      <div className="home-counts">
        <div className="home-count-card">
          <strong>{loading ? '…' : (home?.counts.active_tasks ?? 0)}</strong>
          <span>进行中任务</span>
        </div>
        <div
          className={`home-count-card ${home && home.counts.unconfirmed_outputs > 0 ? 'attention' : ''}`}
        >
          <strong>{loading ? '…' : (home?.counts.unconfirmed_outputs ?? 0)}</strong>
          <span>待审核成果</span>
        </div>
        <div
          className={`home-count-card ${home && home.counts.failed_materials > 0 ? 'danger' : ''}`}
        >
          <strong>{loading ? '…' : (home?.counts.failed_materials ?? 0)}</strong>
          <span>解析失败材料</span>
        </div>
      </div>

      <QuickActions
        cases={cases}
        selectedCaseId={selectedCaseId}
        onConfirm={onQuickAction}
      />

      {home && home.recent_cases.length > 0 && (
        <div className="home-block home-recent">
          <h3>最近案件</h3>
          <div className="home-case-chips">
            {home.recent_cases.slice(0, 6).map(item => (
              <button
                type="button"
                key={item.id}
                className="home-case-chip"
                onClick={() => onOpenCase(item.id)}
                title={item.case_no || item.name}
              >
                <span>{item.name}</span>
                {item.stage && <em>{item.stage}</em>}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
