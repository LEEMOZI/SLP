import type { ConsultationItem, HomeData } from './types';

interface Props {
  home: HomeData | null;
  loading: boolean;
  convertingId: string | null;
  onOpenCase: (caseId: string) => void;
  onConvert: (consultation: ConsultationItem) => void;
  onOpenClients: () => void;
  onOpenTemplates: () => void;
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HomeOverview({
  home,
  loading,
  convertingId,
  onOpenCase,
  onConvert,
  onOpenClients,
  onOpenTemplates,
}: Props) {
  return (
    <section className="home-overview" aria-labelledby="home-title">
      <div className="section-heading">
        <div>
          <span className="eyebrow">WORKBENCH OVERVIEW</span>
          <h2 id="home-title">工作台概览</h2>
          <p>汇总进行中的工作任务、待审核成果与咨询线索。</p>
        </div>
        <div className="workspace-actions">
          <button className="button secondary" type="button" onClick={onOpenClients}>
            客户与联系人
          </button>
          <button className="button secondary" type="button" onClick={onOpenTemplates}>
            文书模板库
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
        <div className="home-count-card">
          <strong>{loading ? '…' : (home?.open_consultations.length ?? 0)}</strong>
          <span>进行中咨询</span>
        </div>
      </div>

      {home && home.recent_cases.length > 0 && (
        <div className="home-block">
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

      <div className="home-block">
        <h3>进行中咨询</h3>
        {loading ? (
          <div className="empty-state compact">正在加载…</div>
        ) : !home || home.open_consultations.length === 0 ? (
          <div className="empty-state compact">暂无进行中的咨询。</div>
        ) : (
          <ul className="consultation-list">
            {home.open_consultations.map(item => (
              <li key={item.id} className="consultation-item">
                <div>
                  <strong>{item.title}</strong>
                  <span>
                    {item.client_id ? '已关联客户' : '未关联客户'} · 更新于{' '}
                    {formatTime(item.updated_at)}
                  </span>
                </div>
                <button
                  type="button"
                  className="button secondary"
                  disabled={convertingId === item.id}
                  onClick={() => onConvert(item)}
                >
                  {convertingId === item.id ? '转换中…' : '转为案件'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
