/** 七个独立 Agent：配置、预设参数、历史任务与任务提示词 */

import type { ReactNode } from 'react';
import { api } from './api';
import type {
  WorkspaceAgentExecutionEvent,
  WorkspaceAgentStructuredResult,
} from './types';
import {
  IconBook,
  IconBookOpen,
  IconFile,
  IconList,
  IconPen,
  IconSearch,
  IconUsers,
} from './icons';

export type AgentId =
  | 'smart-search'
  | 'law-search'
  | 'case-search'
  | 'draft'
  | 'revision'
  | 'analysis'
  | 'consult';

export type AgentPermission = 'read' | 'confirm' | 'write';
export type AgentKnowledge = 'none' | 'case' | 'all';

export interface AgentParamField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'year-range';
  options?: string[];
  placeholder?: string;
  dynamic?: 'templates';
  full?: boolean;
}

export const PROVINCE_OPTIONS = [
  '全部区域',
  '北京市',
  '天津市',
  '河北省',
  '山西省',
  '内蒙古自治区',
  '辽宁省',
  '吉林省',
  '黑龙江省',
  '上海市',
  '江苏省',
  '浙江省',
  '安徽省',
  '福建省',
  '江西省',
  '山东省',
  '河南省',
  '湖北省',
  '湖南省',
  '广东省',
  '广西壮族自治区',
  '海南省',
  '重庆市',
  '四川省',
  '贵州省',
  '云南省',
  '西藏自治区',
  '陕西省',
  '甘肃省',
  '青海省',
  '宁夏回族自治区',
  '新疆维吾尔自治区',
];

export const PUBLISHER_OPTIONS = [
  '全部主体',
  '中共中央',
  '国务院',
  '全国人大及其常委会',
  '国务院部委',
  '地方政府机关',
  '行业协会',
  '其他主体',
];

export interface AgentDefinition {
  id: AgentId;
  view: string;
  name: string;
  description: string;
  icon: ReactNode;
  permission: AgentPermission;
  systemPrompt: string;
  params: AgentParamField[];
}

export interface AgentConfig {
  mode: 'local' | 'remote';
  model: string;
  permission: AgentPermission;
  systemPrompt: string;
  mcpServers: string[];
  skills: string[];
  knowledge: AgentKnowledge;
}

export interface AgentAttachment {
  name: string;
  text: string;
  size: number;
}

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
  meta?: string;
  error?: boolean;
  runId?: string;
  events?: WorkspaceAgentExecutionEvent[];
  structured?: WorkspaceAgentStructuredResult;
}

export interface AgentTaskRecord {
  id: string;
  agentId: AgentId;
  title: string;
  createdAt: string;
  updatedAt: string;
  status: 'running' | 'done' | 'error';
  messages: AgentMessage[];
  params?: Record<string, string>;
  caseName?: string;
  caseId?: string;
  attachments?: AgentAttachment[];
}

const COMMON_LAW_PROMPT = `你是 SLP 中的专业 Agent，运行在 SLP Agent Runtime 中。
约束：
1. 只依据任务上下文、用户提供的材料、工具返回的可用来源和可核实的法律依据作答，不编造法条、案号或事实。
2. 每个结论都要说明依据来源；引用来源时在对应结论、正文或表格中使用 [S1]、[S2] 形式标注，并写入 used_sources；无法确认时明确列出待核实事项。
3. 输出由 SLP 结构化契约约束：填写 title、summary、conclusions（3-5 条核心结论）、sections（标题简洁明确）、tables、timeline、used_sources、next_actions、unresolved_questions、confidence 等字段；涉及合同审查或风险等级判断时填写 overall_risk，合同审查还必须填写 contract_risks。
4. 所有文本字段使用纯文本中文，不得使用 Markdown 标记（#、**、\`\`\`、表格管道符等）。
5. 多对象对比、金额/期限/责任/证据清单优先用 tables；事件经过或时间顺序用 timeline；没有合适内容时保持空数组，不凑字段。
6. 不得声称已执行 shell 命令或已写入文件；需要生成文件时在 next_actions 中说明应在对应模块完成。`;

