import MatterNav from './MatterNav';
import AgentChatPage, { type AgentChatSession } from './AgentChatPage';
import AgentRunsView from './AgentRunsView';
import AgentWorkspace from './AgentWorkspace';
import {
  AGENT_BY_VIEW,
  AGENTS,
  loadAgentConfig,
  type AgentAttachment,
  type AgentId,
} from './agents';
import AuditView from './views/AuditView';
import CaseDashboard from './CaseDashboard';
import CaseFactSheetPanel from './CaseFactSheetPanel';
import CasePackageView from './views/CasePackageView';
import CasePickerPanel from './CasePickerPanel';
import CaseTimeline from './CaseTimeline';
import ClientsView from './views/ClientsView';
import ConsultationsView from './views/ConsultationsView';
import ContractReviewPanel from './ContractReviewPanel';
import DeadlinesView from './views/DeadlinesView';
import ExtractionTablesView from './views/ExtractionTablesView';
import FilesView from './views/FilesView';
import HelpView from './views/HelpView';
import HomeOverview from './HomeOverview';
import InboxView from './views/InboxView';
import KnowledgeView from './views/KnowledgeView';
import LitigationDraftingPanel from './LitigationDraftingPanel';
import MaterialsPanel from './MaterialsPanel';
import McpSettingsView from './views/McpSettingsView';
import ModelConfigView from './views/ModelConfigView';
import PlaybookView from './views/PlaybookView';
import ResearchPanel from './ResearchPanel';
import SearchPanel from './SearchPanel';
import SettingsView, { type UpdateStatus } from './SettingsView';
import SkillSettingsView from './views/SkillSettingsView';
import StatDetailView from './views/StatDetailView';
import TaskCenter from './TaskCenter';
import UsageView from './UsageView';
import TemplateLibraryView from './TemplateLibraryView';
import WorkflowView from './views/WorkflowView';
import { CASE_CATEGORIES, categoryPath } from './caseTaxonomy';
import { IconPin } from './icons';
import { contentView, MODULE_INTROS, type View } from './navigation';
import type { AssociationChoice } from './QuickActions';
import type {
  AgentRun,
  CaseItem,
  HomeData,
  HomeItem,
  HomeItemKind,
  LitigationDocType,
  ReadinessReport,
  SourceReference,
  TaskItem,
} from './types';

