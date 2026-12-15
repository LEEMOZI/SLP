import React, { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { listen } from '@tauri-apps/api/event';
import { api } from './api';
import { isTauri } from './connection';
import { useReminderNotifications } from './useReminderNotifications';
import CaseDashboard from './CaseDashboard';
import CaseEditDialog from './CaseEditDialog';
import CaseFactSheetPanel from './CaseFactSheetPanel';
import CaseTimeline from './CaseTimeline';
import AgentWorkspace from './AgentWorkspace';
import AgentChatPage, { type AgentChatSession } from './AgentChatPage';
import AgentRunsView from './AgentRunsView';
import {
  AGENT_BY_VIEW,
  AGENTS,
  QUICK_ACTION_AGENT,
  buildAgentQuestion,
  loadAgentConfig,
  type AgentId,
} from './agents';
import ClientsView from './views/ClientsView';
import HomeOverview from './HomeOverview';
import ContractReviewPanel from './ContractReviewPanel';
import LitigationDraftingPanel from './LitigationDraftingPanel';
import MaterialsPanel from './MaterialsPanel';
import ResearchPanel from './ResearchPanel';
import SearchPanel from './SearchPanel';
import TaskCenter from './TaskCenter';
import TemplateLibraryView from './TemplateLibraryView';
import DeadlinesView from './views/DeadlinesView';
import AuditView from './views/AuditView';
import PlaybookView from './views/PlaybookView';
import {
  IconGrid, IconFolder, IconBriefcase, IconBot, IconSparkles, IconGear,
  IconFile, IconSearch, IconBook, IconPen, IconScale, IconList, IconLayers,
  IconFlow, IconTable, IconDatabase, IconBox, IconClock, IconScroll, IconUsers, IconCpu,
  IconBell, IconHelp, IconUser, IconGavel, IconLandmark, IconBuilding, IconHeart,
  IconShield, IconArchive, IconFileText, IconCalendar, IconClipboard, IconActivity,
  IconPaperclip, IconMessage, IconTemplate, IconBookOpen, IconBookMarked,
  IconContactBook, IconBalance, IconGem, IconToolbox, IconPlug, IconPin,
} from './icons';
import SidebarV2, { type SecondaryItem } from './SidebarV2';
import ContextPane from './ContextPane';
import LegalCommandPalette from './LegalCommandPalette';
import ExtractionTablesView from './views/ExtractionTablesView';
import KnowledgeView from './views/KnowledgeView';
import WorkflowView from './views/WorkflowView';
import CasePackageView from './views/CasePackageView';
import CasePickerPanel, { type ModuleIntro } from './CasePickerPanel';
import SettingsView, { type UpdateStatus } from './SettingsView';
import ModelConfigView from './views/ModelConfigView';
import McpSettingsView from './views/McpSettingsView';
import SkillSettingsView from './views/SkillSettingsView';
import StatDetailView from './views/StatDetailView';
import CaseCreateDialog from './CaseCreateDialog';
import InboxView from './views/InboxView';
import HelpView from './views/HelpView';
import FilesView from './views/FilesView';
import ConsultationsView from './views/ConsultationsView';
import type { AssociationChoice } from './QuickActions';
import { CASE_CATEGORIES, categoryPath } from './caseTaxonomy';
import { CLIENT_CATEGORIES } from './clientCategories';
import TopBar from './TopBar';
import TopBarQuote from './TopBarQuote';
import AppShell from './AppShell';
import StatusBar from './StatusBar';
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

function litigationDocType(label: string): LitigationDocType {
  if (label === '答辩状') return 'defense';
  if (label === '代理词') return 'representation';
  if (label === '法律意见书') return 'legal_opinion';
  return 'complaint';
}

const PINNED_CASES_KEY = 'slp-pinned-case-ids';

function loadPinnedCaseIds(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(PINNED_CASES_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

type View =
  | 'overview'
  | 'my-cases'
  | 'materials'
  | 'search'
  | 'law-search'
  | 'case-search'
  | 'research'
  | 'contract'
  | 'litigation'
  | 'facts'
  | 'template-tasks'
  | 'extraction-tables'
  | 'tasks'
  | 'clients'
  | 'templates'
  | 'file-templates'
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
  | 'settings'
  | 'model-config'
  | 'agent-runs'
  | 'mcp'
  | 'skill'
  | 'stat-detail';

type NavEntry = {
  id: View;
  label: string;
  /** 需要先选中案件才能进入 */
  needsCase?: boolean;
};

/** 只有这些案件内工作页需要右侧上下文栏 */
const CASE_CONTEXT_VIEWS = new Set<View>([
  'materials',
  'search',
  'law-search',
  'case-search',
  'research',
  'contract',
  'litigation',
  'facts',
  'template-tasks',
  'extraction-tables',
  'workflow',
]);

type NavTone = 'indigo' | 'blue' | 'teal' | 'violet' | 'amber' | 'slate' | 'rose' | 'sky' | 'emerald' | 'cyan';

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
    ],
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
    label: '助手',
    icon: <IconBot />,
    tone: 'teal',
    entries: [
      { id: 'search', label: '智能检索', needsCase: true },
      { id: 'law-search', label: '法规检索', needsCase: true },
      { id: 'case-search', label: '案例检索', needsCase: true },
      { id: 'litigation', label: '文件起草', needsCase: true },
      { id: 'contract', label: '文件修改', needsCase: true },
      { id: 'research', label: '材料分析', needsCase: true },
      { id: 'consultations', label: '法律咨询' },
      { id: 'agent-runs', label: 'Agent 运行' },
    ],
  },
  {
    id: 'domain-manage',
    label: '工具',
    icon: <IconToolbox />,
    tone: 'amber',
    entries: [
      { id: 'model-config', label: '模型' },
      { id: 'mcp', label: 'MCP' },
      { id: 'skill', label: 'SKILL' },
      { id: 'templates', label: '模板库' },
      { id: 'knowledge', label: '知识库' },
      { id: 'deadlines', label: '期限中心' },
      { id: 'tasks', label: '任务中心' },
      { id: 'audit-logs', label: '审计日志' },
    ],
  },
  {
    id: 'domain-clients',
    label: '联系人',
    icon: <IconUsers />,
    tone: 'emerald',
    entries: [{ id: 'clients', label: '联系人' }],
  },
  {
    id: 'domain-inbox',
    label: '通知',
    icon: <IconBell />,
    tone: 'rose',
    entries: [{ id: 'inbox', label: '通知' }],
  },
  {
    id: 'domain-help',
    label: '帮助',
    icon: <IconHelp />,
    tone: 'cyan',
    entries: [{ id: 'help', label: '帮助' }],
  },
  {
    id: 'domain-settings',
    label: '设置',
    icon: <IconGear size={18} />,
    tone: 'slate',
    entries: [{ id: 'settings', label: '设置' }],
  },
];

