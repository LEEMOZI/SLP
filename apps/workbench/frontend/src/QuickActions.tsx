/** 首页常用功能：左侧堆叠文件夹头，右侧为所选功能的参数配置卡片。 */

import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import {
  PROVINCE_OPTIONS,
  PUBLISHER_OPTIONS,
} from './agents';
import type { CaseItem } from './types';
import PublishTimeRange from './PublishTimeRange';
import CaseBindDialog from './CaseBindDialog';
import {
  IconArrowUp,
  IconBook,
  IconFile,
  IconFolder,
  IconList,
  IconPaperclip,
  IconPen,
  IconSearch,
  IconUsers,
} from './icons';
import './QuickActions.css';

export type QuickActionKey =
  | 'consult'
  | 'law-search'
  | 'case-search'
  | 'draft'
  | 'revise'
  | 'analysis';

export type AssociationMode = 'new' | 'existing' | 'none';

export interface AssociationChoice {
  action: QuickActionKey;
  mode: AssociationMode;
  caseId?: string;
  /** 概览页输入的内容，带到目标功能页预填 */
  text: string;
  /** 功能使用前的前置参数 */
  params: Record<string, string>;
}

interface ParamField {
  key: string;
  label: string;
  options?: string[];
  placeholder?: string;
  dynamic?: 'templates';
  full?: boolean;
  type?: 'year-range';
}

interface ActionMeta {
  key: QuickActionKey;
  label: string;
  icon: React.ReactNode;
  description: string;
  inputLabel: string;
  placeholder: string;
  fields: ParamField[];
}

