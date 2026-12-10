import type { HomeData } from './types';
import HomeOverview from './HomeOverview';

interface Props {
  home: HomeData | null;
  loading: boolean;
  convertingId: string | null;
  onOpenCase: (caseId: string) => void;
  onConvert: (consultation: any) => void;
  onOpenClients: () => void;
  onOpenTemplates: () => void;
}

export default function HomeDashboard({
  home,
  loading,
  convertingId,
  onOpenCase,
  onConvert,
  onOpenClients,
  onOpenTemplates,
}: Props) {
  return (
    <div className="home-dashboard">
      {/* 首页头部 - macOS 风格 */}
      <header className="home-header">
        <div className="home-header-content">
          <div className="home-header-title">
            <h1>工作台</h1>
            <p className="home-header-subtitle">案件、证据与研究的统一工作空间</p>
          </div>
          <div className="home-header-actions">
            <button className="button secondary" type="button" onClick={onOpenClients}>
              <span className="icon">👥</span> 客户
            </button>
            <button className="button secondary" type="button" onClick={onOpenTemplates}>
              <span className="icon">📄</span> 模板
            </button>
          </div>
        </div>
      </header>

      {/* 统计卡片 - Cherry Studio 风格 */}
      <div className="home-stats">
        <div className="stat-card">
          <div className="stat-icon">⚡</div>
          <div className="stat-content">
            <div className="stat-value">{loading ? '…' : (home?.counts.active_tasks ?? 0)}</div>
            <div className="stat-label">进行中任务</div>
          </div>
        </div>
        <div
          className={`stat-card ${home && home.counts.unconfirmed_outputs > 0 ? 'attention' : ''}`}
        >
          <div className="stat-icon">📝</div>
          <div className="stat-content">
            <div className="stat-value">
              {loading ? '…' : (home?.counts.unconfirmed_outputs ?? 0)}
            </div>
            <div className="stat-label">待审核成果</div>
          </div>
        </div>
        <div className={`stat-card ${home && home.counts.failed_materials > 0 ? 'danger' : ''}`}>
          <div className="stat-icon">⚠️</div>
          <div className="stat-content">
            <div className="stat-value">{loading ? '…' : (home?.counts.failed_materials ?? 0)}</div>
            <div className="stat-label">解析失败材料</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">💬</div>
          <div className="stat-content">
            <div className="stat-value">
              {loading ? '…' : (home?.open_consultations.length ?? 0)}
            </div>
            <div className="stat-label">进行中咨询</div>
          </div>
        </div>
      </div>

      {/* 快速操作 - macOS 风格 */}
      <div className="home-quick-actions">
        <h2 className="section-title">快速操作</h2>
        <div className="quick-actions-grid">
          <button className="action-card" type="button" onClick={onOpenClients}>
            <span className="action-icon">👥</span>
            <span className="action-label">管理客户</span>
          </button>
          <button className="action-card" type="button" onClick={() => {}}>
            <span className="action-icon">➕</span>
            <span className="action-label">新建案件</span>
          </button>
          <button className="action-card" type="button" onClick={() => {}}>
            <span className="action-icon">🔍</span>
            <span className="action-label">统一检索</span>
          </button>
          <button className="action-card" type="button" onClick={() => {}}>
            <span className="action-icon">📚</span>
            <span className="action-label">法律研究</span>
          </button>
        </div>
      </div>

      {/* 最近案件 - macOS 风格 */}
      {home && home.recent_cases.length > 0 && (
        <div className="home-section">
          <div className="section-header">
            <h2 className="section-title">最近案件</h2>
            <button className="button secondary small" type="button" onClick={() => {}}>
              查看全部
            </button>
          </div>
          <div className="recent-cases-grid">
            {home.recent_cases.slice(0, 6).map(item => (
              <button
                type="button"
                key={item.id}
                className="case-card"
                onClick={() => onOpenCase(item.id)}
              >
                <div className="case-card-header">
                  <h3 className="case-card-title">{item.name}</h3>
                  {item.stage && <span className="case-stage-badge">{item.stage}</span>}
                </div>
                {item.case_no && <p className="case-card-subtitle">{item.case_no}</p>}
                <p className="case-card-meta">
                  {item.updated_at && new Date(item.updated_at).toLocaleDateString('zh-CN')}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 进行中咨询 - macOS 风格 */}
      <div className="home-section">
        <div className="section-header">
          <h2 className="section-title">进行中咨询</h2>
          <button className="button secondary small" type="button" onClick={() => {}}>
            查看全部
          </button>
        </div>
        {loading ? (
          <div className="empty-state compact">正在加载…</div>
        ) : !home || home.open_consultations.length === 0 ? (
          <div className="empty-state compact">暂无进行中的咨询。</div>
        ) : (
          <div className="consultation-list">
            {home.open_consultations.map(item => (
              <div key={item.id} className="consultation-card">
                <div className="consultation-card-content">
                  <h3 className="consultation-card-title">{item.title}</h3>
                  <p className="consultation-card-meta">
                    {item.client_id ? '已关联客户' : '未关联客户'} ·{' '}
                    {new Date(item.updated_at).toLocaleDateString('zh-CN')}
                  </p>
                </div>
                <button
                  type="button"
                  className="button secondary small"
                  disabled={convertingId === item.id}
                  onClick={() => onConvert(item)}
                >
                  {convertingId === item.id ? '转换中…' : '转为案件'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