export const AGENTS: Record<AgentId, AgentDefinition> = {
  'smart-search': {
    id: 'smart-search',
    view: 'search',
    name: '智能检索',
    description: '自动判断法规或案例来源，统一完成检索并整理可回溯结果。',
    icon: <IconSearch size={17} />,
    permission: 'read',
    systemPrompt: `${COMMON_LAW_PROMPT}\n你负责智能检索：conclusions 给出 3-5 条检索核心结论并标注 [S#]；sections 按「检索策略与范围 / 核心检索结果 / 适用与差异说明」组织；法规与案例并列时使用 tables 对比来源类型、名称/案号、核心规则或裁判要旨、与问题关联和引用；涉及事件顺序时使用 timeline。`,
    params: [
      {
        key: 'scope',
        label: '检索范围',
        type: 'select',
        options: ['自动判断', '仅法规', '仅案例'],
      },
      {
        key: 'keyword',
        label: '检索问题',
        type: 'textarea',
        placeholder: '例如：违法解除劳动合同的赔偿标准',
        full: true,
      },
    ],
  },
  'law-search': {
    id: 'law-search',
    view: 'law-search',
    name: '法规检索',
    description: '检索法律、行政法规与司法解释，形成带条文定位的依据清单。',
    icon: <IconFile size={17} />,
    permission: 'read',
    systemPrompt: `${COMMON_LAW_PROMPT}\n你负责法规检索：conclusions 概括 3-5 条核心法律结论并标注 [S#]；sections 按「检索结论 / 法律依据 / 适用说明 / 待核实事项」组织，优先现行有效规范，标明法律名称、文号、条文与效力状态；命中多条法规时用 tables 输出法规/条款/核心规则/适用说明/效力状态/来源；涉及规范施行或修订节点时可用 timeline。`,
    params: [
      {
        key: 'scope',
        label: '法规范围',
        type: 'select',
        options: [
          '全部法规',
          '法律',
          '行政法规',
          '司法解释',
          '部门规章',
          '地方性法规',
          '行业规范性文件',
          '其他法规',
        ],
      },
      { key: 'effect', label: '效力状态', type: 'select', options: ['现行有效', '全部版本'] },
      {
        key: 'publisher',
        label: '发布主体',
        type: 'select',
        options: PUBLISHER_OPTIONS,
      },
      {
        key: 'publishTime',
        label: '发布时间',
        type: 'year-range',
      },
      {
        key: 'keyword',
        label: '检索问题',
        type: 'textarea',
        placeholder: '例如：试用期解除劳动合同的法定条件',
        full: true,
      },
    ],
  },
  'case-search': {
    id: 'case-search',
    view: 'case-search',
    name: '案例检索',
    description: '检索裁判文书与指导案例，归纳类案裁判观点与裁判理由。',
    icon: <IconBook size={17} />,
    permission: 'read',
    systemPrompt: `${COMMON_LAW_PROMPT}\n你负责案例检索：conclusions 提炼 3-5 条类案裁判规则并标注 [S#]；sections 按「类案裁判要旨 / 裁判理由 / 与本案异同 / 使用建议」组织，区分裁判要旨与个案事实；多个案例对比时用 tables 展示案号/法院年份/争议焦点/裁判观点/与当前问题关联/来源；案件时间节点较多时使用 timeline。`,
    params: [
      { key: 'cause', label: '案由', type: 'text', placeholder: '如：劳动争议' },
      {
        key: 'region',
        label: '所在区域',
        type: 'select',
        options: PROVINCE_OPTIONS,
      },
      {
        key: 'court',
        label: '法院层级',
        type: 'select',
        options: ['全部法院', '最高人民法院', '高级人民法院', '中级人民法院', '基层人民法院'],
      },
      { key: 'year', label: '裁判年份', type: 'year-range' },
      {
        key: 'keyword',
        label: '检索关键词',
        type: 'textarea',
        placeholder: '例如：竞业限制 违约金过高',
        full: true,
      },
    ],
  },
  draft: {
    id: 'draft',
    view: 'litigation',
    name: '文件起草',
    description: '按文件类型、写作风格与案件事实生成法律文件初稿。',
    icon: <IconPen size={17} />,
    permission: 'confirm',
    systemPrompt: `${COMMON_LAW_PROMPT}\n你负责文件起草：conclusions 列出 3-5 条起草要点、核心请求与待确认事实；sections 按文书结构分节输出标题与正文（如当事人信息、请求事项、事实与理由、证据目录、落款等）；金额/请求/证据清单用 tables，事实时间顺序用 timeline；缺失信息写入 unresolved_questions，导出 Word 或人工复核写入 next_actions。`,
    params: [
      {
        key: 'fileType',
        label: '文件类型',
        type: 'select',
        options: [
          '起诉状',
          '答辩状',
          '代理词',
          '质证意见',
          '律师函',
          '法律建议书',
          '法律意见书',
          '合同文件',
          '工作报告',
          '其他文件',
        ],
      },
      {
        key: 'fileFormat',
        label: '文件格式',
        type: 'select',
        options: ['Word', 'PDF', 'TXT', 'MD', 'PNG', 'HTML'],
      },
      { key: 'style', label: '写作风格', type: 'select', options: ['标准', '简洁', '详尽'] },
      {
        key: 'template',
        label: '文件模板',
        type: 'select',
        options: ['不使用模板'],
        dynamic: 'templates',
      },
      {
        key: 'requirements',
        label: '写作要求',
        type: 'textarea',
        placeholder: '例如：重点写解除事实、赔偿请求与证据目录',
        full: true,
      },
    ],
  },
  revision: {
    id: 'revision',
    view: 'contract',
    name: '文件修改',
    description: '审查合同或法律文件风险，按审查规则输出修改建议与修订稿。',
    icon: <IconFile size={17} />,
    permission: 'confirm',
    systemPrompt: `${COMMON_LAW_PROMPT}\n你负责文件修改与合同审查：先给出 conclusions 核心结论（来源用 [S#] 标注）与 overall_risk 总体风险（高危/中等/提示），再用 contract_risks 专用表格逐条列出条款位置、原文要点、风险等级、风险说明、修改建议、建议条款文本与依据（basis 使用 S# 或待核实），其他对比内容可放入 tables；涉及履行或期限节点时可用 timeline；并在 next_actions 给出落地步骤。`,
    params: [
      {
        key: 'fileType',
        label: '文件类型',
        type: 'select',
        options: [
          '合同',
          '律师函',
          '起诉状',
          '申请书',
          '答辩状',
          '质证意见',
          '法律意见书',
          '法律建议书',
          '律师工作报告',
          '其他类型文件',
        ],
      },
      {
        key: 'output',
        label: '输出方式',
        type: 'select',
        options: ['清洁稿', '修订稿', '修订意见', '清洁稿+修订稿', '修订稿+修订意见'],
      },
      {
        key: 'focus',
        label: '审查重点',
        type: 'textarea',
        placeholder: '例如：违约责任、解除条件、争议解决',
        full: true,
      },
    ],
  },
  analysis: {
    id: 'analysis',
    view: 'research',
    name: '材料分析',
    description: '围绕争议焦点、证据与法律适用分析案件材料，形成可回溯结论。',
    icon: <IconBookOpen size={17} />,
    permission: 'read',
    systemPrompt: `${COMMON_LAW_PROMPT}\n你负责材料分析：conclusions 总结 3-5 条核心分析结论，区分已证实事实与待证事实；sections 按「已证实事实 / 争议事实 / 证据评估 / 法律适用」组织；证据与事实对照用 tables（主张或待证事实/对应材料或证据/证明目的/证明力或缺口/来源）；材料时间顺序用 timeline；涉及风险等级时填写 overall_risk；证据不足项写入 unresolved_questions。`,
    params: [
      {
        key: 'dimension',
        label: '分析维度',
        type: 'select',
        options: ['全面分析', '争议焦点', '证据评估', '法律适用', '风险提示'],
      },
      { key: 'depth', label: '分析深度', type: 'select', options: ['标准', '快速', '深入'] },
      {
        key: 'focus',
        label: '分析要求',
        type: 'textarea',
        placeholder: '例如：重点分析证据链是否完整、违约金是否过高',
        full: true,
      },
    ],
  },
  consult: {
    id: 'consult',
    view: 'consultations',
    name: '法律咨询',
    description: '记录咨询问题与背景，形成初步法律分析并判断是否转为案件。',
    icon: <IconUsers size={17} />,
    permission: 'read',
    systemPrompt: `${COMMON_LAW_PROMPT}\n你负责法律咨询：conclusions 给出 3-5 条初步咨询结论与可执行建议并标注 [S#]；sections 按「事实与诉求 / 初步法律分析 / 风险提示 / 下一步建议」组织；方案或路径对比用 tables，关键时间节点或期限用 timeline，存在明确风险时填写 overall_risk（高危/中等/提示）；明确说明不替代正式法律意见，材料不足写入 unresolved_questions。`,
    params: [
      {
        key: 'business',
        label: '业务领域',
        type: 'select',
        options: ['合同纠纷', '侵权纠纷', '劳动争议', '公司治理', '商事交易', '其他业务'],
        full: true,
      },
      {
        key: 'type',
        label: '咨询类型',
        type: 'select',
        options: ['口头咨询', '书面咨询'],
      },
      { key: 'urgency', label: '紧急程度', type: 'select', options: ['普通', '加急'] },
      {
        key: 'question',
        label: '咨询问题',
        type: 'textarea',
        placeholder: '例如：员工拒签劳动合同应如何处理？',
        full: true,
      },
    ],
  },
};