/** 二级菜单图标：每个功能项标题前统一展示 */
const SECONDARY_ICONS: Record<string, React.ReactNode> = {
  'cat:': <IconGrid size={15} />,
  'cat:ANNUAL_COUNSEL': <IconBriefcase size={15} />,
  'cat:SPECIAL_COUNSEL': <IconGem size={15} />,
  'cat:LITIGATION_CASE': <IconGavel size={15} />,
  'cat:ARBITRATION': <IconScale size={15} />,
  'my-cases': <IconFolder size={15} />,
  consultations: <IconMessage size={15} />,
  'clientcat:': <IconContactBook size={15} />,
  'clientcat:WORK_CLIENT': <IconUser size={15} />,
  'clientcat:COURT': <IconLandmark size={15} />,
  'clientcat:ARBITRATION_INSTITUTION': <IconBalance size={15} />,
  'clientcat:GOVERNMENT': <IconBuilding size={15} />,
  'clientcat:SOCIAL_ORGANIZATION': <IconHeart size={15} />,
  'clientcat:OPPOSING_PARTY': <IconShield size={15} />,
  'clientcat:OTHER': <IconArchive size={15} />,
  materials: <IconPaperclip size={15} />,
  search: <IconSearch size={15} />,
  'law-search': <IconScroll size={15} />,
  'case-search': <IconBook size={15} />,
  research: <IconBookOpen size={15} />,
  contract: <IconFileText size={15} />,
  litigation: <IconPen size={15} />,
  facts: <IconList size={15} />,
  'template-tasks': <IconTemplate size={15} />,
  tasks: <IconClipboard size={15} />,
  'agent-runs': <IconActivity size={15} />,
  'extraction-tables': <IconTable size={15} />,
  workflow: <IconFlow size={15} />,
  knowledge: <IconDatabase size={15} />,
  'case-package': <IconBox size={15} />,
  clients: <IconContactBook size={15} />,
  'model-config': <IconCpu size={15} />,
  mcp: <IconPlug size={15} />,
  skill: <IconSparkles size={15} />,
  templates: <IconBookMarked size={15} />,
  'file-templates': <IconFileText size={15} />,
  deadlines: <IconCalendar size={15} />,
  'audit-logs': <IconActivity size={15} />,
  playbook: <IconScroll size={15} />,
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
    description: '自动判断法规或类案来源，统一展示检索词、命中原因与覆盖状态。',
    tips: ['法规 / 类案双库', '结果带 locator', '可批量加入材料分析'],
  },
  'law-search': {
    icon: <IconScroll />,
    title: '法规检索',
    description: '检索法律、行政法规、司法解释等规范性文件，形成可引用依据。',
    tips: ['现行有效优先', '条文级定位', '可加入材料分析来源'],
  },
  'case-search': {
    icon: <IconBook />,
    title: '案例检索',
    description: '检索裁判文书与指导案例，可按年份、法院与案由过滤。',
    tips: ['类案裁判观点', '法院与年份过滤', '结果可回溯原文'],
  },
  research: {
    icon: <IconBook />,
    title: '材料分析',
    description: '基于本案材料与检索结果形成分析结论，每个结论都能回到来源。',
    tips: ['围绕争议焦点', '强制引用来源', '可导出交付'],
  },
  contract: {
    icon: <IconPen />,
    title: '文件修改',
    description: '逐条审查文件风险，按审查规则检查缺失条款，并生成修订建议。',
    tips: ['条款锚点定位', '审查规则缺失检测', '可导出 Word 修订'],
  },
  litigation: {
    icon: <IconScale />,
    title: '文件起草',
    description: '基于案件事实与证据起草起诉状、答辩状、代理词等文件初稿。',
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
  const [contractTab, setContractTab] = useState<'review' | 'playbook'>('review');
  const [pinnedCaseIds, setPinnedCaseIds] = useState<string[]>(loadPinnedCaseIds);
  const [activeAgentChat, setActiveAgentChat] = useState<AgentChatSession | null>(null);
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
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [availableVersion, setAvailableVersion] = useState('');
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({
    phase: 'idle',
    version: '',
    received: 0,
    total: 0,
    message: '',
  });
  const pendingUpdate = useRef<Update | null>(null);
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

  useEffect(() => {
    if (!activeAgentChat) return;
    if (view !== activeAgentChat.agent.view) setActiveAgentChat(null);
  }, [view, activeAgentChat]);

  useEffect(() => {
    if (view !== 'contract') setContractTab('review');
  }, [view]);

  useEffect(() => {
    localStorage.setItem(PINNED_CASES_KEY, JSON.stringify(pinnedCaseIds));
  }, [pinnedCaseIds]);

  const togglePinnedCase = useCallback((caseId: string) => {
    setPinnedCaseIds(current =>
      current.includes(caseId)
        ? current.filter(id => id !== caseId)
        : [...current, caseId],
    );
  }, []);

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

  useReminderNotifications(true, setRemindersCount);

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

  const notifyUpdateAvailable = useCallback((update: Update) => {
    const date = update.date ? new Date(update.date) : null;
    const release =
      date && !Number.isNaN(date.getTime())
        ? `，发布时间 ${date.toLocaleString('zh-CN', { hour12: false })}`
        : '';
    void api
      .createInboxItem({
        kind: 'update',
        title: `发现新版本 v${update.version}`,
        body: `当前版本 v${update.currentVersion}，可更新至 v${update.version}${release}。请前往设置 → 关于查看。`,
        ref_type: 'update',
        ref_id: update.version,
        priority: 'normal',
      })
      .then(() => api.getInboxUnreadCount())
      .then(result => setInboxUnread(result.count))
      .catch(() => undefined);
  }, []);

  const startUpdateCheck = useCallback(async () => {
    if (pendingUpdate.current) return;
    if (!isTauri()) {
      setUpdateStatus({
        phase: 'error',
        version: '',
        received: 0,
        total: 0,
        message: '浏览器预览不支持应用内更新，请在桌面应用中使用',
      });
      return;
    }
    setUpdateStatus({ phase: 'checking', version: '', received: 0, total: 0, message: '' });
    try {
      const update = await check();
      if (!update) {
        setUpdateAvailable(false);
        setAvailableVersion('');
        setUpdateStatus({ phase: 'latest', version: '', received: 0, total: 0, message: '' });
        return;
      }
      pendingUpdate.current = update;
      setUpdateAvailable(true);
      setAvailableVersion(update.version);
      notifyUpdateAvailable(update);
      setUpdateStatus({ phase: 'downloading', version: update.version, received: 0, total: 0, message: '' });

      let received = 0;
      let total = 0;
      await update.download(event => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
          setUpdateStatus(current => ({ ...current, total }));
        } else if (event.event === 'Progress') {
          received += event.data.chunkLength;
          setUpdateStatus(current => ({ ...current, received }));
        }
      });
      setUpdateStatus(current => ({
        ...current,
        phase: 'ready',
        received,
        total: total || current.total,
      }));
    } catch (cause) {
      await pendingUpdate.current?.close().catch(() => undefined);
      pendingUpdate.current = null;
      setUpdateStatus({
        phase: 'error',
        version: '',
        received: 0,
        total: 0,
        message: `检查更新失败：${cause instanceof Error ? cause.message : String(cause)}`,
      });
    }
  }, [notifyUpdateAvailable]);

  const installUpdate = useCallback(async () => {
    const update = pendingUpdate.current;
    if (!update) return;
    setUpdateStatus(current => ({ ...current, phase: 'installing' }));
    try {
      await update.install();
      await relaunch();
    } catch (cause) {
      pendingUpdate.current = null;
      setUpdateStatus({
        phase: 'error',
        version: update.version,
        received: 0,
        total: 0,
        message: `安装失败：${cause instanceof Error ? cause.message : String(cause)}`,
      });
    }
  }, []);

  const openUpdatePanel = useCallback(() => {
    setView('settings');
    void startUpdateCheck();
  }, [startUpdateCheck]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen('slp-check-update', () => {
      openUpdatePanel();
    }).then(fn => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [openUpdatePanel]);

  // 定时静默检查更新，供关于卡片与状态栏显示可更新提示
  const refreshUpdateAvailability = useCallback(async () => {
    if (pendingUpdate.current) return;
    try {
      const update = await check();
      if (update) {
        setUpdateAvailable(true);
        setAvailableVersion(update.version);
        notifyUpdateAvailable(update);
        await update.close();
      } else {
        setUpdateAvailable(false);
        setAvailableVersion('');
      }
    } catch {
      // 忽略静默检查错误
    }
  }, [notifyUpdateAvailable]);

  useEffect(() => {
    void refreshUpdateAvailability();
    const timer = window.setInterval(
      () => void refreshUpdateAvailability(),
      30 * 60 * 1000,
    );
    return () => window.clearInterval(timer);
  }, [refreshUpdateAvailability]);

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
  ) {
    const agent = AGENTS[agentId];
    setActiveAgentChat({
      id: crypto.randomUUID(),
      agent,
      config: loadAgentConfig(agent),
      params,
      caseName,
      messages: [],
      initialQuestion: question,
      title: question.split('\n')[0].slice(0, 80),
      createdAt: new Date().toISOString(),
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

  const handleOpenAgentResource = useCallback(
    (run: AgentRun) => {
      const target = cases.find(item => item.id === run.case_id);
      if (target) setSelectedCase(target);
      const resourceId =
        run.workflow === 'contract_review' ? run.review_id : run.document_id;
      if (resourceId) {
        setAgentResourceSeed({ workflow: run.workflow, resourceId });
      }
      setReviewSeed('');
      setDraftSeed('');
      if (run.workflow === 'contract_review') {
        setView('contract');
      } else if (run.workflow === 'litigation_draft') {
        setView('litigation');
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
    'domain-help',
    'domain-settings',
  ];
  const primaryItems = [...NAV_DOMAINS]
    .filter(domain => domain.id !== 'domain-inbox')
    .sort((left, right) => NAV_ORDER.indexOf(left.id) - NAV_ORDER.indexOf(right.id))
    .map(domain => ({
    id: domain.id,
    label: domain.label,
    icon: domain.icon,
    route: domain.entries[0].id,
    tone: domain.tone as 'indigo' | 'blue' | 'teal' | 'violet' | 'amber' | 'slate' | 'rose' | 'sky' | 'emerald' | 'cyan' | undefined,
    // 帮助、设置固定在左侧栏底部（展开按钮上方），通知仍留在顶栏
    pinned: domain.id === 'domain-help' || domain.id === 'domain-settings',
    badge:
      domain.id === 'domain-manage' && remindersCount > 0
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
        center={!selectedCase ? <TopBarQuote /> : undefined}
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
              className={`topbar-icon-action ${view === 'inbox' ? 'active' : ''}`}
              type="button"
              title={inboxUnread > 0 ? `通知（${inboxUnread} 条未读）` : '通知'}
              aria-label="通知"
              onClick={() => setView('inbox')}
            >
              <IconBell size={18} />
              {inboxUnread > 0 && (
                <span className="topbar-icon-badge">{inboxUnread > 99 ? '99+' : inboxUnread}</span>
              )}
            </button>
          </>
        }
      />
    );
  };

  // Render view content
  const renderViewContent = () => {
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

    const activeAgentId = AGENT_BY_VIEW[view];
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
            onOpenChat={({ agent, params, caseName, question }) => {
              launchAgentChat(agent.id, question, params, caseName, view);
            }}
            onOpenHistory={task => {
              setActiveAgentChat({
                id: task.id,
                agent: activeAgent,
                config: loadAgentConfig(activeAgent),
                params: task.params ?? {},
                caseName: task.caseName,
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
              onOpenCase={caseId => void handleOpen(caseId)}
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
                    <ExtractionTablesView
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
              onOpenChat={({ agent, params, caseName, question }) => {
                launchAgentChat(agent.id, question, params, caseName, 'consultations');
              }}
              onOpenHistory={task => {
                setActiveAgentChat({
                  id: task.id,
                  agent: AGENTS.consult,
                  config: loadAgentConfig(AGENTS.consult),
                  params: task.params ?? {},
                  caseName: task.caseName ?? selectedCase?.name,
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
                void loadClients();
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
              onRecheck={() => void loadReadiness()}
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
  };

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
        setContextPaneCollapsed(value => !value);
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
      topbar={view === 'overview' ? renderTopBar() : null}
      statusbar={
        <StatusBar
          services={readiness?.services ?? []}
          checkingHealth={checkingHealth}
          connected={Boolean(readiness)}
          updateAvailable={updateAvailable}
          onOpenSettings={() => setView('settings')}
          onRecheck={() => void loadReadiness()}
          onCheckUpdate={openUpdatePanel}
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