const ACTIONS: ActionMeta[] = [
  {
    key: 'consult',
    label: '法律咨询',
    icon: <IconUsers size={17} />,
    description: '记录客户咨询与事实背景，需要立案时可直接转为案件。',
    inputLabel: '咨询问题',
    placeholder: '例如：员工拒签劳动合同应如何处理？',
    fields: [
      {
        key: 'business',
        label: '业务领域',
        options: ['合同纠纷', '侵权纠纷', '劳动争议', '公司治理', '商事交易', '其他业务'],
        full: true,
      },
      {
        key: 'type',
        label: '咨询类型',
        options: ['口头咨询', '书面咨询'],
      },
      { key: 'urgency', label: '紧急程度', options: ['普通', '加急'] },
    ],
  },
  {
    key: 'law-search',
    label: '法规检索',
    icon: <IconSearch size={17} />,
    description: '检索法律法规、司法解释与规范性文件，形成可引用依据。',
    inputLabel: '检索问题',
    placeholder: '例如：违法解除劳动合同的赔偿标准',
    fields: [
      {
        key: 'scope',
        label: '检索范围',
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
      { key: 'effect', label: '效力状态', options: ['现行有效', '全部版本'] },
      { key: 'publisher', label: '发布主体', options: PUBLISHER_OPTIONS },
      { key: 'publishTime', label: '发布时间', type: 'year-range' },
    ],
  },
  {
    key: 'case-search',
    label: '案例检索',
    icon: <IconBook size={17} />,
    description: '按案由、法院层级与裁判年份检索类案，支持带入案件。',
    inputLabel: '检索关键词',
    placeholder: '例如：竞业限制 违约金',
    fields: [
      { key: 'cause', label: '案由', placeholder: '如：劳动争议' },
      { key: 'region', label: '所在区域', options: PROVINCE_OPTIONS },
      {
        key: 'court',
        label: '法院层级',
        options: ['全部法院', '最高人民法院', '高级人民法院', '中级人民法院', '基层人民法院'],
      },
      { key: 'year', label: '裁判年份', type: 'year-range' },
    ],
  },
  {
    key: 'draft',
    label: '文件起草',
    icon: <IconPen size={17} />,
    description: '按文件类型与写作风格生成初稿，可绑定案件带入事实。',
    inputLabel: '写作要求',
    placeholder: '例如：劳动合同纠纷起诉状，重点写解除事实与赔偿请求',
    fields: [
      {
        key: 'docType',
        label: '文件类型',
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
        options: ['Word', 'PDF', 'TXT', 'MD', 'PNG', 'HTML'],
      },
      { key: 'style', label: '写作风格', options: ['标准', '简洁', '详尽'] },
      {
        key: 'template',
        label: '文件模板',
        options: ['不使用模板'],
        dynamic: 'templates',
      },
    ],
  },
  {
    key: 'revise',
    label: '文件修改',
    icon: <IconFile size={17} />,
    description: '围绕审查重点修改合同或法律文书，输出修订稿或修改意见。',
    inputLabel: '审查重点',
    placeholder: '例如：违约责任、解除条件、争议解决',
    fields: [
      {
        key: 'fileType',
        label: '文件类型',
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
        options: ['清洁稿', '修订稿', '修订意见', '清洁稿+修订稿', '修订稿+修订意见'],
      },
    ],
  },
  {
    key: 'analysis',
    label: '材料分析',
    icon: <IconList size={17} />,
    description: '围绕争议焦点、证据与法律适用形成材料分析摘要。',
    inputLabel: '分析要求',
    placeholder: '例如：重点分析证据链是否完整、违约金是否过高',
    fields: [
      {
        key: 'dimension',
        label: '分析维度',
        options: ['全面分析', '争议焦点', '证据评估', '法律适用', '风险提示'],
      },
      { key: 'depth', label: '分析深度', options: ['标准', '快速', '深入'] },
    ],
  },
];

interface Props {
  cases: CaseItem[];
  selectedCaseId: string | null;
  onConfirm: (choice: AssociationChoice) => void;
}

const EMPTY_INPUTS: Record<QuickActionKey, string> = {
  consult: '',
  'law-search': '',
  'case-search': '',
  draft: '',
  revise: '',
  analysis: '',
};

function defaultParams(): Record<QuickActionKey, Record<string, string>> {
  const result = {} as Record<QuickActionKey, Record<string, string>>;
  for (const action of ACTIONS) {
    const values: Record<string, string> = {};
    for (const field of action.fields) {
      values[field.key] = field.options?.[0] ?? (field.type === 'year-range' ? '不限年份' : '');
      if (field.type === 'year-range') {
        values[`${field.key}Start`] = '';
        values[`${field.key}End`] = '';
      }
    }
    result[action.key] = values;
  }
  return result;
}

export default function QuickActions({ cases, selectedCaseId, onConfirm }: Props) {
  const [activeKey, setActiveKey] = useState<QuickActionKey>('consult');
  const [inputs, setInputs] = useState<Record<QuickActionKey, string>>(EMPTY_INPUTS);
  const [params, setParams] = useState<Record<QuickActionKey, Record<string, string>>>(
    defaultParams,
  );
  const [boundCases, setBoundCases] = useState<Record<QuickActionKey, string>>(
    () =>
      Object.fromEntries(
        ACTIONS.map(action => [action.key, selectedCaseId ?? '']),
      ) as Record<QuickActionKey, string>,
  );
  const [templateNames, setTemplateNames] = useState<string[]>([]);
  const [caseDialogOpen, setCaseDialogOpen] = useState(false);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const active = ACTIONS.find(item => item.key === activeKey) ?? ACTIONS[0];
  const activeCases = cases.filter(item => !item.archived_at);
  const boundCaseId = boundCases[activeKey];
  const boundCase = activeCases.find(item => item.id === boundCaseId) ?? null;

  useEffect(() => {
    setBoundCases(
      Object.fromEntries(
        ACTIONS.map(action => [action.key, selectedCaseId ?? '']),
      ) as Record<QuickActionKey, string>,
    );
  }, [selectedCaseId]);

  useEffect(() => {
    api
      .listDocumentTemplates()
      .then(result => setTemplateNames(result.items.map(item => item.name)))
      .catch(() => setTemplateNames([]));
  }, []);

  function updateParam(key: string, value: string) {
    setParams(current => ({
      ...current,
      [activeKey]: { ...current[activeKey], [key]: value },
    }));
  }

  function addFiles(files: FileList | File[]) {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;
    setAttachments(current => {
      const existing = new Set(current.map(file => `${file.name}:${file.size}`));
      const next = [...current];
      for (const file of incoming) {
        const key = `${file.name}:${file.size}`;
        if (!existing.has(key) && next.length < 6) {
          existing.add(key);
          next.push(file);
        }
      }
      return next;
    });
  }

  function run() {
    const text = inputs[activeKey].trim();
    if (!text) return;
    const attachmentText = attachments.length
      ? `\n附件：${attachments.map(file => file.name).join('、')}`
      : '';
    onConfirm({
      action: activeKey,
      text: `${text}${attachmentText}`,
      params: params[activeKey],
      mode: boundCaseId ? 'existing' : 'none',
      caseId: boundCaseId || undefined,
    });
  }

  return (
    <section className="quick-actions" aria-label="常用功能">
      <div className="quick-actions-head">
        <h3>
          常用功能
          <small>选择左侧功能，配置参数后直接进入对应工作页</small>
        </h3>
      </div>

      <div className="quick-folders">
        <div className="quick-folder-tabs" role="tablist" aria-label="常用功能列表">
          {ACTIONS.map(action => (
            <button
              key={action.key}
              type="button"
              role="tab"
              aria-selected={action.key === activeKey}
              aria-controls="quick-folder-panel"
              className={`quick-folder-tab ${action.key === activeKey ? 'active' : ''}`}
              onClick={() => setActiveKey(action.key)}
            >
              <span className="quick-folder-icon">{action.icon}</span>
              <span className="quick-folder-label">{action.label}</span>
            </button>
          ))}
        </div>

        <div
          className="quick-folder-body"
          id="quick-folder-panel"
          role="tabpanel"
          aria-label={`${active.label}参数配置`}
        >
          <div className="quick-folder-body-head">
            <div className="quick-folder-head-text">
              <div className="quick-folder-name-row">
                <span className="quick-folder-name-icon">{active.icon}</span>
                <h4>{active.label}</h4>
                <p className="quick-folder-description">{active.description}</p>
                <button
                  className="quick-folder-case"
                  type="button"
                  onClick={() => setCaseDialogOpen(true)}
                  title={boundCase ? `当前：${boundCase.name}` : '当前：不关联案件'}
                >
                  <IconFolder size={13} />
                  <span>关联案件</span>
                </button>
              </div>
            </div>
          </div>

          <div className="quick-param-grid">
            {active.fields.map(field =>
              field.type === 'year-range' ? (
                <div key={field.key} className="quick-param-range">
                  <PublishTimeRange
                    label={field.label}
                    time={params[activeKey][field.key] ?? ''}
                    start={params[activeKey][`${field.key}Start`] ?? ''}
                    end={params[activeKey][`${field.key}End`] ?? ''}
                    onChange={(key, value) => {
                      const target =
                        key === 'publishTime'
                          ? field.key
                          : `${field.key}${key === 'publishStart' ? 'Start' : 'End'}`;
                      updateParam(target, value);
                    }}
                  />
                </div>
              ) : (
                <label key={field.key} className={`quick-param ${field.full ? 'full' : ''}`}>
                  <span>{field.label}</span>
                  {field.options ? (
                    <select
                      value={params[activeKey][field.key] ?? field.options[0]}
                      onChange={event => updateParam(field.key, event.target.value)}
                    >
                      {(field.dynamic === 'templates'
                        ? ['不使用模板', ...templateNames]
                        : field.options
                      ).map(option => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={params[activeKey][field.key] ?? ''}
                      onChange={event => updateParam(field.key, event.target.value)}
                      placeholder={field.placeholder}
                    />
                  )}
                </label>
              ),
            )}
          </div>

          <div className="quick-folder-input">
            <span className="quick-param-label">{active.inputLabel}</span>
            <div
              className={`quick-folder-composer ${dragging ? 'dragging' : ''}`}
              onDragEnter={event => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragOver={event => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={event => {
                if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                setDragging(false);
              }}
              onDrop={event => {
                event.preventDefault();
                setDragging(false);
                addFiles(event.dataTransfer.files);
              }}
            >
              <textarea
                className="quick-action-input"
                rows={1}
                value={inputs[activeKey]}
                onChange={event =>
                  setInputs(current => ({ ...current, [activeKey]: event.target.value }))
                }
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    run();
                  }
                }}
                placeholder={active.placeholder}
                aria-label={`${active.label}输入`}
                maxLength={2000}
              />
              <div className="quick-composer-bar">
                <button
                  className="quick-action-attach"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="添加附件"
                  title="添加附件"
                >
                  <IconPaperclip size={15} />
                </button>
                <div className="quick-attachments">
                  {attachments.map(file => (
                    <span key={`${file.name}:${file.size}`} className="quick-attachment-name">
                      {file.name}
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments(current =>
                            current.filter(
                              item => `${item.name}:${item.size}` !== `${file.name}:${file.size}`,
                            ),
                          )
                        }
                        aria-label={`移除附件 ${file.name}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <button
                  className="quick-action-send"
                  type="button"
                  disabled={!inputs[activeKey].trim()}
                  onClick={run}
                  aria-label="执行"
                  title="执行"
                >
                  <IconArrowUp size={16} />
                </button>
              </div>
              {dragging && <span className="quick-drop-hint">松开以添加附件</span>}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              hidden
              multiple
              accept=".pdf,.docx,.txt,.md,.csv,.json"
              onChange={event => {
                addFiles(event.target.files ?? []);
                event.target.value = '';
              }}
            />
          </div>
        </div>
      </div>

      {caseDialogOpen && (
        <CaseBindDialog
          cases={cases}
          value={boundCaseId}
          onSave={caseId =>
            setBoundCases(current => ({ ...current, [activeKey]: caseId }))
          }
          onClose={() => setCaseDialogOpen(false)}
        />
      )}
    </section>
  );
}
