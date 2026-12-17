import type { ReactNode } from 'react';
import type { ModuleIntro } from './CasePickerPanel';
import {
  IconActivity,
  IconArchive,
  IconBarChart,
  IconBalance,
  IconBell,
  IconBook,
  IconBookMarked,
  IconBookOpen,
  IconBot,
  IconBox,
  IconBriefcase,
  IconBuilding,
  IconCalendar,
  IconClipboard,
  IconContactBook,
  IconCpu,
  IconDatabase,
  IconFile,
  IconFileText,
  IconFlow,
  IconFolder,
  IconGavel,
  IconGear,
  IconGem,
  IconGrid,
  IconHeart,
  IconHelp,
  IconLandmark,
  IconLayers,
  IconList,
  IconMessage,
  IconPaperclip,
  IconPen,
  IconPlug,
  IconScale,
  IconScroll,
  IconSearch,
  IconShield,
  IconSparkles,
  IconTable,
  IconTemplate,
  IconToolbox,
  IconUser,
  IconUsers,
} from './icons';

export const matterRoutes = {
  'matter-law-search': 'law-search',
  'matter-case-search': 'case-search',
  'matter-research': 'research',
  'matter-litigation': 'litigation',
  'matter-contract': 'contract',
} as const;

export type View =
  | keyof typeof matterRoutes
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
  | 'usage'
  | 'help'
  | 'settings'
  | 'model-config'
  | 'agent-runs'
  | 'mcp'
  | 'skill'
  | 'stat-detail';

export type NavEntry = {
  id: View;
  label: string;
  /** 需要先选中案件才能进入 */
  needsCase?: boolean;
};

/** 只有这些案件内工作页需要右侧上下文栏 */
export const CASE_CONTEXT_VIEWS = new Set<View>([
  ...Object.keys(matterRoutes) as View[],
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

export type NavTone =
  | 'indigo'
  | 'blue'
  | 'teal'
  | 'violet'
  | 'amber'
  | 'slate'
  | 'rose'
  | 'sky'
  | 'emerald'
  | 'cyan';

export type NavDomain = {
  id: string;
  label: string;
  icon: ReactNode;
  tone?: NavTone;
  entries: NavEntry[];
};

/** 一级 Icon 栏 = 5 个域；二级栏 = 域内条目 */
export const NAV_DOMAINS: NavDomain[] = [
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
      { id: 'agent-runs', label: '运行中心' },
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
    id: 'domain-usage',
    label: '用量',
    icon: <IconBarChart />,
    tone: 'emerald',
    entries: [{ id: 'usage', label: '用量' }],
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
export const SECONDARY_ICONS: Record<string, ReactNode> = {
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
  usage: <IconBarChart size={15} />,
  settings: <IconGear size={15} />,
};

/** 每个案件工具自己的面板说明，替代笼统的「请选择案件」 */
export const MODULE_INTROS: Partial<Record<View, ModuleIntro>> = {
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
export function findDomainId(view: View): string {
  if (view in matterRoutes || view === 'extraction-tables') return findDomainId('my-cases');
  const hit = NAV_DOMAINS.find(domain => domain.entries.some(entry => entry.id === view));
  return hit?.id ?? NAV_DOMAINS[0].id;
}

const VIEW_TITLES: Record<View, string> = {
  'matter-law-search': '本案法规',
  'matter-case-search': '本案类案',
  'matter-research': '研究摘要',
  'matter-litigation': '诉讼文书',
  'matter-contract': '合同审查',
  overview: '概览',
  'my-cases': '我的案件',
  materials: '材料管理',
  search: '智能检索',
  'law-search': '法规检索',
  'case-search': '案例检索',
  research: '材料分析',
  contract: '文件修改',
  litigation: '文件起草',
  facts: '案件事实',
  'template-tasks': '模板任务',
  'extraction-tables': '审查表',
  tasks: '任务中心',
  clients: '联系人',
  templates: '模板库',
  'file-templates': '文件模板',
  deadlines: '期限中心',
  'audit-logs': '审计日志',
  playbook: '审查规则',
  consultations: '法律咨询',
  knowledge: '知识库',
  workflow: '工作流',
  'case-package': '案件包',
  files: '文件',
  inbox: '通知',
  usage: '用量',
  help: '帮助',
  settings: '设置',
  'model-config': '模型',
  'agent-runs': '运行中心',
  mcp: 'MCP',
  skill: 'SKILL',
  'stat-detail': '统计详情',
};

export function viewTitle(view: View): string {
  return VIEW_TITLES[view] ?? view;
}

export function viewIcon(view: View): ReactNode {
  if (SECONDARY_ICONS[view]) return SECONDARY_ICONS[view];
  if (view === 'overview') return <IconGrid size={14} />;
  if (view === 'files') return <IconFile size={14} />;
  if (view === 'inbox') return <IconBell size={14} />;
  if (view === 'usage') return <IconBarChart size={14} />;
  if (view === 'help') return <IconHelp size={14} />;
  if (view === 'settings') return <IconGear size={14} />;
  if (view === 'stat-detail') return <IconActivity size={14} />;
  if (view === 'file-templates') return <IconFileText size={14} />;
  return <IconLayers size={14} />;
}

export function contentView(route: View): Exclude<View, keyof typeof matterRoutes> {
  return Object.hasOwn(matterRoutes, route)
    ? matterRoutes[route as keyof typeof matterRoutes]
    : route as Exclude<View, keyof typeof matterRoutes>;
}