function formatDate(value: string | null) {
  if (!value) return '尚未打开';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

type SearchSeedValue = {
  question: string;
  mode: 'law' | 'cases';
  filters?: { cause?: string; court?: string; yearFrom?: string; yearTo?: string };
};

type AgentResourceSeed = {
  workflow: string;
  resourceId: string;
};

export interface AppViewContentProps {
  view: View;
  setView: (view: View) => void;
  activeAgentChat: AgentChatSession | null;
  setActiveAgentChat: (session: AgentChatSession | null) => void;
  launchAgentChat: (
    agentId: AgentId,
    question: string,
    params: Record<string, string>,
    caseName: string | undefined,
    returnView: View,
    caseId?: string,
    displayQuestion?: string,
    attachments?: AgentAttachment[],
  ) => void;
  cases: CaseItem[];
  selectedCase: CaseItem | null;
  setSelectedCase: (item: CaseItem | null) => void;
  contextPaneCollapsed: boolean;
  setContextPaneCollapsed: (collapsed: boolean) => void;
  home: HomeData | null;
  loadingHome: boolean;
  homeItems: Record<HomeItemKind, HomeItem[]>;
  pinnedCaseIds: string[];
  togglePinnedCase: (caseId: string) => void;
  handleQuickAction: (choice: AssociationChoice) => void;
  handleOpen: (caseId: string) => void;
  setCategoryFilter: (value: string) => void;
  setSubFilter: (value: string) => void;
  setStatKind: (kind: HomeItemKind) => void;
  setCreateDialogOpen: (open: boolean) => void;
  includeArchived: boolean;
  setIncludeArchived: (value: boolean) => void;
  loadingCases: boolean;
  activeCount: number;
  filteredCases: CaseItem[];
  filterNode: (typeof CASE_CATEGORIES)[number] | undefined;
  subFilter: string;
  retryTask: TaskItem | null;
  setRetryTask: (task: TaskItem | null) => void;
  openCaseEditor: () => void;
  handleArchive: () => void;
  researchRefreshToken: number;
  clearRetryRequest: () => void;
  addingResearch: boolean;
  handleAddResearchSources: (sources: SourceReference[]) => void;
  focusSegmentId: string | null;
  setFocusSegmentId: (id: string | null) => void;
  handleToggleResearchSource: (source: SourceReference) => void;
  stagedSources: SourceReference[];
  searchSeed: SearchSeedValue | null;
  setSearchSeed: (seed: SearchSeedValue | null) => void;
  activeSummaryId: string | null;
  setActiveSummaryId: (id: string | null) => void;
  analysisSeed: string;
  setAnalysisSeed: (value: string) => void;
  contractTab: 'review' | 'playbook';
  setContractTab: (tab: 'review' | 'playbook') => void;
  reviewSeed: string;
  setReviewSeed: (value: string) => void;
  agentResourceSeed: AgentResourceSeed | null;
  setAgentResourceSeed: (seed: AgentResourceSeed | null) => void;
  draftSeed: string;
  setDraftSeed: (value: string) => void;
  draftSeedType: LitigationDocType;
  handleRetryTask: (task: TaskItem) => void;
  handleOpenAgentResource: (run: AgentRun) => void;
  setError: (message: string) => void;
  setNotice: (message: string) => void;
  setInboxUnread: (count: number) => void;
  clientCategory: string;
  loadClients: () => void;
  knowledgeSeed: string;
  setKnowledgeSeed: (value: string) => void;
  consultSeed: string;
  setConsultSeed: (value: string) => void;
  consultSeedSummary: string;
  setConsultSeedSummary: (value: string) => void;
  loadCases: () => void;
  loadHome: () => void;
  readiness: ReadinessReport | null;
  checkingHealth: boolean;
  loadReadiness: () => void;
  startUpdateCheck: () => void;
  installUpdate: () => void;
  updateStatus: UpdateStatus;
  availableVersion: string;
  updateAvailable: boolean;
  notice: string;
  error: string;
  statKind: HomeItemKind;
}

export default function AppViewContent({
  view: route,
  setView,
  activeAgentChat,
  setActiveAgentChat,
  launchAgentChat,
  cases,
  selectedCase,
  setSelectedCase,
  contextPaneCollapsed,
  setContextPaneCollapsed,
  home,
  loadingHome,
  homeItems,
  pinnedCaseIds,
  togglePinnedCase,
  handleQuickAction,
  handleOpen,
  setCategoryFilter,
  setSubFilter,
  setStatKind,
  setCreateDialogOpen,
  includeArchived,
  setIncludeArchived,
  loadingCases,
  activeCount,
  filteredCases,
  filterNode,
  subFilter,
  retryTask,
  setRetryTask,
  openCaseEditor,
  handleArchive,
  researchRefreshToken,
  clearRetryRequest,
  addingResearch,
  handleAddResearchSources,
  focusSegmentId,
  setFocusSegmentId,
  handleToggleResearchSource,
  stagedSources,
  searchSeed,
  setSearchSeed,
  activeSummaryId,
  setActiveSummaryId,
  analysisSeed,
  setAnalysisSeed,
  contractTab,
  setContractTab,
  reviewSeed,
  setReviewSeed,
  agentResourceSeed,
  setAgentResourceSeed,
  draftSeed,
  setDraftSeed,
  draftSeedType,
  handleRetryTask,
  handleOpenAgentResource,
  setError,
  setNotice,
  setInboxUnread,
  clientCategory,
  loadClients,
  knowledgeSeed,
  setKnowledgeSeed,
  consultSeed,
  setConsultSeed,
  consultSeedSummary,
  setConsultSeedSummary,
  loadCases,
  loadHome,
  readiness,
  checkingHealth,
  loadReadiness,
  startUpdateCheck,
  installUpdate,
  updateStatus,
  availableVersion,
  updateAvailable,
  notice,
  error,
  statKind,
}: AppViewContentProps) {
  const view = contentView(route);
  if (activeAgentChat) {
    return (
      <div className="view-content">
        <AgentChatPage
          session={activeAgentChat}
          onBack={() => {
            const back = activeAgentChat.returnView as View;
            setActiveAgentChat(null);
            setView(back);
          }}
        />
      </div>
    );
  }

  const activeAgentId = AGENT_BY_VIEW[route];
  const activeAgent = activeAgentId ? AGENTS[activeAgentId] : null;

  if (activeAgent) {
    return (
      <div className="view-content">
        <AgentWorkspace
          key={activeAgent.id}
          agent={activeAgent}
          cases={cases}
          selectedCaseId={selectedCase?.id ?? null}
          contextCollapsed={Boolean(selectedCase) && contextPaneCollapsed}
          onExpandContext={() => setContextPaneCollapsed(false)}
          onOpenChat={({
            agent,
            params,
            caseName,
            caseId,
            question,
            displayQuestion,
            attachments,
          }) => {
            launchAgentChat(
              agent.id,
              question,
              params,
              caseName,
              view,
              caseId,
              displayQuestion,
              attachments,
            );
          }}
          onOpenHistory={task => {
            setActiveAgentChat({
              id: task.id,
              agent: activeAgent,
              config: loadAgentConfig(activeAgent),
              params: task.params ?? {},
              caseName: task.caseName,
              caseId: task.caseId,
              initialAttachments: task.attachments,
              messages: task.messages,
              title: task.title,
              createdAt: task.createdAt,
              returnView: view,
            });
          }}
        />
      </div>
    );
  }

  switch (view) {
    case 'overview':        return (
      <div className="view-content">
        <HomeOverview
          home={home}
          loading={loadingHome}
          cases={cases}
          selectedCaseId={selectedCase?.id ?? null}
          homeItems={homeItems}
          pinnedCaseIds={pinnedCaseIds}
          onTogglePinnedCase={togglePinnedCase}
          onOpenCaseManagement={() => {
            setCategoryFilter('');
            setSubFilter('');
            setSelectedCase(null);
            setView('my-cases');
          }}
          onQuickAction={handleQuickAction}
          onOpenCase={caseId => handleOpen(caseId)}
          onOpenStatDetail={kind => {
            setStatKind(kind);
            setView('stat-detail');
          }}
        />
      </div>
    );

    case 'my-cases':
      return (
        <div className="view-content">
          <div className="workspace-layout">
            <aside className="case-panel" aria-labelledby="case-list-title">
              <div className="case-panel-heading">
                <div>
                  <span className="eyebrow">CASE FILES</span>
                  <h2 id="case-list-title">我的案件</h2>
                </div>
                <span className="count-badge">
                  {includeArchived ? cases.length : activeCount}
                </span>
              </div>
              <button
                className="button primary full-width"
                type="button"
                onClick={() => setCreateDialogOpen(true)}
              >
                <span aria-hidden="true">＋</span> 新建案件
              </button>
              {filterNode && filterNode.children.length > 0 && (
                <div className="category-filter sub">
                  {filterNode.children.map(child => (
                    <button
                      type="button"
                      key={child.value}
                      className={`category-chip ${subFilter === child.value ? 'active' : ''}`}
                      onClick={() => setSubFilter(child.value)}
                    >
                      {child.label}
                    </button>
                  ))}
                </div>
              )}

              <label className="archive-filter">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={event => setIncludeArchived(event.target.checked)}
                />
                显示已归档案件
              </label>
              <div className="case-list">
                {loadingCases ? (
                  <div className="empty-state compact">正在加载案件…</div>
                ) : filteredCases.length === 0 ? (
                  <div className="empty-state compact">
                    <strong>{includeArchived ? '暂无案件' : '暂无进行中的案件'}</strong>
                    <span>创建案件后，可在这里继续工作。</span>
                  </div>
                ) : (
                  filteredCases.map(item => (
                    <div className="case-list-row" key={item.id}>
                      <button
                        className={[
                          'case-list-item',
                          item.archived_at ? 'archived' : '',
                          selectedCase?.id === item.id ? 'selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        type="button"
                        onClick={() => {
                          setRetryTask(null);
                          if (item.archived_at) {
                            setSelectedCase(item);
                            setView('my-cases');
                          } else {
                            handleOpen(item.id);
                            setView('my-cases');
                          }
                        }}
                      >
                        <span className="case-list-title">{item.name}</span>
                        {item.case_category && (
                          <span className={`case-category-badge ${item.case_category.toLowerCase()}`}>
                            {categoryPath(item.case_category, item.case_subcategory)}
                          </span>
                        )}
                        <span className="case-list-date">
                          {item.archived_at ? '已归档' : `更新于 ${new Intl.DateTimeFormat('zh-CN', {
                            year: 'numeric',
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          }).format(new Date(item.updated_at))}`}
                        </span>
                      </button>
                      {!item.archived_at && (
                        <button
                          type="button"
                          className={`case-pin-btn ${pinnedCaseIds.includes(item.id) ? 'active' : ''}`}
                          onClick={() => togglePinnedCase(item.id)}
                          aria-label={
                            pinnedCaseIds.includes(item.id)
                              ? `取消置顶 ${item.name}`
                              : `置顶 ${item.name}`
                          }
                          title={pinnedCaseIds.includes(item.id) ? '取消置顶' : '置顶案件'}
                        >
                          <IconPin size={13} />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </aside>

            {selectedCase ? (
              <section key={selectedCase.id} className="case-workspace" aria-label="案件详情">
                <button
                  className="case-back"
                  type="button"
                  onClick={() => setSelectedCase(null)}
                >
                  ← 收起详情
                </button>
                <div className="workspace-heading">
                  <div>
                    <span className="eyebrow">案件工作空间</span>
                    <div className="case-title-row">
                      <h2>{selectedCase.name}</h2>
                      {selectedCase.archived_at && (
                        <span className="archived-badge">已归档</span>
                      )}
                      {selectedCase.confidentiality !== 'normal' && (
                        <span
                          className={`archived-badge confidentiality-${selectedCase.confidentiality}`}
                        >
                          {selectedCase.confidentiality === 'secret' ? '绝密' : '保密'}
                        </span>
                      )}
                    </div>

                    <div className="case-tags">
                      {selectedCase.case_no && (
                        <span className="case-tag">案号：{selectedCase.case_no}</span>
                      )}
                      {selectedCase.case_type && (
                        <span className="case-tag">{selectedCase.case_type}</span>
                      )}
                      {selectedCase.jurisdiction && (
                        <span className="case-tag">{selectedCase.jurisdiction}</span>
                      )}
                      {selectedCase.stage && (
                        <span className="case-tag">阶段：{selectedCase.stage}</span>
                      )}
                      {selectedCase.client_name && (
                        <span className="case-tag">客户：{selectedCase.client_name}</span>
                      )}
                      {selectedCase.lead_user && (
                        <span className="case-tag">负责人：{selectedCase.lead_user}</span>
                      )}
                      {selectedCase.opposing_party && (
                        <span className="case-tag">对方：{selectedCase.opposing_party}</span>
                      )}
                    </div>
                  </div>
                  {!selectedCase.archived_at && (
                    <div className="workspace-actions">
                      <button
                        className="button secondary"
                        type="button"
                        onClick={() => openCaseEditor()}
                      >
                        编辑信息
                      </button>
                      <button
                        className="button danger-quiet"
                        type="button"
                        onClick={() => handleArchive()}
                      >
                        归档案件
                      </button>
                    </div>
                  )}
                </div>
                <MatterNav archived={Boolean(selectedCase.archived_at)} open={target => {
                  if (target === 'matter-contract') setContractTab('review');
                  setView(target);
                }} />
                <div className="case-metadata">
                  <div>
                    <span>创建时间</span>
                    <strong>{selectedCase.created_at ? formatDate(selectedCase.created_at) : 'N/A'}</strong>
                  </div>
                  <div>
                    <span>最近打开</span>
                    <strong>{selectedCase.last_opened_at ? formatDate(selectedCase.last_opened_at) : 'N/A'}</strong>
                  </div>
                  <div>
                    <span>最近更新</span>
                    <strong>{selectedCase.updated_at ? formatDate(selectedCase.updated_at) : 'N/A'}</strong>
                  </div>
                </div>
                <CaseDashboard caseId={selectedCase.id} refreshToken={researchRefreshToken} />
                <CaseFactSheetPanel
                  caseId={selectedCase.id}
                  archived={Boolean(selectedCase.archived_at)}
                  refreshToken={researchRefreshToken}
                />
                <CaseTimeline caseId={selectedCase.id} refreshToken={researchRefreshToken} />
                <MaterialsPanel
                  caseId={selectedCase.id}
                  archived={Boolean(selectedCase.archived_at)}
                  retryTask={
                    retryTask?.task_type === 'parse' && retryTask.case_id === selectedCase.id
                      ? retryTask
                      : null
                  }
                  onRetryHandled={clearRetryRequest}
                  addingResearch={addingResearch}
                  onAddResearchSource={(source) => handleAddResearchSources([source])}
                  focusSegmentId={focusSegmentId}
                  onFocusHandled={() => setFocusSegmentId(null)}
                />
              </section>
            ) : (
              <div className="case-detail-empty">
                <span className="eyebrow">CASE DETAIL</span>
                <h2>选择一个案件查看详情</h2>
                <p>左侧列表保持可见；点击任一案件，在右侧查看案件概览与时间线。</p>
              </div>
            )}
          </div>
        </div>
      );

    case 'materials':
    case 'search':
    case 'law-search':
    case 'case-search':
    case 'research':
    case 'contract':
    case 'litigation':
    case 'extraction-tables':
    case 'workflow':
      return (
        <div className="view-content">
          {selectedCase ? (
            <>
              <div className="case-context-bar">
                <div className="case-context-info">
                  <span className="case-context-name">{selectedCase.name}</span>
                  {selectedCase.archived_at && (
                    <span className="case-context-archived">已归档</span>
                  )}
                  <span className="case-context-number">案号：{selectedCase.case_no || '无'}</span>
                </div>
                <div className="case-context-actions">
                  {contextPaneCollapsed && (
                    <button
                      className="case-context-select"
                      type="button"
                      onClick={() => setContextPaneCollapsed(false)}
                      aria-label="展开上下文栏"
                    >
                      展开上下文
                    </button>
                  )}
                  <button
                    className="case-context-select"
                    type="button"
                    onClick={() => setView('my-cases')}
                  >
                    切换案件
                  </button>
                </div>
              </div>
              <div className="view-content-inner" key={selectedCase.id}>
                {view === 'materials' && selectedCase && !selectedCase.archived_at && (
                  <MaterialsPanel
                    caseId={selectedCase.id}
                    archived={Boolean(selectedCase.archived_at)}
                    retryTask={retryTask?.task_type === 'parse' ? retryTask : null}
                    onRetryHandled={clearRetryRequest}
                    addingResearch={addingResearch}
                    onAddResearchSource={(source) => handleAddResearchSources([source])}
                    focusSegmentId={focusSegmentId}
                    onFocusHandled={() => setFocusSegmentId(null)}
                  />
                )}
                {view === 'search' && selectedCase && !selectedCase.archived_at && (
                  <SearchPanel
                    caseId={selectedCase.id}
                    archived={Boolean(selectedCase.archived_at)}
                    retryTask={retryTask?.task_type === 'search' ? retryTask : null}
                    onRetryHandled={clearRetryRequest}
                    stagedSources={stagedSources}
                    addingResearch={addingResearch}
                    onToggleResearchSource={handleToggleResearchSource}
                    onAddResearchSources={handleAddResearchSources}
                    initialQuestion={searchSeed?.question}
                    initialMode={searchSeed?.mode}
                    initialFilters={searchSeed?.filters}
                    onInitialConsumed={() => setSearchSeed(null)}
                  />
                )}
                {view === 'law-search' && selectedCase && !selectedCase.archived_at && (
                  <SearchPanel
                    caseId={selectedCase.id}
                    archived={Boolean(selectedCase.archived_at)}
                    retryTask={retryTask?.task_type === 'search' ? retryTask : null}
                    onRetryHandled={clearRetryRequest}
                    stagedSources={stagedSources}
                    addingResearch={addingResearch}
                    onToggleResearchSource={handleToggleResearchSource}
                    onAddResearchSources={handleAddResearchSources}
                    initialQuestion={searchSeed?.question}
                    initialMode="law"
                    initialFilters={searchSeed?.filters}
                    onInitialConsumed={() => setSearchSeed(null)}
                    lockedMode="law"
                  />
                )}
                {view === 'case-search' && selectedCase && !selectedCase.archived_at && (
                  <SearchPanel
                    caseId={selectedCase.id}
                    archived={Boolean(selectedCase.archived_at)}
                    retryTask={retryTask?.task_type === 'search' ? retryTask : null}
                    onRetryHandled={clearRetryRequest}
                    stagedSources={stagedSources}
                    addingResearch={addingResearch}
                    onToggleResearchSource={handleToggleResearchSource}
                    onAddResearchSources={handleAddResearchSources}
                    initialQuestion={searchSeed?.question}
                    initialMode="cases"
                    initialFilters={searchSeed?.filters}
                    onInitialConsumed={() => setSearchSeed(null)}
                    lockedMode="cases"
                  />
                )}
                {view === 'research' && selectedCase && !selectedCase.archived_at && (
                  <ResearchPanel
                    caseId={selectedCase.id}
                    archived={Boolean(selectedCase.archived_at)}
                    activeSummaryId={activeSummaryId}
                    onActiveSummaryChange={setActiveSummaryId}
                    refreshToken={researchRefreshToken}
                    retryTask={retryTask?.task_type === 'summarize' ? retryTask : null}
                    onRetryHandled={clearRetryRequest}
                    initialQuestion={analysisSeed}
                    onInitialConsumed={() => setAnalysisSeed('')}
                  />
                )}
                {view === 'contract' && (
                  <div className="contract-module">
                    <div className="contract-module-tabs" role="tablist" aria-label="文件修改功能">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={contractTab === 'review'}
                        className={contractTab === 'review' ? 'active' : ''}
                        onClick={() => setContractTab('review')}
                      >
                        文件修改
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={contractTab === 'playbook'}
                        className={contractTab === 'playbook' ? 'active' : ''}
                        onClick={() => setContractTab('playbook')}
                      >
                        审查规则
                      </button>
                    </div>
                    {contractTab === 'review' ? (
                      <ContractReviewPanel
                        caseId={selectedCase.id}
                        archived={Boolean(selectedCase.archived_at)}
                        refreshToken={researchRefreshToken}
                        initialFocus={reviewSeed}
                        initialReviewId={
                          agentResourceSeed?.workflow === 'contract_review'
                            ? agentResourceSeed.resourceId
                            : undefined
                        }
                        onInitialConsumed={() => {
                          setReviewSeed('');
                          setAgentResourceSeed(null);
                        }}
                        onOpenPlaybook={() => setContractTab('playbook')}
                      />
                    ) : (
                      <PlaybookView />
                    )}
                  </div>
                )}
                {view === 'litigation' && (
                  <LitigationDraftingPanel
                    caseId={selectedCase.id}
                    archived={Boolean(selectedCase.archived_at)}
                    refreshToken={researchRefreshToken}
                    initialTitle={draftSeed}
                    initialDocType={draftSeedType}
                    initialDocumentId={
                      agentResourceSeed?.workflow === 'litigation_draft'
                        ? agentResourceSeed.resourceId
                        : undefined
                    }
                    onInitialConsumed={() => {
                      setDraftSeed('');
                      setAgentResourceSeed(null);
                    }}
                  />
                )}
                {view === 'workflow' && (
                  <WorkflowView
                    caseId={selectedCase.id}
                    archived={Boolean(selectedCase.archived_at)}
                  />
                )}
                {view === 'extraction-tables' && (
                  <ExtractionTablesView key={selectedCase.id}
                    caseId={selectedCase.id}
                    archived={Boolean(selectedCase.archived_at)}
                  />
                )}
              </div>
            </>
          ) : (
            <CasePickerPanel
              intro={
                MODULE_INTROS[view] ?? {
                  icon: '🗂️',
                  title: '案件工具',
                  description: '选择一个案件后使用该工具。',
                  tips: [],
                }
              }
              cases={cases}
              onPick={caseId => {
                const picked = cases.find(item => item.id === caseId) ?? null;
                if (picked) setSelectedCase(picked);
              }}
              onNewCase={() => setCreateDialogOpen(true)}
              onOpenCases={() => setView('my-cases')}
            />
          )}
        </div>
      );

    case 'files':
      return (
        <div className="view-content">
          <FilesView
            onNotify={(message, isError) => {
              if (isError) {
                setError(message);
                setNotice('');
              } else {
                setNotice(message);
                setError('');
              }
            }}
          />
        </div>
      );

    case 'inbox':
      return (
        <div className="view-content">
          <InboxView onUnreadChange={setInboxUnread} />
        </div>
      );

    case 'help':
      return (
        <div className="view-content">
          <HelpView />
        </div>
      );

    case 'case-package':
      return (
        <div className="view-content">
          <CasePackageView />
        </div>
      );

    case 'knowledge':
      return (
        <div className="view-content">
          <KnowledgeView
            initialQuery={knowledgeSeed}
            onInitialConsumed={() => setKnowledgeSeed('')}
          />
        </div>
      );

    case 'consultations':
      return (
        <div className="view-content">
          <AgentWorkspace
            key="consult"
            agent={AGENTS.consult}
            cases={cases}
            selectedCaseId={selectedCase?.id ?? null}
            onOpenChat={({
              agent,
              params,
              caseName,
              caseId,
              question,
              displayQuestion,
              attachments,
            }) => {
              launchAgentChat(
                agent.id,
                question,
                params,
                caseName,
                'consultations',
                caseId,
                displayQuestion,
                attachments,
              );
            }}
            onOpenHistory={task => {
              setActiveAgentChat({
                id: task.id,
                agent: AGENTS.consult,
                config: loadAgentConfig(AGENTS.consult),
                params: task.params ?? {},
                caseName: task.caseName ?? selectedCase?.name,
                caseId: task.caseId ?? selectedCase?.id,
                initialAttachments: task.attachments,
                messages: task.messages,
                title: task.title,
                createdAt: task.createdAt,
                returnView: 'consultations',
              });
            }}
          />
          <ConsultationsView
            initialTitle={consultSeed}
            initialSummary={consultSeedSummary}
            onInitialConsumed={() => {
              setConsultSeed('');
              setConsultSeedSummary('');
            }}
            onConverted={() => {
              loadCases();
              loadHome();
            }}
          />
        </div>
      );

    case 'tasks':
      return (
        <div className="view-content">
          <TaskCenter cases={cases} onRetryTask={handleRetryTask} />
        </div>
      );

    case 'agent-runs':
      return (
        <div className="view-content">
          <AgentRunsView
            cases={cases}
            onOpenResource={handleOpenAgentResource}
            onNotify={(message, isError) => {
              if (isError) {
                setError(message);
                setNotice('');
              } else {
                setNotice(message);
                setError('');
              }
            }}
          />
        </div>
      );

    case 'templates':
      return (
        <div className="view-content">
          <TemplateLibraryView
            cases={cases}
            onNotify={(message, isError) => {
              if (isError) {
                setError(message);
                setNotice('');
              } else {
                setNotice(message);
                setError('');
              }
            }}
          />
        </div>
      );

    case 'clients':
      return (
        <div className="view-content">
          <ClientsView
            category={clientCategory}
            onChanged={() => {
              loadClients();
            }}
          />
        </div>
      );

    case 'deadlines':
      return (
        <div className="view-content">
          <DeadlinesView
            onNotify={(message, isError) => {
              if (isError) {
                setError(message);
                setNotice('');
              } else {
                setNotice(message);
                setError('');
              }
            }}
          />
        </div>
      );

    case 'audit-logs':
      return (
        <div className="view-content">
          <AuditView />
        </div>
      );

    case 'playbook':
      return (
        <div className="view-content">
          <PlaybookView />
        </div>
      );

    case 'usage':
      return (
        <div className="view-content">
          <UsageView />
        </div>
      );

    case 'model-config':
      return (
        <div className="view-content">
          <ModelConfigView
            onNotify={(message, isError) => {
              if (isError) {
                setError(message);
                setNotice('');
              } else {
                setNotice(message);
                setError('');
              }
            }}
          />
        </div>
      );

    case 'mcp':
      return (
        <div className="view-content">
          <McpSettingsView
            onNotify={(message, isError) => {
              if (isError) {
                setError(message);
                setNotice('');
              } else {
                setNotice(message);
                setError('');
              }
            }}
          />
        </div>
      );

    case 'skill':
      return (
        <div className="view-content">
          <SkillSettingsView
            onNotify={(message, isError) => {
              if (isError) {
                setError(message);
                setNotice('');
              } else {
                setNotice(message);
                setError('');
              }
            }}
          />
        </div>
      );

    case 'stat-detail':
      return (
        <div className="view-content">
          <StatDetailView
            key={statKind}
            initialKind={statKind}
            onBack={() => setView('overview')}
          />
        </div>
      );

    case 'settings':
      return (
        <div className="view-content">
          <SettingsView
            services={readiness?.services ?? []}
            onNotify={(message, isError) => {
              if (isError) {
                setError(message);
                setNotice('');
              } else {
                setNotice(message);
                setError('');
              }
            }}
            checkingHealth={checkingHealth}
            onRecheck={() => loadReadiness()}
            onCheckUpdate={startUpdateCheck}
            onInstallUpdate={installUpdate}
            updateStatus={updateStatus}
            availableVersion={availableVersion}
            updateAvailable={updateAvailable}
            notice={notice}
            error={error}
            onDismiss={() => {
              setError('');
              setNotice('');
            }}
          />
        </div>
      );

    default:
      return null;
  }
}
