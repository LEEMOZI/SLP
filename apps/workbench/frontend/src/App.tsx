import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import AppShell from './AppShell';
import AppViewContent from './AppViewContent';
import CaseCreateDialog from './CaseCreateDialog';
import ContextPane from './ContextPane';
import LegalCommandPalette from './LegalCommandPalette';
import SidebarV2, { type SecondaryItem } from './SidebarV2';
import StatusBar from './StatusBar';
import WorkspaceTabs, { type WorkspaceTab } from './WorkspaceTabs';
import {
  AGENTS,
  QUICK_ACTION_AGENT,
  buildAgentDisplayQuestion,
  buildAgentQuestion,
  buildAgentTaskTitle,
  loadAgentConfig,
  type AgentAttachment,
} from './agents';
import type { AgentChatSession } from './AgentChatPage';
import { CASE_CATEGORIES } from './caseTaxonomy';
import { CLIENT_CATEGORIES } from './clientCategories';
import { useAppUpdater } from './hooks/useAppUpdater';
import { useContextPane } from './hooks/useContextPane';
import { usePinnedCases } from './hooks/usePinnedCases';
import { useReminders } from './hooks/useReminders';
import {
  CASE_CONTEXT_VIEWS, contentView,
  findDomainId,
  NAV_DOMAINS,
  SECONDARY_ICONS,
  viewTitle,
  type View,
} from './navigation';
import type { AssociationChoice } from './QuickActions';
import type {
  AgentRun,
  CaseItem,
  CaseUpdatePayload,
  ClientItem,
  HomeData,
  HomeItem,
  HomeItemKind,
  LitigationDocType,
  ReadinessReport,
  SourceReference,
  TaskItem,
} from './types';
import type { AgentId } from './agents';

let newTabSequence = 0;

