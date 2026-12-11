import type { CaseItem, HomeData } from './types';
import { IconGrid } from './icons';
import QuickActions, { type AssociationChoice } from './QuickActions';

const LEGAL_QUOTES = [
  { text: '法者，天下之程式也，万事之仪表也。', source: '《管子》' },
  { text: '徒善不足以为政，徒法不能以自行。', source: '《孟子》' },
  { text: '法不阿贵，绳不挠曲。', source: '《韩非子》' },
  { text: '天下之事，不难于立法，而难于法之必行。', source: '张居正' },
  { text: '国无常强，无常弱。奉法者强则国强，奉法者弱则国弱。', source: '《韩非子》' },
  { text: '立善法于天下，则天下治。', source: '王安石' },
  { text: '法律的生命不在于逻辑，而在于经验。', source: '霍姆斯' },
  { text: '法律必须被信仰，否则它将形同虚设。', source: '伯尔曼' },
];

/** 模块加载时随机一次：同一次打开 APP 内保持稳定，重新打开自动换一条 */
const HOME_QUOTE = LEGAL_QUOTES[Math.floor(Math.random() * LEGAL_QUOTES.length)];

interface Props {
  home: HomeData | null;
  loading: boolean;
  cases: CaseItem[];
  selectedCaseId: string | null;
  onQuickAction: (choice: AssociationChoice) => void;
  onOpenCase: (caseId: string) => void;
}

export default function HomeOverview({
  home,
  loading,
  cases,
  selectedCaseId,
  onQuickAction,
  onOpenCase,
}: Props) {
  return (
    <section className="home-overview" aria-labelledby="home-title">
      <div className="section-heading">
        <div>
          <span className="eyebrow">WORKBENCH OVERVIEW</span>
          <h2 id="home-title" className="page-heading">
            <IconGrid size={20} />
            工作台概览
          </h2>
          <p>汇总进行中的工作任务与待审核成果，常用功能可直接在下方开始。</p>
          <p className="home-quote">
            “{HOME_QUOTE.text}”
            <span>—— {HOME_QUOTE.source}</span>
          </p>
        </div>
      </div>

      <div className="home-counts">
        <div
          className={`home-count-card ${home && home.counts.todos > 0 ? 'danger' : ''}`}
        >
          <strong>{loading ? '…' : (home?.counts.todos ?? 0)}</strong>
          <span>待办事项</span>
        </div>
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
