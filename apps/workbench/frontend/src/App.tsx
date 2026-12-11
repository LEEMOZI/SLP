import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { listen } from '@tauri-apps/api/event';
import { api } from './api';
import CaseDashboard from './CaseDashboard';
import CaseEditDialog from './CaseEditDialog';
import CaseFactSheetPanel from './CaseFactSheetPanel';
import CaseTimeline from './CaseTimeline';
import ClientsView from './views/ClientsView';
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
import {
  IconGrid, IconFolder, IconBriefcase, IconSparkles, IconGear,
  IconFile, IconSearch, IconBook, IconPen, IconScale, IconList, IconLayers,
  IconFlow, IconTable, IconDatabase, IconBox, IconClock, IconScroll, IconUsers, IconCpu,
  IconBell, IconHelp,
} from './icons';
import SidebarV2 from './SidebarV2';
import ContextPane from './ContextPane';
import LegalCommandPalette from './LegalCommandPalette';
import ExtractionTablesView from './views/ExtractionTablesView';
import KnowledgeView from './views/KnowledgeView';
import WorkflowView from './views/WorkflowView';
import CasePackageView from './views/CasePackageView';
import CasePickerPanel, { type ModuleIntro } from './CasePickerPanel';
import SettingsView from './SettingsView';
import CaseCreateDialog from './CaseCreateDialog';
import InboxView from './views/InboxView';
import HelpView from './views/HelpView';
import FilesView from './views/FilesView';
import ConsultationsView from './views/ConsultationsView';
import type { AssociationChoice } from './QuickActions';
import { CASE_CATEGORIES, categoryPath } from './caseTaxonomy';
import { CLIENT_CATEGORIES } from './clientCategories';
import { HOME_QUOTE } from './legalQuotes';
import TopBar from './TopBar';
import AppShell from './AppShell';
import type {
  CaseItem,
  CaseUpdatePayload,
  ClientItem,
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
  | 'facts'
  | 'template-tasks'
  | 'extraction-tables'
  | 'tasks'
  | 'clients'
  | 'templates'
  | 'deadlines'
  | 'audit-logs'
  | 'playbook'
  | 'consultations'
  | 'knowledge'
  | 'workflow'
  | 'case-package'
  | 'files'
  | 'inbox'
  | 'help'
  | 'settings';

type NavEntry = {
  id: View;
  label: string;
  /** 需要先选中案件才能进入 */
  needsCase?: boolean;
};

type NavTone = 'indigo' | 'blue' | 'teal' | 'violet' | 'amber' | 'slate' | 'rose' | 'sky';

type NavDomain = {
  id: string;
  label: string;
  icon: React.ReactNode;
  tone?: NavTone;
  entries: NavEntry[];
};

/** 一级 Icon 栏 = 5 个域；二级栏 = 域内条目 */
const NAV_DOMAINS: NavDomain[] = [
  {
    id: 'domain-home',
    label: '概览',
    icon: <IconGrid />,
    tone: 'indigo',
    entries: [{ id: 'overview', label: '概览' }],
  },
  {
    id: 'domain-cases',
    label: '案件',
    icon: <IconFolder />,
    tone: 'blue',
    entries: [
      { id: 'my-cases', label: '我的案件' },
      { id: 'consultations', label: '法律咨询' },
    ],
  },
  {
    id: 'domain-clients',
    label: '客户',
    icon: <IconUsers />,
    tone: 'blue',
    entries: [{ id: 'clients', label: '客户与联系人' }],
  },
  {
    id: 'domain-files',
    label: '文件',
    icon: <IconFile />,
    tone: 'sky',
    entries: [{ id: 'files', label: '文件' }],
  },
  {
    id: 'domain-tools',
    label: '案件工具',
    icon: <IconBriefcase />,
    tone: 'teal',
    entries: [
      { id: 'materials', label: '材料管理', needsCase: true },
      { id: 'search', label: '智能检索', needsCase: true },
      { id: 'research', label: '研究摘要', needsCase: true },
      { id: 'contract', label: '合同审查', needsCase: true },
      { id: 'litigation', label: '诉讼文书', needsCase: true },
      { id: 'facts', label: '案件事实', needsCase: true },
      { id: 'template-tasks', label: '模板任务', needsCase: true },
      { id: 'tasks', label: '任务中心' },
    ],
  },
  {
    id: 'domain-advanced',
    label: '高级工具',
    icon: <IconSparkles />,
    tone: 'violet',
    entries: [
      { id: 'extraction-tables', label: '审查表', needsCase: true },
      { id: 'workflow', label: '工作流', needsCase: true },
      { id: 'knowledge', label: '知识库' },
      { id: 'case-package', label: '案件包' },
    ],
  },
  {
    id: 'domain-manage',
    label: '管理',
    icon: <IconLayers />,
    tone: 'amber',
    entries: [
      { id: 'templates', label: '模板库' },
      { id: 'playbook', label: '审查规则' },
      { id: 'deadlines', label: '期限中心' },
      { id: 'audit-logs', label: '审计日志' },
    ],
  },
  {
    id: 'domain-inbox',
    label: '消息中心',
    icon: <IconBell />,
    tone: 'rose',
    entries: [{ id: 'inbox', label: '消息中心' }],
  },
  {
    id: 'domain-help',
    label: '帮助',
    icon: <IconHelp />,
    tone: 'sky',
    entries: [{ id: 'help', label: '帮助' }],
  },
  {
    id: 'domain-settings',
    label: '设置',
    icon: <IconGear />,
    tone: 'slate',
    entries: [{ id: 'settings', label: '设置' }],
  },
];

/** 二级菜单图标：每个功能项标题前统一展示 */
const SECONDARY_ICONS: Record<string, React.ReactNode> = {
  'cat:': <IconGrid size={15} />,
  'cat:ANNUAL_COUNSEL': <IconBriefcase size={15} />,
  'cat:SPECIAL_COUNSEL': <IconSparkles size={15} />,
  'cat:LITIGATION_CASE': <IconScale size={15} />,
  'cat:ARBITRATION': <IconScale size={15} />,
  'my-cases': <IconFolder size={15} />,
  consultations: <IconUsers size={15} />,
  'clientcat:': <IconUsers size={15} />,
  'clientcat:WORK_CLIENT': <IconUsers size={15} />,
  'clientcat:COURT': <IconScale size={15} />,
  'clientcat:ARBITRATION_INSTITUTION': <IconScale size={15} />,
  'clientcat:GOVERNMENT': <IconBriefcase size={15} />,
  'clientcat:SOCIAL_ORGANIZATION': <IconUsers size={15} />,
  'clientcat:OPPOSING_PARTY': <IconUsers size={15} />,
  'clientcat:OTHER': <IconBox size={15} />,
  materials: <IconFile size={15} />,
  search: <IconSearch size={15} />,
  research: <IconBook size={15} />,
  contract: <IconFile size={15} />,
  litigation: <IconPen size={15} />,
  facts: <IconList size={15} />,
  'template-tasks': <IconLayers size={15} />,
  tasks: <IconClock size={15} />,
  'extraction-tables': <IconTable size={15} />,
  workflow: <IconFlow size={15} />,
  knowledge: <IconDatabase size={15} />,
  'case-package': <IconBox size={15} />,
  clients: <IconUsers size={15} />,
  templates: <IconLayers size={15} />,
  deadlines: <IconClock size={15} />,
  'audit-logs': <IconScroll size={15} />,
  playbook: <IconScale size={15} />,
  settings: <IconGear size={15} />,
};

/** 每个案件工具自己的面板说明，替代笼统的「请选择案件」 */
const MODULE_INTROS: Partial<Record<View, ModuleIntro>> = {
  materials: {
    icon: <IconFile />,
    title: '材料管理',
    description: '上传合同、判决、证据等材料，解析为可检索、可定位的段落。',
    tips: ['支持 PDF / DOCX', '解析后可逐段引用', '可查看 PDF 原文并高亮'],
  },
  search: {
    icon: <IconSearch />,
    title: '智能检索',
    description: '在法条库与判例库中检索，命中结果可加入研究摘要作为来源。',
    tips: ['法条 / 判例双库', '结果带 locator', '可批量加入研究'],
  },
  research: {
    icon: <IconBook />,
    title: '研究摘要',
    description: '基于本案材料与检索结果生成摘要，每个结论都能回到来源。',
    tips: ['强制引用来源', '支持人工确认', '可导出交付'],
  },
  contract: {
    icon: <IconPen />,
    title: '合同审查',
    description: '逐条审查合同风险，按 Playbook 检查缺失条款，并生成修订建议。',
    tips: ['条款锚点定位', 'Playbook 缺失检测', '可导出 Word 修订'],
  },
  litigation: {
    icon: <IconScale />,
    title: '诉讼文书',
    description: '基于事实与证据生成起诉状、代理词等文书初稿。',
    tips: ['事实时间线驱动', '模板变量填充', '可导出 DOCX'],
  },
  facts: {
    icon: <IconList />,
    title: '案件事实',
    description: '维护事实要素表，标注每项事实的来源材料与位置。',
    tips: ['事实与来源绑定', '可生成时间线', '供文书引用'],
  },
  'template-tasks': {
    icon: <IconLayers />,
    title: '模板任务',
    description: '按模板批量创建任务，例如证据整理、期限提醒、材料清单。',
    tips: ['模板可复用', '任务可追踪', '与期限联动'],
  },
  'extraction-tables': {
    icon: <IconTable />,
    title: '审查表',
    description: '把多份材料的关键字段横向拉平对比，每个单元格都能回溯来源。',
    tips: ['自定义字段', '单元格可溯源', '适合批量比对'],
  },
  workflow: {
    icon: <IconFlow />,
    title: '工作流',
    description: '用模板固化办案流程，按步骤推进并记录完成情况。',
    tips: ['模板复用', '步骤可关联任务类型', '进度可视化'],
  },
};

/** 当前视图所属的域 */
function findDomainId(view: View): string {
  const hit = NAV_DOMAINS.find(domain => domain.entries.some(entry => entry.id === view));
  return hit?.id ?? NAV_DOMAINS[0].id;
}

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
  const [remindersCount, setRemindersCount] = useState<number>(0);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [focusSegmentId, setFocusSegmentId] = useState<string | null>(null);

  const [contextPaneCollapsed, setContextPaneCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('slp-context-pane-collapsed') === 'true';
  });
  const [retryTask, setRetryTask] = useState<TaskItem | null>(null);
  const [activeSummaryId, setActiveSummaryId] = useState<string | null>(null);
  const [stagedSources, setStagedSources] = useState<SourceReference[]>([]);
  const [researchRefreshToken, setResearchRefreshToken] = useState(0);
  const [addingResearch, setAddingResearch] = useState(false);
  const [home, setHome] = useState<HomeData | null>(null);
  const [loadingHome, setLoadingHome] = useState(true);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [caseEditorOpen, setCaseEditorOpen] = useState(false);
  const [savingCase, setSavingCase] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  // 概览页快捷输入带入目标页面
  const [searchSeed, setSearchSeed] = useState<{ question: string; mode: 'law' | 'cases' } | null>(null);
  const [knowledgeSeed, setKnowledgeSeed] = useState('');
  const [draftSeed, setDraftSeed] = useState('');
  const [reviewSeed, setReviewSeed] = useState('');
  const [consultSeed, setConsultSeed] = useState('');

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
    localStorage.setItem('slp-context-pane-collapsed', String(contextPaneCollapsed));
  }, [contextPaneCollapsed]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === '.') {
        event.preventDefault();
        setContextPaneCollapsed(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
    void loadReminders();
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

  function handleQuickAction(choice: AssociationChoice) {
    const target =
      choice.action === 'law-search' || choice.action === 'case-search'
        ? choice.mode === 'none'
          ? 'knowledge'
          : 'search'
        : choice.action === 'draft'
          ? 'litigation'
          : choice.action === 'revise'
            ? 'contract'
            : 'consultations';

    const text = choice.text.trim();
    if (choice.action === 'law-search' || choice.action === 'case-search') {
      const mode = choice.action === 'law-search' ? 'law' : 'cases';
      if (choice.mode === 'none') {
        setKnowledgeSeed(text);
      } else {
        setSearchSeed({ question: text, mode });
      }
    } else if (choice.action === 'draft') {
      setDraftSeed(text);
    } else if (choice.action === 'revise') {
      setReviewSeed(text);
    } else {
      setConsultSeed(text);
    }

    if (choice.mode === 'new') {
      setPendingQuickView(target);
      setCreateDialogOpen(true);
      return;
    }

    if (choice.mode === 'existing') {
      const picked = cases.find(item => item.id === choice.caseId) ?? null;
      if (picked) setSelectedCase(picked);
      setView(target);
      return;
    }

    // 不关联：清空案件；需要案件上下文的功能会显示各自的入口面板
    setSelectedCase(null);
    setView(target);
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

  const filteredCases = cases.filter(item => {
    if (categoryFilter && item.case_category !== categoryFilter) return false;
    if (subFilter && item.case_subcategory !== subFilter) return false;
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

  const primaryItems = NAV_DOMAINS.map(domain => ({
    id: domain.id,
    label: domain.label,
    icon: domain.icon,
    route: domain.entries[0].id,
    tone: domain.tone as 'indigo' | 'blue' | 'teal' | 'violet' | 'amber' | 'slate' | undefined,
    pinned: ['domain-inbox', 'domain-help', 'domain-settings'].includes(domain.id),
    badge:
      domain.id === 'domain-inbox' && inboxUnread > 0
        ? inboxUnread
        : domain.id === 'domain-manage' && remindersCount > 0
          ? remindersCount
          : undefined,
  }));

  // 「案件」域 = 案件分类 + 法律咨询；「客户」域 = 客户分类
  const secondaryItems =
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
          {
            id: 'consultations',
            label: '法律咨询',
            route: 'consultations',
            divider: true,
            icon: SECONDARY_ICONS.consultations,
          },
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

  // Render topbar
  const renderTopBar = () => {
    const caseTitle = selectedCase ? selectedCase.name : '';
    const caseMeta = selectedCase ? (
      <>
        {selectedCase.archived_at && <span className="topbar-tag">已归档</span>}
        <span className="topbar-meta-item">案号：{selectedCase.case_no || '无'}</span>
      </>
    ) : null;

    return (
      <TopBar
        title={caseTitle}
        meta={caseMeta}
        subtitle={undefined}
        rightActions={
          <>
            {contextPaneAvailable && contextPaneCollapsed && (
              <button
                className="topbar-action"
                onClick={() => setContextPaneCollapsed(false)}
                type="button"
                title="展开上下文栏 (Ctrl+.)"
                aria-label="展开上下文栏"
              >
                ◧
              </button>
            )}
            <span
              className="topbar-quote"
              title={`${HOME_QUOTE.text} —— ${HOME_QUOTE.source}`}
            >
              “{HOME_QUOTE.text}”
              <em>—— {HOME_QUOTE.source}</em>
            </span>
            <button
              className="topbar-action"
              onClick={() => setCreateDialogOpen(true)}
              type="button"
            >
              <span aria-hidden="true">＋</span> 新建案件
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
              cases={cases}
              selectedCaseId={selectedCase?.id ?? null}
              onQuickAction={handleQuickAction}
              onOpenCase={caseId => void handleOpen(caseId)}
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
                      <button
                        className={[
                          'case-list-item',
                          item.archived_at ? 'archived' : '',
                          selectedCase?.id === item.id ? 'selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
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
                    ))
                  )}
                </div>
              </aside>

              {selectedCase ? (
                <section className="case-workspace" aria-label="案件详情">
                  <button
                    className="case-back"
                    type="button"
                    onClick={() => setSelectedCase(null)}
                  >
                    ← 收起详情
                  </button>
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
                  <div className="case-more-hint">
                    事实表与模板任务已移至左侧「案件工具」下的独立入口。
                  </div>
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
      case 'research':
      case 'contract':
      case 'litigation':
      case 'facts':
      case 'template-tasks':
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
                      onInitialConsumed={() => setSearchSeed(null)}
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
                      initialFocus={reviewSeed}
                      onInitialConsumed={() => setReviewSeed('')}
                      onOpenPlaybook={() => setView('playbook')}
                    />
                  )}
                  {view === 'litigation' && (
                    <LitigationDraftingPanel
                      caseId={selectedCase.id}
                      archived={Boolean(selectedCase.archived_at)}
                      refreshToken={researchRefreshToken}
                      initialTitle={draftSeed}
                      onInitialConsumed={() => setDraftSeed('')}
                    />
                  )}
                  {view === 'facts' && (
                    <CaseFactSheetPanel
                      caseId={selectedCase.id}
                      archived={Boolean(selectedCase.archived_at)}
                      refreshToken={researchRefreshToken}
                    />
                  )}
                  {view === 'workflow' && (
                    <WorkflowView
                      caseId={selectedCase.id}
                      archived={Boolean(selectedCase.archived_at)}
                    />
                  )}
                  {view === 'extraction-tables' && (
                    <ExtractionTablesView
                      caseId={selectedCase.id}
                      archived={Boolean(selectedCase.archived_at)}
                    />
                  )}
                  {view === 'template-tasks' && !selectedCase.archived_at && (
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
            <ConsultationsView
              initialTitle={consultSeed}
              onInitialConsumed={() => setConsultSeed('')}
              onConverted={() => {
                void loadCases();
                void loadHome();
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

      case 'clients':
        return (
          <div className="view-content">
            <ClientsView
              category={clientCategory}
              onChanged={() => {
                void loadClients();
              }}
            />
          </div>
        );

      case 'templates':
        return (
          <div className="view-content">
            <TemplatesDialog asPage />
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
              onRecheck={() => void loadReadiness()}
              onCheckUpdate={runUpdateCheck}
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
  };

  // 引用溯源：材料片段 → 材料管理并定位；检索证据 → 智能检索
  const handleOpenSource = (source: { kind: string; source_id: string }) => {
    if (!selectedCase) return;
    if (source.kind === 'material_segment') {
      setFocusSegmentId(source.source_id);
      setView('materials');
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
        setContextPaneCollapsed(value => !value);
        setCommandPaletteOpen(false);
      },
    },
  ];

  // 概览、设置、文件与「我的案件」列表页不使用右栏：
  // 列表页是宽多列布局，被右栏挤压后会错位
  const contextPaneAvailable =
    view !== 'overview' &&
    view !== 'settings' &&
    view !== 'my-cases' &&
    view !== 'clients' &&
    view !== 'files' &&
    view !== 'consultations' &&
    view !== 'inbox' &&
    view !== 'help';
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
          view={view}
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
      <LegalCommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        commands={paletteCommands}
      />
    </AppShell>
    </>
  );
}