export const AGENT_BY_VIEW: Record<string, AgentId> = {
  search: 'smart-search',
  'law-search': 'law-search',
  'case-search': 'case-search',
  litigation: 'draft',
  contract: 'revision',
  research: 'analysis',
  consultations: 'consult',
};

export const QUICK_ACTION_AGENT: Record<string, AgentId> = {
  consult: 'consult',
  'law-search': 'law-search',
  'case-search': 'case-search',
  draft: 'draft',
  revise: 'revision',
  analysis: 'analysis',
};

export function defaultAgentConfig(agent: AgentDefinition): AgentConfig {
  return {
    mode: 'local',
    model: '',
    permission: agent.permission,
    systemPrompt: agent.systemPrompt,
    mcpServers: [],
    skills: [],
    knowledge: 'case',
  };
}

const CONFIG_KEY = 'slp-agent-configs';
const TASK_KEY = 'slp-agent-tasks';
const TASK_TITLE_MAX_LENGTH = 28;
let hydration: Promise<void> | null = null;

export function formatTaskDate(value?: string | Date): string {
  const date = value instanceof Date ? value : value ? new Date(value) : new Date();
  const valid = Number.isFinite(date.getTime()) ? date : new Date();
  return `${valid.getFullYear()}${String(valid.getMonth() + 1).padStart(2, '0')}${String(
    valid.getDate(),
  ).padStart(2, '0')}`;
}

