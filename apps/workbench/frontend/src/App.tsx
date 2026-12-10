import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { listen } from '@tauri-apps/api/event';
import { api } from './api';
import CaseDashboard from './CaseDashboard';
import CaseEditDialog from './CaseEditDialog';
import CaseFactSheetPanel from './CaseFactSheetPanel';
import CaseTimeline from './CaseTimeline';
import ClientsDialog from './ClientsDialog';
import HomeOverview from './HomeOverview';
import ContractReviewPanel from './ContractReviewPanel';
import LitigationDraftingPanel from './LitigationDraftingPanel';
import MaterialsPanel from './MaterialsPanel';
import ResearchPanel from './ResearchPanel';
import SearchPanel from './SearchPanel';
import TaskCenter from './TaskCenter';
import TaskTemplatesPanel from './TaskTemplatesPanel';
import DeadlinesView from './views/DeadlinesView';
import AuditView from './views/AuditView';
import PlaybookView from './views/PlaybookView';
import TemplatesDialog from './TemplatesDialog';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import AppShell from './AppShell';
import type {
  CaseItem,
  CaseUpdatePayload,
  ClientItem,
  ConsultationItem,
  HomeData,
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

type View =
  | 'overview'
  | 'my-cases'
  | 'materials'
  | 'search'
  | 'research'
  | 'contract'
  | 'litigation'
  | 'tasks'
  | 'clients'
  | 'templates'
  | 'deadlines'
  | 'audit-logs'
  | 'playbook'
  | 'settings';

type SidebarItem = {
  id: View;
  label: string;
  icon: string;
  group?: string;
  badge?: boolean;
  route?: string;
};

const sidebarItems: SidebarItem[] = [
  { id: 'overview', label: '概览', icon: '📊' },
  { id: 'my-cases', label: '我的案件', icon: '📁' },
  { id: 'materials', label: '材料管理', icon: '📄', group: '案件工具' },
  { id: 'search', label: '智能检索', icon: '🔍', group: '案件工具' },
  { id: 'research', label: '研究摘要', icon: '📚', group: '案件工具' },
  { id: 'contract', label: '合同审查', icon: '📝', group: '案件工具' },
  { id: 'litigation', label: '诉讼文书', icon: '⚖️', group: '案件工具' },
  { id: 'tasks', label: '任务中心', icon: '✅' },
  { id: 'clients', label: '客户管理', icon: '👥' },
  { id: 'templates', label: '文书模板库', icon: '📄' },
  { id: 'deadlines', label: '期限中心', icon: '⏰' },
  { id: 'audit-logs', label: '审计日志', icon: '📜' },
  { id: 'playbook', label: 'Playbook 管理', icon: '📋' },
  { id: 'settings', label: '设置', icon: '⚙️', badge: false },
];

export default function App() {
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [selectedCase, setSelectedCase] = useState<CaseItem | null>(null);
  const [readiness, setReadiness] = useState<ReadinessReport | null>(null);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loadingCases, setLoadingCases] = useState(true);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newCaseName, setNewCaseName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [view, setView] = useState<View>('overview');
  const [workspaceTab, setWorkspaceTab] = useState<'materials' | 'search' | 'research' | 'contract' | 'litigation' | 'tasks'>('materials');
  const [remindersCount, setRemindersCount] = useState<number>(0);
  const [retryTask, setRetryTask] = useState<TaskItem | null>(null);
  const [activeSummaryId, setActiveSummaryId] = useState<string | null>(null);
  const [stagedSources, setStagedSources] = useState<SourceReference[]>([]);
  const [researchRefreshToken, setResearchRefreshToken] = useState(0);
  const [addingResearch, setAddingResearch] = useState(false);
  const [home, setHome] = useState<HomeData | null>(null);
  const [loadingHome, setLoadingHome] = useState(true);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [clientsDialogOpen, setClientsDialogOpen] = useState(false);
  const [templatesDialogOpen, setTemplatesDialogOpen] = useState(false);
  const [caseEditorOpen, setCaseEditorOpen] = useState(false);
  const [savingCase, setSavingCase] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);

  const loadCases = useCallback(async () => {
    setLoadingCases(true);
    try {
      const result = await api.listCases(includeArchived);
      setCases(result.items);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '案件列表加载失败');
    } finally {
      setLoadingCases(false);
    }
  }, [includeArchived]);

  const loadReadiness = useCallback(async () => {
    setCheckingHealth(true);
    try {
      setReadiness(await api.readiness());
      setError('');
    } catch (cause) {
      setReadiness(null);
      setError(cause instanceof Error ? cause.message : '服务就绪检查失败');
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  const loadHome = useCallback(async () => {
    setLoadingHome(true);
    try {
      setHome(await api.home());
    } catch {
      // 首页概览失败不阻塞案件操作
    } finally {
      setLoadingHome(false);
    }
  }, []);


  const loadReminders = useCallback(async () => {
    try {
      const result = await api.getUnreadRemindersCount();
      setRemindersCount(result.count);
    } catch {
      // 提醒计数失败不阻塞其他操作
    }
  }, []);

  const loadClients = useCallback(async () => {
    try {
      setClients((await api.listClients()).items);
    } catch {
      // 客户列表失败时编辑对话框降级为"未关联客户"
    }
  }, []);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  useEffect(() => {
    void loadReadiness();
  }, [loadReadiness]);

  useEffect(() => {
    void loadReminders();
  }, []);
    useEffect(() => {
    void loadHome();
  }, [loadHome]);

  useEffect(() => {
    setActiveSummaryId(null);
    setStagedSources([]);
    setResearchRefreshToken(0);
  }, [selectedCase?.id]);

  const runUpdateCheck = useCallback(async () => {
    try {
      const update = await check();
      if (!update) {
        setNotice('当前版本已是最新版');
        setError('');
        setUpdateAvailable(false);
        return;
      }
      setNotice(`发现新版本 v${update.version}，正在下载并安装…`);
      await update.downloadAndInstall();
      await relaunch();
    } catch (cause) {
      setError(`检查更新失败：${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen('slp-check-update', () => {
      void runUpdateCheck();
    }).then(fn => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [runUpdateCheck]);

  // 检查更新并设置 sidebar badge
  useEffect(() => {
    void (async () => {
      try {
        const update = await check();
        setUpdateAvailable(!!update);
      } catch {
        // 忽略静默检查错误
      }
    })();
  }, []);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!newCaseName.trim()) return;
    setSubmitting(true);
    try {
      const created = await api.createCase(newCaseName);
      const opened = await api.openCase(created.id);
      setNewCaseName('');
      setCreateDialogOpen(false);
      setSelectedCase(opened);
      setNotice(`案件"${created.name}"已创建`);
      setError('');
      await loadCases();
      await loadHome();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '案件创建失败');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOpen(caseId: string) {
    try {
      const opened = await api.openCase(caseId);
      setSelectedCase(opened);
      setError('');
      await loadCases();
      await loadHome();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '案件打开失败');
    }
  }

  async function handleArchive() {
    if (!selectedCase || !window.confirm(`确认归档案件"${selectedCase.name}"？`)) return;
    try {
      const archived = await api.archiveCase(selectedCase.id);
      setSelectedCase(null);
      setNotice(`案件"${archived.name}"已归档`);
      setError('');
      await loadCases();
      await loadHome();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '案件归档失败');
    }
  }

  async function handleConvertConsultation(item: ConsultationItem) {
    if (!window.confirm(`将咨询"${item.title}"转为案件？`)) return;
    setConvertingId(item.id);
    try {
      const created = await api.convertConsultation(item.id);
      const opened = await api.openCase(created.id);
      setSelectedCase(opened);
      setNotice(`咨询"${item.title}"已转为案件`);
      setError('');
      await loadCases();
      await loadHome();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '咨询转案件失败');
    } finally {
      setConvertingId(null);
    }
  }

  async function openCaseEditor() {
    setCaseEditorOpen(true);
    await loadClients();
  }

  async function handleSaveCase(payload: CaseUpdatePayload) {
    if (!selectedCase) return;
    setSavingCase(true);
    try {
      const updated = await api.updateCase(selectedCase.id, payload);
      setSelectedCase(updated);
      setCaseEditorOpen(false);
      setNotice('案件信息已更新');
      setError('');
      await loadCases();
      await loadHome();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '案件信息保存失败');
    } finally {
      setSavingCase(false);
    }
  }

  const handleToggleResearchSource = useCallback((source: SourceReference) => {
    setStagedSources(current => {
      const exists = current.some(item => item.kind === source.kind && item.id === source.id);
      return exists
        ? current.filter(item => item.kind !== source.kind || item.id !== source.id)
        : [...current, source];
    });
  }, []);

  const handleAddResearchSources = useCallback(
    (sources: SourceReference[]) => {
      if (!selectedCase || selectedCase.archived_at || sources.length === 0 || addingResearch)
        return;
      const uniqueSources = sources.filter(
        (source, index) =>
          sources.findIndex(item => item.kind === source.kind && item.id === source.id) === index
      );
      setView('research');
      setRetryTask(null);
      setAddingResearch(true);
      void (async () => {
        try {
          let summaryId = activeSummaryId;
          if (!summaryId) {
            const existing = await api.listSummaries(selectedCase.id);
            summaryId = existing.items[0]?.id || null;
          }
          if (summaryId) {
            await api.updateSummarySources(summaryId, { add: uniqueSources, remove: [] });
          } else {
            const created = await api.createSummary(selectedCase.id, {
              title: '研究摘要',
              question: '',
              sources: uniqueSources,
            });
            summaryId = created.summary.id;
          }
          setActiveSummaryId(summaryId);
          const addedKeys = new Set(uniqueSources.map(source => `${source.kind}:${source.id}`));
          setStagedSources(current =>
            current.filter(source => !addedKeys.has(`${source.kind}:${source.id}`))
          );
          setResearchRefreshToken(value => value + 1);
          setNotice(`已将 ${uniqueSources.length} 个来源加入当前研究摘要`);
          setError('');
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : '来源加入研究失败');
        } finally {
          setAddingResearch(false);
        }
      })();
    },
    [selectedCase, activeSummaryId, addingResearch]
  );

  const handleRetryTask = useCallback(
    (task: TaskItem) => {
      const target = cases.find(item => item.id === task.case_id);
      if (!target) {
        setError('无法找到任务所属案件');
        return;
      }
      setSelectedCase(target);
      setView(
        task.task_type === 'parse'
          ? 'materials'
          : task.task_type === 'summarize'
            ? 'research'
            : 'search'
      );
      setRetryTask(task);
    },
    [cases]
  );

  const clearRetryRequest = useCallback(() => setRetryTask(null), []);
  const activeCount = cases.filter(item => !item.archived_at).length;

  // 服务状态计算
  const serviceStatus = readiness?.services.reduce(
    (acc, svc) => {
      if (svc.status === 'healthy') acc.healthy++;
      else acc.unavailable++;
      return acc;
    },
    { healthy: 0, unavailable: 0 }
  );

  const allServicesHealthy = serviceStatus?.unavailable === 0;

  // Sidebar item click handler
  const handleSidebarItemClick = useCallback((itemId: View) => {
    if (itemId === 'settings') {
      // 设置页特殊处理
      setView('settings');
    } else {
      setView(itemId);
    }
  }, []);

  // Render sidebar navigation
  const renderSidebarNav = () => {
    const groups: Record<string, SidebarItem[]> = {};
    const standalone: SidebarItem[] = [];

    sidebarItems.forEach(item => {
      if (item.group) {
        if (!groups[item.group]) groups[item.group] = [];
        groups[item.group].push(item);
      } else {
        standalone.push(item);
      }
    });

    return (
      <>
        {/* Brand */}
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            <span>SLP</span>
          </div>
          <div className="sidebar-version">v0.3.1</div>
        </div>

        {/* Standalone items */}
        {standalone.map(item => (
          <button
            key={item.id}
            className={`sidebar-nav-item ${view === item.id ? 'active' : ''}`}
            onClick={() => handleSidebarItemClick(item.id)}
            type="button"
          >
            <span className="sidebar-nav-icon">{item.icon}</span>
            <span>{item.label}</span>
            {item.badge && <span className="sidebar-badge">!</span>}
            {item.id === 'deadlines' && remindersCount > 0 && (
              <span className="sidebar-badge" style={{ backgroundColor: '#BB5D53', color: 'white' }}>
                {remindersCount}
              </span>
            )}
          </button>
        ))}

        {/* Grouped items */}
        {Object.entries(groups).map(([groupName, items]) => (
          <div key={groupName} className="sidebar-nav-group">
            <div className="sidebar-nav-group-title">{groupName}</div>
            <div className="sidebar-nav">
              {items.map(item => {
                const isDisabled = ['materials', 'search', 'research', 'contract', 'litigation'].includes(item.id) && !selectedCase;
                return (
                  <button
                    key={item.id}
                    className={`sidebar-nav-item ${view === item.id ? 'active' : ''} ${isDisabled ? 'disabled' : ''}`}
                    onClick={() => !isDisabled && handleSidebarItemClick(item.id)}
                    disabled={isDisabled}
                    type="button"
                    title={isDisabled ? '请先在概览或我的案件中选择案件' : ''}
                  >
                    <span className="sidebar-nav-icon">{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {/* Service footer */}
        <div className="sidebar-service-footer">
          <div className="sidebar-service-label">服务状态</div>
          <button
            className="sidebar-service-status"
            onClick={() => setView('settings')}
            type="button"
          >
            <span
              className={`sidebar-service-dot ${allServicesHealthy ? '' : serviceStatus?.unavailable === 4 ? 'error' : 'warning'}`}
            />
            <span>
              ● 服务 {serviceStatus?.healthy || 0}/{(serviceStatus?.healthy ?? 0) + (serviceStatus?.unavailable || 0)}
            </span>
          </button>
        </div>
      </>
    );
  };

  // Render topbar
  const renderTopBar = () => {
    const caseTitle = selectedCase
      ? `${selectedCase.name} ${selectedCase.archived_at ? '(已归档)' : ''}`
      : '无案件选中';
    const caseSubtitle = selectedCase
      ? `案号：${selectedCase.case_no || '无'} · 编号：${selectedCase.id}`
      : '';

    return (
      <TopBar
        title={caseTitle}
        subtitle={caseSubtitle}
        rightActions={
          <>
            <button
              className="topbar-action"
              onClick={() => setCreateDialogOpen(true)}
              type="button"
            >
              <span aria-hidden="true">＋</span> 新建案件
            </button>
            <button
              className="topbar-action"
              onClick={() => setView('settings')}
              type="button"
              title="设置"
            >
              ⚙️
            </button>
          </>
        }
      />
    );
  };

  // Render view content
  const renderViewContent = () => {
    switch (view) {
      case 'overview':
        return (
          <div className="view-content">
            <HomeOverview
              home={home}
              loading={loadingHome}
              convertingId={convertingId}
              onOpenCase={caseId => void handleOpen(caseId)}
              onConvert={item => void handleConvertConsultation(item)}
              onOpenClients={() => {
                setClientsDialogOpen(true);
                void loadClients();
              }}
              onOpenTemplates={() => setTemplatesDialogOpen(true)}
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
                  ) : cases.length === 0 ? (
                    <div className="empty-state compact">
                      <strong>{includeArchived ? '暂无案件' : '暂无进行中的案件'}</strong>
                      <span>创建案件后，可在这里继续工作。</span>
                    </div>
                  ) : (
                    cases.map(item => (
                      <button
                        className={`case-list-item ${selectedCase?.id === item.id ? 'selected' : ''} ${item.archived_at ? 'archived' : ''}`}
                        type="button"
                        key={item.id}
                        onClick={() => {
                          setRetryTask(null);
                          if (item.archived_at) {
                            setSelectedCase(item);
                            setView('my-cases');
                          } else {
                            void handleOpen(item.id);
                            setView('my-cases');
                          }
                        }}
                      >
                        <span className="case-list-title">{item.name}</span>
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
                    ))
                  )}
                </div>
              </aside>

              {selectedCase && (
                <section className="case-workspace" aria-label="案件详情">
                  <div className="workspace-heading">
                    <div>
                      <span className="eyebrow">CURRENT CASE</span>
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
                      <p>案件编号 {selectedCase.id}</p>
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
                          onClick={() => void openCaseEditor()}
                        >
                          编辑信息
                        </button>
                        <button
                          className="button danger-quiet"
                          type="button"
                          onClick={() => void handleArchive()}
                        >
                          归档案件
                        </button>
                      </div>
                    )}
                  </div>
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
                  <CaseTimeline caseId={selectedCase.id} refreshToken={researchRefreshToken} />
                  <CaseFactSheetPanel
                    caseId={selectedCase.id}
                    archived={Boolean(selectedCase.archived_at)}
                    refreshToken={researchRefreshToken}
                  />
                  {!selectedCase.archived_at && (
                    <TaskTemplatesPanel
                      caseId={selectedCase.id}
                      onCreated={(_task, template) => {
                        setNotice(`已按模板"${template.name}"创建任务`);
                        setError('');
                        setResearchRefreshToken(current => current + 1);
                      }}
                      onExported={(_delivery, _template) => {
                        // 导出回调暂不处理
                      }}
                    />
                  )}
                  <div className="workspace-tabs">
                    {selectedCase.archived_at ? (
                      <div className="archived-warning">
                        案件已归档，仅可查看，不可操作
                      </div>
                    ) : (
                      <>
                        <button
                          className={`workspace-tab ${workspaceTab === 'materials' ? 'active' : ''}`}
                          type="button"
                          onClick={() => setWorkspaceTab('materials')}
                        >
                          材料
                        </button>
                        <button
                          className={`workspace-tab ${workspaceTab === 'search' ? 'active' : ''}`}
                          type="button"
                          onClick={() => setWorkspaceTab('search')}
                        >
                          检索
                        </button>
                        <button
                          className={`workspace-tab ${workspaceTab === 'research' ? 'active' : ''}`}
                          type="button"
                          onClick={() => setWorkspaceTab('research')}
                        >
                          研究
                        </button>
                        <button
                          className={`workspace-tab ${workspaceTab === 'contract' ? 'active' : ''}`}
                          type="button"
                          onClick={() => setWorkspaceTab('contract')}
                        >
                          合同
                        </button>
                        <button
                          className={`workspace-tab ${workspaceTab === 'litigation' ? 'active' : ''}`}
                          type="button"
                          onClick={() => setWorkspaceTab('litigation')}
                        >
                          诉讼
                        </button>
                        <button
                          className={`workspace-tab ${workspaceTab === 'tasks' ? 'active' : ''}`}
                          type="button"
                          onClick={() => setWorkspaceTab('tasks')}
                        >
                          任务
                        </button>
                      </>
                    )}
                  </div>
                  <div className="workspace-content">
                    {workspaceTab === 'materials' && selectedCase && (
                      <MaterialsPanel
                        caseId={selectedCase.id}
                        archived={Boolean(selectedCase.archived_at)}
                        retryTask={retryTask?.task_type === 'parse' ? retryTask : null}
                        onRetryHandled={clearRetryRequest}
                        addingResearch={addingResearch}
                        onAddResearchSource={(source) => handleAddResearchSources([source])}
                      />
                    )}
                    {workspaceTab === 'search' && selectedCase && (
                      <SearchPanel
                        caseId={selectedCase.id}
                        archived={Boolean(selectedCase.archived_at)}
                        retryTask={retryTask?.task_type === 'search' ? retryTask : null}
                        onRetryHandled={clearRetryRequest}
                        stagedSources={stagedSources}
                        addingResearch={addingResearch}
                        onToggleResearchSource={handleToggleResearchSource}
                        onAddResearchSources={handleAddResearchSources}
                      />
                    )}
                    {workspaceTab === 'research' && selectedCase && (
                      <ResearchPanel
                        caseId={selectedCase.id}
                        archived={Boolean(selectedCase.archived_at)}
                        activeSummaryId={activeSummaryId}
                        onActiveSummaryChange={setActiveSummaryId}
                        refreshToken={researchRefreshToken}
                        retryTask={retryTask?.task_type === 'summarize' ? retryTask : null}
                        onRetryHandled={clearRetryRequest}
                      />
                    )}
                    {workspaceTab === 'contract' && selectedCase && (
                      <ContractReviewPanel
                        caseId={selectedCase.id}
                        archived={Boolean(selectedCase.archived_at)}
                        refreshToken={researchRefreshToken}
                      />
                    )}
                    {workspaceTab === 'litigation' && selectedCase && (
                      <LitigationDraftingPanel
                        caseId={selectedCase.id}
                        archived={Boolean(selectedCase.archived_at)}
                        refreshToken={researchRefreshToken}
                      />
                    )}
                    {workspaceTab === 'tasks' && selectedCase && (
                      <TaskCenter
                        cases={cases}
                        caseId={selectedCase.id}
                        onRetryTask={handleRetryTask}
                      />
                    )}
                  </div>
                </section>
              )}
            </div>
          </div>
        );

      case 'materials':
      case 'search':
      case 'research':
      case 'contract':
      case 'litigation':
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
                    <button
                      className="case-context-select"
                      type="button"
                      onClick={() => setView('my-cases')}
                    >
                      切换案件
                    </button>
                  </div>
                </div>
                <div className="view-content-inner">
                  {view === 'materials' && selectedCase && !selectedCase.archived_at && (
                    <MaterialsPanel
                      caseId={selectedCase.id}
                      archived={Boolean(selectedCase.archived_at)}
                      retryTask={retryTask?.task_type === 'parse' ? retryTask : null}
                      onRetryHandled={clearRetryRequest}
                      addingResearch={addingResearch}
                      onAddResearchSource={(source) => handleAddResearchSources([source])}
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
                    />
                  )}
                  {view === 'contract' && (
                    <ContractReviewPanel
                      caseId={selectedCase.id}
                      archived={Boolean(selectedCase.archived_at)}
                      refreshToken={researchRefreshToken}
                    />
                  )}
                  {view === 'litigation' && (
                    <LitigationDraftingPanel
                      caseId={selectedCase.id}
                      archived={Boolean(selectedCase.archived_at)}
                      refreshToken={researchRefreshToken}
                    />
                  )}
                </div>
              </>
            ) : (
              <div className="guide-card">
                <div className="guide-card-icon">🔍</div>
                <h3 className="guide-card-title">请选择案件</h3>
                <p className="guide-card-description">
                  请先在“我的案件”中选择一个案件，或创建新案件。
                </p>
                <div className="guide-card-actions">
                  <button
                    className="button primary"
                    type="button"
                    onClick={() => setCreateDialogOpen(true)}
                  >
                    创建新案件
                  </button>
                  <button
                    className="button secondary"
                    type="button"
                    onClick={() => setView('my-cases')}
                  >
                    我的案件
                  </button>
                </div>
              </div>
            )}
          </div>
        );

      case 'tasks':
        return (
          <div className="view-content">
            <TaskCenter cases={cases} onRetryTask={handleRetryTask} />
          </div>
        );

      case 'clients':
        return (
          <div className="view-content">
            <ClientsDialog
              onClose={() => setClientsDialogOpen(false)}
              onChanged={() => {
                void loadClients();
              }}
            />
          </div>
        );

      case 'templates':
        return (
          <div className="view-content">
            <TemplatesDialog onClose={() => setTemplatesDialogOpen(false)} />
          </div>
        );

      case 'deadlines':
        return (
          <div className="view-content">
            <DeadlinesView />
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

      case 'settings':
        return (
          <div className="view-content">
            <div className="settings-container">
              <div className="settings-section">
                <h3 className="settings-section-title">服务状态</h3>
                <div className="service-grid compact">
                  {readiness?.services.map(service => (
                    <article className="service-card compact" key={service.name}>
                      <div className="service-card-top">
                        <span
                          className={`status-dot ${service.status === 'healthy' ? 'healthy' : 'unavailable'}`}
                        />
                        <span className={`service-status ${service.status}`}>
                          {service.status === 'healthy' ? '正常' : '不可用'}
                        </span>
                      </div>
                      <h4>{service.label}</h4>
                      <p title={service.detail}>{service.detail}</p>
                      <small>
                        {service.name} · {service.latency_ms} ms
                      </small>
                    </article>
                  ))}
                </div>
                <div className="settings-actions">
                  <button
                    className="button secondary"
                    type="button"
                    onClick={() => void loadReadiness()}
                    disabled={checkingHealth}
                  >
                    {checkingHealth ? '正在检查…' : '重新检查'}
                  </button>
                </div>
              </div>

              <div className="settings-section">
                <h3 className="settings-section-title">软件更新</h3>
                <div className="update-status">
                  <span>当前版本：v0.3.1</span>
                  <button
                    className="button primary"
                    type="button"
                    onClick={runUpdateCheck}
                    disabled={!!notice}
                  >
                    {notice ? '检查中…' : '检查更新'}
                  </button>
                </div>
                {notice && (
                  <div className={`message ${error ? 'error' : 'success'}`}>
                    <span>{notice}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setNotice('');
                      }}
                      aria-label="关闭提示"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>

              <div className="settings-section">
                <h3 className="settings-section-title">数据与备份</h3>
                <div className="backup-info">
                  <p>数据目录：~/.slp-workbench</p>
                  <div className="settings-actions">
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() => {
                        // TODO: 实现备份功能
                        setNotice('备份功能开发中');
                      }}
                    >
                      备份数据
                    </button>
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() => {
                        // TODO: 实现恢复功能
                        setNotice('恢复功能开发中');
                      }}
                    >
                      恢复数据
                    </button>
                  </div>
                </div>
              </div>

              <div className="settings-section">
                <h3 className="settings-section-title">关于</h3>
                <div className="about-info">
                  <p>版本：v0.3.1</p>
                  <p>构建信息：本地开发版</p>
                </div>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <AppShell
      sidebar={<Sidebar>{renderSidebarNav()}</Sidebar>}
      topbar={renderTopBar()}
    >
      {error || notice ? (
        <div
          className={`message ${error ? 'error' : 'success'}`}
          role={error ? 'alert' : 'status'}
        >
          <span>{error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
            }}
            aria-label="关闭提示"
          >
            ×
          </button>
        </div>
      ) : null}
      {renderViewContent()}
    </AppShell>
  );
}