export default function App() {
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [selectedCase, setSelectedCase] = useState<CaseItem | null>(null);
  const [readiness, setReadiness] = useState<ReadinessReport | null>(null);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loadingCases, setLoadingCases] = useState(true);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [inboxUnread, setInboxUnread] = useState(0);
  const [pendingQuickView, setPendingQuickView] = useState<View | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [clientCategory, setClientCategory] = useState<string>('');
  const [subFilter, setSubFilter] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [view, setView] = useState<View>('overview');
  const [tabs, setTabs] = useState<WorkspaceTab[]>([
    { id: 'tab-overview', view: 'overview', title: viewTitle('overview') },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab-overview');
  const [contractTab, setContractTab] = useState<'review' | 'playbook'>('review');
  const [activeAgentChat, setActiveAgentChat] = useState<AgentChatSession | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [focusSegmentId, setFocusSegmentId] = useState<string | null>(null);
  const [retryTask, setRetryTask] = useState<TaskItem | null>(null);
  const [activeSummaryId, setActiveSummaryId] = useState<string | null>(null);
  const [stagedSources, setStagedSources] = useState<SourceReference[]>([]);
  const [researchRefreshToken, setResearchRefreshToken] = useState(0);
  const [addingResearch, setAddingResearch] = useState(false);
  const [home, setHome] = useState<HomeData | null>(null);
  const [homeItems, setHomeItems] = useState<Record<HomeItemKind, HomeItem[]>>({
    todo: [],
    active: [],
    review: [],
  });
  const [statKind, setStatKind] = useState<HomeItemKind>('todo');
  const [loadingHome, setLoadingHome] = useState(true);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [caseEditorOpen, setCaseEditorOpen] = useState(false);
  const [savingCase, setSavingCase] = useState(false);
  // 概览页快捷输入带入目标页面
  const [searchSeed, setSearchSeed] = useState<{
    question: string;
    mode: 'law' | 'cases';
    filters?: { cause?: string; court?: string; yearFrom?: string; yearTo?: string };
  } | null>(null);
  const [knowledgeSeed, setKnowledgeSeed] = useState('');
  const [draftSeed, setDraftSeed] = useState('');
  const [draftSeedType, setDraftSeedType] = useState<LitigationDocType>('complaint');
  const [reviewSeed, setReviewSeed] = useState('');
  const [agentResourceSeed, setAgentResourceSeed] = useState<{
    workflow: string;
    resourceId: string;
  } | null>(null);
  const [consultSeed, setConsultSeed] = useState('');
  const [consultSeedSummary, setConsultSeedSummary] = useState('');
  const [analysisSeed, setAnalysisSeed] = useState('');

  const { pinnedCaseIds, togglePinnedCase } = usePinnedCases();
  const { contextPaneCollapsed, setContextPaneCollapsed, toggleContextPane } = useContextPane();
  const { remindersCount } = useReminders();

  useEffect(() => {
    setTabs(current => {
      if (current.some(tab => tab.view === view)) return current;
      return [...current, { id: `tab-${view}`, view, title: viewTitle(view) }];
    });
  }, [view]);

  useEffect(() => {
    const active = tabs.find(tab => tab.id === activeTabId);
    if (active && active.view === view) return;
    const matching = tabs.find(tab => tab.view === view);
    if (matching && matching.id !== activeTabId) setActiveTabId(matching.id);
  }, [view, tabs, activeTabId]);

  function activateTab(tab: WorkspaceTab) {
    setActiveTabId(tab.id);
    if (tab.view !== view) setView(tab.view);
  }

  function addTab() {
    newTabSequence += 1;
    const tab: WorkspaceTab = {
      id: `tab-${Date.now()}-${newTabSequence}`,
      view: 'overview',
      title: viewTitle('overview'),
    };
    setTabs(current => [...current, tab]);
    setActiveTabId(tab.id);
    setView('overview');
  }

  function closeTab(tabId: string) {
    const index = tabs.findIndex(tab => tab.id === tabId);
    if (index === -1) return;
    const remaining = tabs.filter(tab => tab.id !== tabId);
    if (remaining.length === 0) {
      const fallback: WorkspaceTab = {
        id: 'tab-overview',
        view: 'overview',
        title: viewTitle('overview'),
      };
      setTabs([fallback]);
      setActiveTabId(fallback.id);
      setView('overview');
      return;
    }
    setTabs(remaining);
    if (tabId === activeTabId) {
      const next = remaining[Math.min(index, remaining.length - 1)];
      setActiveTabId(next.id);
      setView(next.view);
    }
  }

  useEffect(() => {
    if (!activeAgentChat) return;
    if (view !== activeAgentChat.agent.view) setActiveAgentChat(null);
  }, [view, activeAgentChat]);

  useEffect(() => {
    if (view !== 'contract' && view !== 'matter-contract') setContractTab('review');
  }, [view]);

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
      const [homeResult, todoResult, activeResult, reviewResult] = await Promise.allSettled([
        api.home(),
        api.homeItems('todo', 3),
        api.homeItems('active', 3),
        api.homeItems('review', 3),
      ]);
      if (homeResult.status === 'fulfilled') setHome(homeResult.value);
      setHomeItems({
        todo: todoResult.status === 'fulfilled' ? todoResult.value.items : [],
        active: activeResult.status === 'fulfilled' ? activeResult.value.items : [],
        review: reviewResult.status === 'fulfilled' ? reviewResult.value.items : [],
      });
    } finally {
      setLoadingHome(false);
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
    const onCommandKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandPaletteOpen(open => !open);
      }
    };
    window.addEventListener('keydown', onCommandKey);
    return () => window.removeEventListener('keydown', onCommandKey);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const result = await api.getInboxUnreadCount();
        setInboxUnread(result.count);
      } catch {
        // 未读数失败不阻塞界面
      }
    })();
  }, []);

  useEffect(() => {
    const refreshInbox = () => {
      void api
        .getInboxUnreadCount()
        .then(result => setInboxUnread(result.count))
        .catch(() => undefined);
    };
    window.addEventListener('slp-inbox-changed', refreshInbox);
    return () => window.removeEventListener('slp-inbox-changed', refreshInbox);
  }, []);
    useEffect(() => {
    void loadHome();
  }, [loadHome]);

  useEffect(() => {
    setActiveSummaryId(null);
    setStagedSources([]);
    setResearchRefreshToken(0);
  }, [selectedCase?.id]);

  const openSettingsView = useCallback(() => setView('settings'), []);
  const {
    updateAvailable,
    availableVersion,
    updateStatus,
    startUpdateCheck,
    installUpdate,
  } = useAppUpdater({
    onOpenSettings: openSettingsView,
    onInboxUnreadCount: setInboxUnread,
  });

  async function handleCreate(payload: {
    name: string;
    case_category: string;
    case_subcategory: string | null;
    case_no: string;
  }) {
    setSubmitting(true);
    try {
      const created = await api.createCase({
        name: payload.name,
        case_category: payload.case_category,
        case_subcategory: payload.case_subcategory,
        case_no: payload.case_no,
      });
      const opened = await api.openCase(created.id);
      setCreateDialogOpen(false);
      setSelectedCase(opened);
      setNotice(`案件"${created.name}"已创建`);
      setError('');
      await loadCases();
      await loadHome();
      if (pendingQuickView) {
        setView(pendingQuickView);
        setPendingQuickView(null);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '案件创建失败');
    } finally {
      setSubmitting(false);
    }
  }

  function launchAgentChat(
    agentId: AgentId,
    question: string,
    params: Record<string, string>,
    caseName: string | undefined,
    returnView: View,
    caseId?: string,
    displayQuestion?: string,
    attachments?: AgentAttachment[],
  ) {
    const agent = AGENTS[agentId];
    const visibleQuestion = displayQuestion?.trim() || question;
    const createdAt = new Date().toISOString();
    setActiveAgentChat({
      id: crypto.randomUUID(),
      agent,
      config: loadAgentConfig(agent),
      params,
      caseName,
      caseId,
      messages: [],
      initialQuestion: question,
      initialDisplayQuestion: visibleQuestion,
      initialAttachments: attachments,
      title: buildAgentTaskTitle(visibleQuestion, createdAt, agent),
      createdAt,
      returnView,
    });
    setView(agent.view as View);
  }

  function handleQuickAction(choice: AssociationChoice) {
    const agentId = QUICK_ACTION_AGENT[choice.action];
    if (!agentId) return;
    const text = choice.text.trim();
    const param = (key: string) => choice.params?.[key]?.trim() ?? '';
    const picked =
      choice.mode === 'existing'
        ? cases.find(item => item.id === choice.caseId) ?? null
        : null;

    if (picked) setSelectedCase(picked);
    else if (choice.mode === 'none') setSelectedCase(null);

    let params: Record<string, string>;
    if (choice.action === 'consult') {
      params = {
        business: param('business') || '合同纠纷',
        type: param('type') || '口头咨询',
        urgency: param('urgency') || '普通',
        question: text,
      };
    } else if (choice.action === 'law-search') {
      params = {
        scope: param('scope') || '全部法规',
        effect: param('effect') || '现行有效',
        publishTime: param('publishTime') || '不限年份',
        publishTimeStart: param('publishTimeStart'),
        publishTimeEnd: param('publishTimeEnd'),
        publisher: param('publisher') || '全部主体',
        keyword: text,
      };
    } else if (choice.action === 'case-search') {
      params = {
        cause: param('cause'),
        region: param('region') || '全部区域',
        court: param('court') || '全部法院',
        year: param('year') || '不限年份',
        yearStart: param('yearStart'),
        yearEnd: param('yearEnd'),
        keyword: text,
      };
    } else if (choice.action === 'draft') {
      params = {
        fileType: param('docType') || '起诉状',
        fileFormat: param('fileFormat') || 'Word',
        style: param('style') || '标准',
        template: param('template') || '不使用模板',
        requirements: text,
      };
    } else if (choice.action === 'revise') {
      params = {
        fileType: param('fileType') || '合同',
        output: param('output') || '清洁稿',
        focus: text,
      };
    } else {
      params = {
        dimension: param('dimension') || '全面分析',
        depth: param('depth') || '标准',
        focus: text,
      };
    }

    const agent = AGENTS[agentId];
    launchAgentChat(
      agentId,
      buildAgentQuestion(agent, params, picked?.name),
      params,
      picked?.name,
      'overview',
      picked?.id,
      buildAgentDisplayQuestion(agent, params),
    );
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
      setView('matter-research');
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

  const handleOpenAgentResource = useCallback(
    (run: AgentRun) => {
      const target = cases.find(item => item.id === run.case_id);
      if (!target) {
        setError('未找到关联案件，请检查归档筛选或刷新案件列表');
        return;
      }
      setSelectedCase(target);
      const resourceId =
        run.workflow === 'contract_review' ? run.review_id : run.document_id;
      if (resourceId) {
        setAgentResourceSeed({ workflow: run.workflow, resourceId });
      }
      setReviewSeed('');
      setDraftSeed('');
      if (run.workflow === 'contract_review') {
        setView('matter-contract');
      } else if (run.workflow === 'litigation_draft') {
        setView('matter-litigation');
      } else {
        setView('my-cases');
      }
      setError('');
    },
    [cases]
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
          ? 'my-cases'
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

  const filteredCases = cases.filter(item => {
    if (categoryFilter && item.case_category !== categoryFilter) return false;
    if (subFilter) {
      if (subFilter === 'CIVIL_COMMERCIAL') {
        if (!['CIVIL_COMMERCIAL', 'CIVIL', 'COMMERCIAL'].includes(item.case_subcategory ?? '')) {
          return false;
        }
      } else if (item.case_subcategory !== subFilter) {
        return false;
      }
    }
    return true;
  });
  const filterNode = CASE_CATEGORIES.find(item => item.value === categoryFilter);


  // Sidebar item click handler
  const handleSidebarItemClick = useCallback((itemId: View) => {
    if (itemId === 'settings') {
      // 设置页特殊处理
      setView('settings');
    } else {
      setView(itemId);
    }
  }, []);

  // 当前域与 SidebarV2 的 props
  const activeDomainId = findDomainId(view);
  const activeDomain = NAV_DOMAINS.find(d => d.id === activeDomainId) ?? NAV_DOMAINS[0];

  const NAV_ORDER = [
    'domain-home',
    'domain-cases',
    'domain-tools',
    'domain-manage',
    'domain-files',
    'domain-clients',
    'domain-inbox',
    'domain-usage',
    'domain-help',
    'domain-settings',
  ];
  const primaryItems = [...NAV_DOMAINS]
    .sort((left, right) => NAV_ORDER.indexOf(left.id) - NAV_ORDER.indexOf(right.id))
    .map(domain => ({
    id: domain.id,
    label: domain.label,
    icon: domain.icon,
    route: domain.entries[0].id,
    tone: domain.tone as 'indigo' | 'blue' | 'teal' | 'violet' | 'amber' | 'slate' | 'rose' | 'sky' | 'emerald' | 'cyan' | undefined,
    // 通知、帮助、设置固定在左侧栏底部（展开按钮上方），通知在帮助上方
    pinned:
      domain.id === 'domain-inbox' ||
      domain.id === 'domain-usage' ||
      domain.id === 'domain-help' ||
      domain.id === 'domain-settings',
    badge:
      domain.id === 'domain-inbox' && inboxUnread > 0
        ? inboxUnread
        : domain.id === 'domain-manage' && remindersCount > 0
          ? remindersCount
          : undefined,
  }));

  // 「案件」域 = 案件分类；「客户」域 = 客户分类
  const secondaryItems: SecondaryItem[] =
    activeDomainId === 'domain-cases'
      ? [
          {
            id: 'cat:',
            label: '案件管理',
            route: 'cat:',
            icon: SECONDARY_ICONS['cat:'],
          },
          ...CASE_CATEGORIES.map(category => ({
            id: `cat:${category.value}`,
            label: category.label,
            route: `cat:${category.value}`,
            icon: SECONDARY_ICONS[`cat:${category.value}`],
          })),
        ]
      : activeDomainId === 'domain-clients'
        ? [
            {
              id: 'clientcat:',
              label: '全部联系人',
              route: 'clientcat:',
              icon: SECONDARY_ICONS['clientcat:'],
            },
            ...CLIENT_CATEGORIES.map(category => ({
              id: `clientcat:${category.value}`,
              label: category.label,
              route: `clientcat:${category.value}`,
              icon: SECONDARY_ICONS[`clientcat:${category.value}`],
            })),
          ]
        : activeDomain.entries.map(entry => {
    // 不再因「未选案件」禁用入口：点进去给出选案引导，比点不动更好
    const missingCase = Boolean(entry.needsCase) && !selectedCase;
    return {
      id: entry.id,
      label: entry.label,
      route: entry.id,
      icon: SECONDARY_ICONS[entry.id],
      disabledHint: missingCase ? '未选案件：进入后需先选择案件' : undefined,
        badge: entry.id === 'deadlines' && remindersCount > 0 ? remindersCount : undefined,
      };
    });

  // 引用溯源：材料片段 → 材料管理并定位；检索证据 → 智能检索
  const handleOpenSource = (source: { kind: string; source_id: string }) => {
    if (!selectedCase) return;
    if (source.kind === 'material_segment') {
      setFocusSegmentId(source.source_id);
      setView('my-cases');
      return;
    }
    setView('search');
    setNotice('该来源为检索结果，请在智能检索列表中查看。');
    setError('');
  };

  // 命令面板动作：跳转全部 16 个入口 + 常用操作
  const paletteCommands = [
    ...NAV_DOMAINS.flatMap(domain =>
      domain.entries.map(entry => ({
        id: `nav-${entry.id}`,
        label: entry.label,
        description: `${domain.label} › ${entry.label}`,
        action: () => {
          setView(entry.id);
          setCommandPaletteOpen(false);
        },
      })),
    ),
    {
      id: 'action-new-case',
      label: '新建案件',
      description: '打开新建案件对话框',
      shortcut: '⌘N',
      action: () => {
        setCreateDialogOpen(true);
        setCommandPaletteOpen(false);
      },
    },
    {
      id: 'action-toggle-context',
      label: '切换右栏',
      description: '显示或隐藏右侧上下文栏',
      shortcut: '⌃.',
      action: () => {
        toggleContextPane();
        setCommandPaletteOpen(false);
      },
    },
  ];

  // 右栏只服务已选案件的办案页；全局管理页和列表页不显示，避免空白上下文
  const contextPaneAvailable = Boolean(selectedCase) && CASE_CONTEXT_VIEWS.has(view);
  const showContextPane = contextPaneAvailable && !contextPaneCollapsed;

  return (
    <>
      {createDialogOpen && (
        <CaseCreateDialog
          busy={submitting}
          onClose={() => setCreateDialogOpen(false)}
          onCreate={payload => void handleCreate(payload)}
        />
      )}
    <AppShell
      rightPane={showContextPane ? (
        <ContextPane
          view={contentView(view)}
          caseId={selectedCase?.id}
          caseName={selectedCase?.name}
          caseNo={selectedCase?.case_no ?? undefined}
          archived={Boolean(selectedCase?.archived_at)}
          onCollapse={() => setContextPaneCollapsed(true)}
          onOpenSource={handleOpenSource}
        />
      ) : undefined}
      sidebar={
        <SidebarV2
          primaryItems={primaryItems}
          secondaryItems={secondaryItems}
          currentView={view}
          activePrimaryId={activeDomainId}
          secondaryKey={activeDomainId}
          activeSecondaryId={
            activeDomainId === 'domain-cases' && view === 'my-cases'
              ? `cat:${categoryFilter}`
              : activeDomainId === 'domain-clients' && view === 'clients'
                ? `clientcat:${clientCategory}`
                : undefined
          }
          hideSecondary={[
            'domain-home',
            'domain-files',
            'domain-inbox',
            'domain-usage',
            'domain-help',
            'domain-settings',
          ].includes(activeDomainId)}
          onNavigate={route => {
            if (route.startsWith('cat:')) {
              setCategoryFilter(route.slice(4));
              setSubFilter('');
              setSelectedCase(null);
              setView('my-cases');
              return;
            }
            if (route.startsWith('clientcat:')) {
              setClientCategory(route.slice('clientcat:'.length));
              setView('clients');
              return;
            }
            setView(route as View);
          }}
        />
      }
      topbar={
        <WorkspaceTabs
          tabs={tabs}
          activeTabId={activeTabId}
          onActivate={activateTab}
          onClose={closeTab}
          onAdd={addTab}
        />
      }
      statusbar={
        <StatusBar
          services={readiness?.services ?? []}
          checkingHealth={checkingHealth}
          connected={Boolean(readiness)}
          onOpenSettings={() => setView('settings')}
          onRecheck={() => void loadReadiness()}
        />
      }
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
      <AppViewContent
        view={view}
        setView={setView}
        activeAgentChat={activeAgentChat}
        setActiveAgentChat={setActiveAgentChat}
        launchAgentChat={launchAgentChat}
        cases={cases}
        selectedCase={selectedCase}
        setSelectedCase={setSelectedCase}
        contextPaneCollapsed={contextPaneCollapsed}
        setContextPaneCollapsed={setContextPaneCollapsed}
        home={home}
        loadingHome={loadingHome}
        homeItems={homeItems}
        pinnedCaseIds={pinnedCaseIds}
        togglePinnedCase={togglePinnedCase}
        handleQuickAction={handleQuickAction}
        handleOpen={handleOpen}
        setCategoryFilter={setCategoryFilter}
        setSubFilter={setSubFilter}
        setStatKind={setStatKind}
        setCreateDialogOpen={setCreateDialogOpen}
        includeArchived={includeArchived}
        setIncludeArchived={setIncludeArchived}
        loadingCases={loadingCases}
        activeCount={activeCount}
        filteredCases={filteredCases}
        filterNode={filterNode}
        subFilter={subFilter}
        retryTask={retryTask}
        setRetryTask={setRetryTask}
        openCaseEditor={openCaseEditor}
        handleArchive={handleArchive}
        researchRefreshToken={researchRefreshToken}
        clearRetryRequest={clearRetryRequest}
        addingResearch={addingResearch}
        handleAddResearchSources={handleAddResearchSources}
        focusSegmentId={focusSegmentId}
        setFocusSegmentId={setFocusSegmentId}
        handleToggleResearchSource={handleToggleResearchSource}
        stagedSources={stagedSources}
        searchSeed={searchSeed}
        setSearchSeed={setSearchSeed}
        activeSummaryId={activeSummaryId}
        setActiveSummaryId={setActiveSummaryId}
        analysisSeed={analysisSeed}
        setAnalysisSeed={setAnalysisSeed}
        contractTab={contractTab}
        setContractTab={setContractTab}
        reviewSeed={reviewSeed}
        setReviewSeed={setReviewSeed}
        agentResourceSeed={agentResourceSeed}
        setAgentResourceSeed={setAgentResourceSeed}
        draftSeed={draftSeed}
        setDraftSeed={setDraftSeed}
        draftSeedType={draftSeedType}
        handleRetryTask={handleRetryTask}
        handleOpenAgentResource={handleOpenAgentResource}
        setError={setError}
        setNotice={setNotice}
        setInboxUnread={setInboxUnread}
        clientCategory={clientCategory}
        loadClients={loadClients}
        knowledgeSeed={knowledgeSeed}
        setKnowledgeSeed={setKnowledgeSeed}
        consultSeed={consultSeed}
        setConsultSeed={setConsultSeed}
        consultSeedSummary={consultSeedSummary}
        setConsultSeedSummary={setConsultSeedSummary}
        loadCases={loadCases}
        loadHome={loadHome}
        readiness={readiness}
        checkingHealth={checkingHealth}
        loadReadiness={loadReadiness}
        startUpdateCheck={startUpdateCheck}
        installUpdate={installUpdate}
        updateStatus={updateStatus}
        availableVersion={availableVersion}
        updateAvailable={updateAvailable}
        notice={notice}
        error={error}
        statKind={statKind}
      />
      <LegalCommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        commands={paletteCommands}
      />
    </AppShell>
    </>
  );
}