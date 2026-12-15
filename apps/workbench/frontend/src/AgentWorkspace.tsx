/** Agent 工作区：配置 / 预设参数 / 历史任务 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import {
  buildAgentDisplayQuestion,
  buildAgentQuestion,
  deleteAgentTask,
  hydrateAgentWorkspace,
  loadAgentConfig,
  loadAgentTasks,
  saveAgentConfig,
  type AgentAttachment,
  type AgentConfig,
  type AgentDefinition,
  type AgentTaskRecord,
} from './agents';
import type { CaseItem } from './types';
import AgentConfigDialog from './AgentConfigDialog';
import CaseBindDialog from './CaseBindDialog';
import PublishTimeRange from './PublishTimeRange';
import { IconArrowUp, IconFolder, IconGear, IconPaperclip, IconTrash } from './icons';
import './AgentWorkspace.css';

interface Props {
  agent: AgentDefinition;
  cases: CaseItem[];
  selectedCaseId: string | null;
  onOpenChat: (payload: {
    agent: AgentDefinition;
    config: AgentConfig;
    params: Record<string, string>;
    caseName?: string;
    caseId?: string;
    question: string;
    displayQuestion?: string;
    attachments?: AgentAttachment[];
  }) => void;
  onOpenHistory: (task: AgentTaskRecord) => void;
  contextCollapsed?: boolean;
  onExpandContext?: () => void;
}

function defaultParams(agent: AgentDefinition): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of agent.params) {
    values[field.key] = field.options?.[0] ?? (field.type === 'year-range' ? '不限年份' : '');
    if (field.type === 'year-range') {
      values[`${field.key}Start`] = '';
      values[`${field.key}End`] = '';
    }
  }
  return values;
}

export default function AgentWorkspace({
  agent,
  cases,
  selectedCaseId,
  onOpenChat,
  onOpenHistory,
  contextCollapsed = false,
  onExpandContext,
}: Props) {
  const [config, setConfig] = useState<AgentConfig>(() => loadAgentConfig(agent));
  const [params, setParams] = useState<Record<string, string>>(() => defaultParams(agent));
  const [caseId, setCaseId] = useState(selectedCaseId ?? '');
  const [models, setModels] = useState<string[]>([]);
  const [mcpNames, setMcpNames] = useState<string[]>([]);
  const [skillNames, setSkillNames] = useState<string[]>([]);
  const [templateNames, setTemplateNames] = useState<string[]>([]);
  const [tasks, setTasks] = useState<AgentTaskRecord[]>(() => loadAgentTasks(agent.id));
  const [configOpen, setConfigOpen] = useState(false);
  const [caseBindOpen, setCaseBindOpen] = useState(false);
  const [extra, setExtra] = useState('');
  const [notice, setNotice] = useState('');
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const hydrated = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeCases = useMemo(() => cases.filter(item => !item.archived_at), [cases]);
  const selectedCase = activeCases.find(item => item.id === caseId) ?? null;
  const supportsUpload = agent.id === 'revision' || agent.id === 'analysis';

  useEffect(() => {
    hydrated.current = false;
    setConfig(loadAgentConfig(agent));
    setParams(defaultParams(agent));
    setCaseId(selectedCaseId ?? '');
    setAttachments([]);
    setUploadError('');
    let active = true;
    void hydrateAgentWorkspace().then(() => {
      if (!active) return;
      hydrated.current = true;
      setConfig(loadAgentConfig(agent));
      setTasks(loadAgentTasks(agent.id));
    });
    return () => {
      active = false;
    };
  }, [agent, selectedCaseId]);

  useEffect(() => {
    if (!hydrated.current) return;
    saveAgentConfig(agent, config);
  }, [agent, config]);

  useEffect(() => {
    api
      .getHelpModels(config.mode)
      .then(result => setModels(result.models))
      .catch(() => setModels([]));
  }, [config.mode]);

  useEffect(() => {
    api
      .getMcpServers()
      .then(result => setMcpNames(result.servers.map(server => server.name)))
      .catch(() => setMcpNames([]));
    api
      .getAgentSkills()
      .then(result => setSkillNames(result.skills.map(skill => skill.name)))
      .catch(() => setSkillNames([]));
    api
      .listDocumentTemplates()
      .then(result => setTemplateNames(result.items.map(item => item.name)))
      .catch(() => setTemplateNames([]));
  }, []);

  useEffect(() => {
    const refresh = () => setTasks(loadAgentTasks(agent.id));
    window.addEventListener('slp-agent-tasks-changed', refresh);
    return () => window.removeEventListener('slp-agent-tasks-changed', refresh);
  }, [agent.id]);

  function updateParam(key: string, value: string) {
    setParams(current => ({ ...current, [key]: value }));
  }

  async function handleUpload(file: File | undefined) {
    if (!file) return;
    if (attachments.length >= 5) {
      setUploadError('最多上传 5 个文件');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('单个文件不能超过 10MB');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const result = await api.uploadHelpAttachment(file);
      setAttachments(current => {
        if (current.some(item => item.name === result.name && item.size === result.size)) {
          return current;
        }
        return [...current, { name: result.name, text: result.text, size: result.size }];
      });
    } catch (cause) {
      setUploadError(cause instanceof Error ? cause.message : '文件上传失败');
    } finally {
      setUploading(false);
    }
  }

  function run() {
    const base = buildAgentQuestion(agent, params, selectedCase?.name);
    const question = extra.trim() ? `${base}\n补充要求：${extra.trim()}` : base;
    onOpenChat({
      agent,
      config,
      params,
      caseName: selectedCase?.name,
      caseId: selectedCase?.id,
      question,
      displayQuestion: buildAgentDisplayQuestion(agent, params, extra),
      attachments: supportsUpload ? attachments : undefined,
    });
  }

  return (
    <section className="agent-workspace" aria-label={agent.name}>
      <section className="agent-card agent-main-card">
        <header className="agent-workspace-head">
          <span className="agent-workspace-icon">{agent.icon}</span>
          <div>
            <span className="eyebrow">SLP AGENT</span>
            <h2>{agent.name}</h2>
            <p>{agent.description}</p>
          </div>
          {notice && <span className="agent-save-hint">{notice}</span>}
          <div className="agent-head-actions">
            <button
              className="agent-case-bind"
              type="button"
              onClick={() => setCaseBindOpen(true)}
              title={selectedCase ? `当前：${selectedCase.name}` : '当前：不关联案件'}
            >
              <IconFolder size={13} />
              <span>关联案件</span>
            </button>
            {contextCollapsed && onExpandContext && (
              <button
                className="agent-context-btn"
                type="button"
                onClick={onExpandContext}
                aria-label="展开上下文栏"
              >
                展开上下文
              </button>
            )}
            <button className="agent-settings-btn" type="button" onClick={() => setConfigOpen(true)}>
              <IconGear size={14} />
              参数设置
            </button>
          </div>
        </header>

        <div className="agent-param-grid">
          {agent.params.map(field =>
            field.type === 'year-range' ? (
              <div key={field.key} className="agent-param-range">
                <PublishTimeRange
                  label={field.label}
                  time={params[field.key] ?? ''}
                  start={params[`${field.key}Start`] ?? ''}
                  end={params[`${field.key}End`] ?? ''}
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
              <label
                key={field.key}
                className={field.full || field.type === 'textarea' ? 'full' : ''}
              >
                {field.label}
                {field.type === 'select' ? (
                  <select
                    value={params[field.key] ?? ''}
                    onChange={event => updateParam(field.key, event.target.value)}
                  >
                    {(field.dynamic === 'templates'
                      ? ['不使用模板', ...templateNames]
                      : field.options ?? []
                    ).map(option => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                ) : field.type === 'textarea' ? (
                  <textarea
                    rows={3}
                    value={params[field.key] ?? ''}
                    onChange={event => updateParam(field.key, event.target.value)}
                    placeholder={field.placeholder}
                  />
                ) : (
                  <input
                    value={params[field.key] ?? ''}
                    onChange={event => updateParam(field.key, event.target.value)}
                    placeholder={field.placeholder}
                  />
                )}
              </label>
            ),
          )}
          {supportsUpload && (
            <div className="agent-param full agent-upload-field">
              <span className="agent-upload-label">上传文件</span>
              <div className="agent-upload-row">
                <button
                  className="button secondary agent-upload-btn"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? <span className="agent-upload-spinner" /> : <IconPaperclip size={15} />}
                  {uploading ? '上传解析中…' : '选择文件'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.markdown,.csv,.json"
                  hidden
                  onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    void handleUpload(file);
                  }}
                />
                <span className="agent-upload-hint">支持 PDF / DOCX / TXT / MD，单文件不超过 10MB</span>
              </div>
              {attachments.length > 0 && (
                <div className="agent-upload-list">
                  {attachments.map(item => (
                    <span key={`${item.name}-${item.size}`}>
                      {item.name} · {item.size < 1024 ? `${item.size} B` : `${(item.size / 1024).toFixed(1)} KB`}
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments(current =>
                            current.filter(entry => !(entry.name === item.name && entry.size === item.size)),
                          )
                        }
                        aria-label={`移除上传文件 ${item.name}`}
                        title="移除文件"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {uploadError && <span className="agent-upload-error">{uploadError}</span>}
            </div>
          )}
        </div>

        <div className="agent-composer">
          <textarea
            rows={1}
            value={extra}
            onChange={event => setExtra(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                run();
              }
            }}
            placeholder="补充任务要求，按 Enter 执行…"
            aria-label="补充任务要求"
          />
          <button
            className="agent-composer-send"
            type="button"
            onClick={run}
            aria-label="执行 Agent 任务"
            title="执行 Agent 任务"
          >
            <IconArrowUp size={16} />
          </button>
        </div>
      </section>

      <section className="agent-card" aria-labelledby="agent-history-title">
        <div className="agent-card-head">
          <div>
            <h3 id="agent-history-title">历史任务</h3>
            <p>点击历史任务可继续查看或追加问答。</p>
          </div>
          <span className="agent-save-hint">{tasks.length} 条</span>
        </div>
        {tasks.length === 0 ? (
          <div className="agent-empty">暂无历史任务；执行一次 Agent 任务后会记录在这里。</div>
        ) : (
          <ul className="agent-history-list">
            {tasks.map(task => (
              <li key={task.id}>
                <button type="button" className="agent-history-item" onClick={() => onOpenHistory(task)}>
                  <span className={`agent-task-status ${task.status}`} />
                  <span className="agent-history-main">
                    <strong>{task.title}</strong>
                    <small>
                      {new Intl.DateTimeFormat('zh-CN', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      }).format(new Date(task.updatedAt))}
                      · {task.messages.length} 条消息
                    </small>
                  </span>
                  <span className="agent-history-open">继续 →</span>
                </button>
                <button
                  type="button"
                  className="agent-history-delete"
                  onClick={() => deleteAgentTask(task.id)}
                  aria-label={`删除历史任务 ${task.title}`}
                  title="删除历史任务"
                >
                  <IconTrash size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {caseBindOpen && (
        <CaseBindDialog
          cases={cases}
          value={caseId}
          onSave={setCaseId}
          onClose={() => setCaseBindOpen(false)}
        />
      )}

      {configOpen && (
        <AgentConfigDialog
          agent={agent}
          config={config}
          models={models}
          mcpNames={mcpNames}
          skillNames={skillNames}
          onSave={next => {
            setConfig(next);
            saveAgentConfig(agent, next);
            setNotice('参数已保存');
            window.setTimeout(() => setNotice(''), 1600);
          }}
          onClose={() => setConfigOpen(false)}
        />
      )}
    </section>
  );
}