function cleanTaskTitleSource(content: string): string {
  const lines = content
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  const kept: string[] = [];
  for (const line of lines) {
    if (
      /^(请执行「|关联案件：|预设参数：|Agent：|运行方式权限：|知识库：|启用的 MCP：|启用的 Skills：)/.test(
        line,
      )
    ) {
      continue;
    }
    if (line.startsWith('补充要求：')) {
      const value = line.slice('补充要求：'.length).trim();
      if (value) kept.push(value);
      continue;
    }
    kept.push(line);
  }
  return kept.join(' ') || content;
}

export function summarizeTaskName(content: string, fallback = 'Agent任务'): string {
  let text = (content || '').replace(/^\d{8}_/, '').trim();
  text = cleanTaskTitleSource(text);
  text = text
    .replace(/[`#*_>~]+/g, ' ')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  text = text.replace(/^(请帮我|请帮忙|请|帮我)\s*/u, '').trim();
  text = text.replace(/^[「『【\[（(]+|[」』】\]）)]+$/g, '').trim();
  text = text.replace(/[，。；;、!?！？.]+$/g, '').trim();
  if (!text) text = fallback;
  const chars = Array.from(text);
  return chars.length > TASK_TITLE_MAX_LENGTH
    ? chars.slice(0, TASK_TITLE_MAX_LENGTH).join('')
    : text;
}

export function buildAgentTaskTitle(
  source: string | undefined,
  createdAt?: string | Date,
  agent?: AgentDefinition,
): string {
  let content = (source || '').trim();
  if (agent && content.startsWith('请执行「')) {
    content = cleanAgentQuestionDisplay(agent, content);
  }
  const fallback = agent ? `${agent.name}任务` : 'Agent任务';
  const name = summarizeTaskName(content || fallback, fallback);
  return `${formatTaskDate(createdAt)}_${name}`;
}

export function normalizeAgentTaskTitle(task: AgentTaskRecord): AgentTaskRecord {
  const agent = AGENTS[task.agentId as AgentId];
  const firstUserMessage = task.messages?.find(message => message.role === 'user');
  const source = firstUserMessage?.content || task.title;
  const date = task.createdAt || task.updatedAt;
  const title = buildAgentTaskTitle(source, date, agent);
  return title === task.title ? task : { ...task, title };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * 首次进入助手页时把后端配置/任务合并到本地缓存，并把仅存在于本地的
 * 旧数据迁移到后端。后端不可用时保持 localStorage 离线模式。
 */
export function hydrateAgentWorkspace(force = false): Promise<void> {
  if (hydration && !force) return hydration;
  hydration = (async () => {
    const localConfigs = readJson<Record<string, Partial<AgentConfig>>>(CONFIG_KEY, {});
    const localTasks = readJson<AgentTaskRecord[]>(TASK_KEY, []);
    try {
      const remote = await api.getAgentWorkspace();
      const remoteConfigs = remote.configs ?? {};
      const mergedConfigs: Record<string, Partial<AgentConfig>> = { ...localConfigs };
      for (const [agentId, config] of Object.entries(remoteConfigs)) {
        mergedConfigs[agentId] = { ...(mergedConfigs[agentId] ?? {}), ...config };
      }
      localStorage.setItem(CONFIG_KEY, JSON.stringify(mergedConfigs));

      const remoteIds = new Set(remote.tasks.map(task => task.id));
      const rawMergedTasks = [
        ...remote.tasks,
        ...localTasks.filter(task => !remoteIds.has(task.id)),
      ].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
      const mergedTasks = rawMergedTasks.map(normalizeAgentTaskTitle);
      localStorage.setItem(TASK_KEY, JSON.stringify(mergedTasks.slice(0, 100)));

      const missingConfigs = Object.entries(localConfigs).filter(
        ([agentId]) => !(agentId in remoteConfigs),
      );
      const missingTasks = localTasks
        .filter(task => !remoteIds.has(task.id))
        .map(task => mergedTasks.find(item => item.id === task.id) ?? normalizeAgentTaskTitle(task));
      const renamedRemoteTasks = mergedTasks.filter(
        (task, index) =>
          remoteIds.has(task.id) && task.title !== rawMergedTasks[index]?.title,
      );
      await Promise.allSettled([
        ...missingConfigs.map(([agentId, config]) => {
          const definition = AGENTS[agentId as AgentId];
          if (!definition) return Promise.resolve();
          return api.saveAgentWorkspaceConfig(agentId, {
            ...defaultAgentConfig(definition),
            ...config,
          });
        }),
        ...missingTasks.map(task => api.saveAgentWorkspaceTask(task)),
        ...renamedRemoteTasks.map(task => api.saveAgentWorkspaceTask(task)),
      ]);
    } catch {
      // 后端不可用时继续使用 localStorage，不阻塞助手页
    }
    window.dispatchEvent(new CustomEvent('slp-agent-tasks-changed'));
  })();
  return hydration;
}

export function loadAgentConfig(agent: AgentDefinition): AgentConfig {
  const all = readJson<Record<string, Partial<AgentConfig>>>(CONFIG_KEY, {});
  return { ...defaultAgentConfig(agent), ...(all[agent.id] ?? {}) };
}

export function saveAgentConfig(agent: AgentDefinition, config: AgentConfig): void {
  const all = readJson<Record<string, AgentConfig>>(CONFIG_KEY, {});
  all[agent.id] = config;
  localStorage.setItem(CONFIG_KEY, JSON.stringify(all));
  void api.saveAgentWorkspaceConfig(agent.id, config).catch(() => undefined);
}

export function loadAgentTasks(agentId?: AgentId): AgentTaskRecord[] {
  const all = readJson<AgentTaskRecord[]>(TASK_KEY, []);
  const normalized = all.map(normalizeAgentTaskTitle);
  if (normalized.some((task, index) => task !== all[index])) {
    localStorage.setItem(TASK_KEY, JSON.stringify(normalized));
  }
  return normalized
    .filter(task => (agentId ? task.agentId === agentId : true))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export function saveAgentTask(task: AgentTaskRecord): void {
  const normalized = normalizeAgentTaskTitle(task);
  const all = readJson<AgentTaskRecord[]>(TASK_KEY, []);
  const next = [normalized, ...all.filter(item => item.id !== normalized.id)].slice(0, 100);
  localStorage.setItem(TASK_KEY, JSON.stringify(next));
  void api.saveAgentWorkspaceTask(normalized).catch(() => undefined);
  window.dispatchEvent(new CustomEvent('slp-agent-tasks-changed'));
}

export function deleteAgentTask(taskId: string): void {
  const all = readJson<AgentTaskRecord[]>(TASK_KEY, []);
  localStorage.setItem(TASK_KEY, JSON.stringify(all.filter(item => item.id !== taskId)));
  void api.deleteAgentWorkspaceTask(taskId).catch(() => undefined);
  window.dispatchEvent(new CustomEvent('slp-agent-tasks-changed'));
}

export function buildAgentQuestion(
  agent: AgentDefinition,
  params: Record<string, string>,
  caseName?: string,
): string {
  const lines = [`请执行「${agent.name}」Agent 任务。`];
  if (caseName) lines.push(`关联案件：${caseName}`);
  for (const field of agent.params) {
    if (field.type === 'year-range') {
      const time = (params[field.key] ?? '').trim();
      const start = (params[`${field.key}Start`] ?? '').trim();
      const end = (params[`${field.key}End`] ?? '').trim();
      const range = start || end ? `${start || '不限'}-${end || '不限'}` : '';
      if (time || range) {
        lines.push(
          `${field.label}：${time || '不限年份'}${range ? `；时间区间：${range}` : ''}`,
        );
      }
      continue;
    }
    const value = (params[field.key] ?? '').trim();
    if (value) lines.push(`${field.label}：${value}`);
  }
  return lines.join('\n');
}

/** 会话气泡只展示用户输入的文字内容，不展示参数设置与任务模板。 */
export function buildAgentDisplayQuestion(
  agent: AgentDefinition,
  params: Record<string, string>,
  extra?: string,
): string {
  const parts: string[] = [];
  for (const field of agent.params) {
    if (field.type !== 'text' && field.type !== 'textarea') continue;
    const value = (params[field.key] ?? '').trim();
    if (value) parts.push(value);
  }
  const tail = (extra ?? '').trim();
  if (tail) parts.push(tail);
  return parts.join('\n') || `${agent.name}任务`;
}

/** 清理旧历史任务中保存的完整任务模板，仅保留用户输入内容。 */
export function cleanAgentQuestionDisplay(agent: AgentDefinition, content: string): string {
  if (!content.trimStart().startsWith('请执行「')) return content;
  const visible: string[] = [];
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    if (
      line.startsWith('请执行「') ||
      line.startsWith('关联案件：') ||
      line.startsWith('预设参数：') ||
      line.startsWith('Agent：') ||
      line.startsWith('运行方式权限：') ||
      line.startsWith('知识库：') ||
      line.startsWith('启用的 MCP：') ||
      line.startsWith('启用的 Skills：')
    ) {
      continue;
    }
    if (line.startsWith('补充要求：')) {
      const value = line.slice('补充要求：'.length).trim();
      if (value) visible.push(value);
      continue;
    }
    let matched = false;
    for (const field of agent.params) {
      const prefix = `${field.label}：`;
      if (!line.startsWith(prefix)) continue;
      matched = true;
      if (field.type === 'text' || field.type === 'textarea') {
        const value = line.slice(prefix.length).trim();
        if (value) visible.push(value);
      }
      break;
    }
    if (!matched) visible.push(line);
  }
  return visible.join('\n') || content;
}

export function agentContext(
  agent: AgentDefinition,
  config: AgentConfig,
  params: Record<string, string>,
  caseName?: string,
): string {
  const permissionLabels: Record<AgentPermission, string> = {
    read: '只读',
    confirm: '写入前确认',
    write: '可写入',
  };
  const knowledgeLabels: Record<AgentKnowledge, string> = {
    none: '不使用知识库',
    case: '仅本案材料',
    all: '全部知识库',
  };
  const lines = [
    `Agent：${agent.name}`,
    `运行方式权限：${permissionLabels[config.permission]}`,
    `知识库：${knowledgeLabels[config.knowledge]}`,
    caseName ? `关联案件：${caseName}` : '未关联案件',
  ];
  const paramLines = agent.params
    .map(field => {
      if (field.type === 'year-range') {
        const time = (params[field.key] ?? '').trim();
        const start = (params[`${field.key}Start`] ?? '').trim();
        const end = (params[`${field.key}End`] ?? '').trim();
        if (!time && !start && !end) return '';
        return `${field.label}：${time || '不限年份'}${start || end ? `；时间区间：${start || '不限'}-${end || '不限'}` : ''}`;
      }
      const value = (params[field.key] ?? '').trim();
      return value ? `${field.label}：${value}` : '';
    })
    .filter(Boolean);
  if (paramLines.length) lines.push(`预设参数：\n${paramLines.join('\n')}`);
  if (config.mcpServers.length) lines.push(`启用的 MCP：${config.mcpServers.join('、')}`);
  if (config.skills.length) lines.push(`启用的 Skills：${config.skills.join('、')}`);
  return lines.join('\n');
}
