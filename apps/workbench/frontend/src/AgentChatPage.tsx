/** Agent 专属问答页：多轮任务执行、附件与历史续聊 */

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from './api';
import AgentExecutionTrace from './AgentExecutionTrace';
import StructuredAgentResult from './StructuredAgentResult';
import {
  agentContext,
  buildAgentTaskTitle,
  cleanAgentQuestionDisplay,
  saveAgentTask,
  type AgentAttachment,
  type AgentConfig,
  type AgentDefinition,
  type AgentMessage,
  type AgentTaskRecord,
} from './agents';
import { IconArrowUp, IconPaperclip } from './icons';
import { buildStructuredOutline, type StructuredOutlineItem } from './structuredOutline';
import type { WorkspaceAgentStructuredResult } from './types';
import './AgentChatPage.css';

export interface AgentChatSession {
  id: string;
  agent: AgentDefinition;
  config: AgentConfig;
  params: Record<string, string>;
  caseName?: string;
  caseId?: string;
  messages: AgentMessage[];
  initialQuestion?: string;
  initialDisplayQuestion?: string;
  initialAttachments?: AgentAttachment[];
  title?: string;
  createdAt?: string;
  returnView: string;
}

interface Props {
  session: AgentChatSession;
  onBack: () => void;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function describeError(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

function outlineTopicTitle(content: string, index: number): string {
  const firstLine =
    content
      .split('\n')
      .map(line => line.trim())
      .find(Boolean) || `会话 ${index + 1}`;
  return firstLine.length > 46 ? `${firstLine.slice(0, 46)}…` : firstLine;
}

function extractStructuredResult(
  raw: Record<string, unknown> | null | undefined,
): WorkspaceAgentStructuredResult | undefined {
  if (!raw || typeof raw.title !== 'string' || typeof raw.summary !== 'string') return undefined;
  return raw as unknown as WorkspaceAgentStructuredResult;
}

function historyContent(message: AgentMessage): string {
  if (!message.structured) return message.content;
  const lines = [message.structured.title, message.structured.summary];
  for (const conclusion of message.structured.conclusions || []) {
    lines.push(`核心结论：${conclusion}`);
  }
  if (message.structured.overall_risk) lines.push(`总体风险：${message.structured.overall_risk}`);
  for (const risk of message.structured.contract_risks || []) {
    lines.push(
      `合同风险（${risk.risk_level || '提示'}）${risk.clause}：${risk.risk}；修改建议：${risk.suggestion}`,
    );
  }
  for (const section of message.structured.sections || []) {
    lines.push(section.heading);
    if (section.content) lines.push(section.content);
    for (const point of section.points || []) lines.push(`- ${point}`);
  }
  for (const action of message.structured.next_actions || []) lines.push(`下一步：${action}`);
  for (const item of message.structured.unresolved_questions || []) lines.push(`待核实：${item}`);
  return lines.filter(Boolean).join('\n');
}

export default function AgentChatPage({ session, onBack }: Props) {
  const [messages, setMessages] = useState<AgentMessage[]>(() =>
    session.messages.map(message =>
      message.role === 'user'
        ? { ...message, content: cleanAgentQuestionDisplay(session.agent, message.content) }
        : message,
    ),
  );
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<AgentAttachment[]>(
    session.initialAttachments ?? [],
  );
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [activeOutlineId, setActiveOutlineId] = useState<string | null>(null);
  const started = useRef(false);
  const mounted = useRef(true);
  const endRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const spyLockRef = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const createdAt = session.createdAt ?? new Date().toISOString();
  const titleSource =
    session.messages.find(message => message.role === 'user')?.content ||
    session.initialDisplayQuestion ||
    session.initialQuestion ||
    session.title;
  const title = buildAgentTaskTitle(titleSource, createdAt, session.agent);
  const lastError = messages.some(message => message.error);
  const topicEntries = messages
    .map((message, index) => ({ message, index }))
    .filter(entry => entry.message.role === 'user');
  const multiTopic = topicEntries.length > 1;
  const latestStructuredEntry = messages
    .map((message, index) => ({ message, index }))
    .reverse()
    .find(entry => entry.message.role === 'assistant' && Boolean(entry.message.structured));
  const outlineItems: StructuredOutlineItem[] = multiTopic
    ? topicEntries.map((entry, order) => ({
        id: `agent-topic-${entry.index}`,
        label: outlineTopicTitle(entry.message.content, order),
      }))
    : buildStructuredOutline(
        latestStructuredEntry?.message.structured,
        latestStructuredEntry ? `agent-result-${latestStructuredEntry.index}` : '',
      );
  const outlineIds: string[] = [];
  const seenOutlineIds = new Set<string>();
  for (const item of outlineItems) {
    for (const id of [item.id, ...(item.children || []).map(child => child.id)]) {
      if (seenOutlineIds.has(id)) continue;
      seenOutlineIds.add(id);
      outlineIds.push(id);
    }
  }
  const outlineIdsKey = outlineIds.join('|');

  useEffect(() => {
    const container = scrollRef.current;
    if (!container || !outlineIdsKey) return;
    const ids = outlineIdsKey.split('|');
    let raf = 0;
    const updateActive = () => {
      if (Date.now() < spyLockRef.current) return;
      if (
        container.scrollHeight > container.clientHeight + 4 &&
        container.scrollTop + container.clientHeight >= container.scrollHeight - 6
      ) {
        setActiveOutlineId(prev => (prev === ids[ids.length - 1] ? prev : ids[ids.length - 1]));
        return;
      }
      const containerRect = container.getBoundingClientRect();
      const threshold = containerRect.top + Math.min(120, containerRect.height * 0.25);
      let current = ids[0];
      let matched = false;
      for (const id of ids) {
        const element = document.getElementById(id);
        if (!element || !container.contains(element)) continue;
        const rect = element.getBoundingClientRect();
        if (rect.top <= threshold) {
          current = id;
          matched = true;
        } else if (matched) {
          break;
        }
      }
      setActiveOutlineId(prev => (prev === current ? prev : current));
    };
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        updateActive();
      });
    };
    updateActive();
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [outlineIdsKey]);

  function jumpToOutline(id: string) {
    spyLockRef.current = Date.now() + 700;
    setActiveOutlineId(id);
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const collapsed = document.querySelector<HTMLButtonElement>(
      '.structured-result-toggle[aria-expanded="false"]',
    );
    if (!collapsed) return;
    collapsed.click();
    window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (started.current || !session.initialQuestion || session.messages.length > 0) return;
    started.current = true;
    void sendMessage(session.initialQuestion, [], session.initialDisplayQuestion);
    // 首轮仅自动执行一次
  }, []);

  useEffect(() => {
    if (messages.length === 0) return;
    const task: AgentTaskRecord = {
      id: session.id,
      agentId: session.agent.id,
      title,
      createdAt,
      updatedAt: new Date().toISOString(),
      status: sending ? 'running' : lastError ? 'error' : 'done',
      messages,
      params: session.params,
      caseName: session.caseName,
      caseId: session.caseId,
      attachments,
    };
    saveAgentTask(task);
  }, [
    messages,
    sending,
    lastError,
    session.agent.id,
    session.id,
    title,
    createdAt,
    session.params,
    session.caseName,
    session.caseId,
    attachments,
  ]);

  async function sendMessage(question: string, prior: AgentMessage[], displayQuestion?: string) {
    const trimmed = question.trim();
    if (!trimmed || sending) return;
    const visibleQuestion = (displayQuestion ?? question).trim() || trimmed;
    const history = prior.map(message => ({
      role: message.role,
      content: historyContent(message),
    }));
    const assistantIndex = prior.length + 1;
    setMessages([
      ...prior,
      { role: 'user', content: visibleQuestion },
      { role: 'assistant', content: '', meta: '执行中…', events: [] },
    ]);
    setSending(true);
    setError('');
    const patchAssistant = (patch: Partial<AgentMessage>) => {
      if (!mounted.current) return;
      setMessages(current => {
        const next = [...current];
        const target = next[assistantIndex];
        if (target && target.role === 'assistant') next[assistantIndex] = { ...target, ...patch };
        return next;
      });
    };
    try {
      const started = await api.runWorkspaceAgent({
        agent_id: session.agent.id,
        agent_name: session.agent.name,
        question: trimmed,
        mode: session.config.mode,
        model: session.config.model || undefined,
        history,
        attachments: attachments.map(item => ({ name: item.name, text: item.text })),
        system_prompt: session.config.systemPrompt,
        context: agentContext(session.agent, session.config, session.params, session.caseName),
        case_id: session.caseId,
        case_name: session.caseName,
        params: session.params,
        knowledge: session.config.knowledge,
        skills: session.config.skills,
        mcp_servers: session.config.mcpServers,
        max_tokens: 12000,
      });
      const runId = started.run_id;
      patchAssistant({ runId, meta: '执行中…' });
      let detail = await api.getAgentRun(runId);
      const deadline = Date.now() + 5 * 60 * 1000;
      while (detail.run.status === 'queued' || detail.run.status === 'running') {
        patchAssistant({ meta: `执行中… ${detail.events.length} 个事件`, events: detail.events });
        if (Date.now() > deadline) break;
        await delay(700);
        if (!mounted.current) return;
        detail = await api.getAgentRun(runId);
      }
      const events = detail.events;
      if (detail.run.status === 'completed') {
        const structured = extractStructuredResult(detail.run.result);
        patchAssistant({
          content: structured?.summary || '任务完成',
          meta: `${structured?.actual_model || (session.config.mode === 'local' ? '本地模型' : '云端模型')} · 结构化输出`,
          events,
          structured,
          error: false,
        });
      } else if (detail.run.status === 'failed' || detail.run.status === 'cancelled') {
        patchAssistant({
          content: `执行失败：${detail.run.error || '任务未完成'}`,
          meta: '执行失败',
          events,
          error: true,
        });
      } else {
        patchAssistant({
          content: '任务仍在执行，请稍后重试或查看执行过程。',
          meta: '执行中',
          events,
        });
      }
    } catch (cause) {
      patchAssistant({ content: `执行失败：${describeError(cause)}`, meta: '执行失败', error: true });
    } finally {
      if (mounted.current) setSending(false);
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (sending || !draft.trim()) return;
    const question = draft;
    setDraft('');
    void sendMessage(question, messages);
  }

  function pickFile() {
    fileInputRef.current?.click();
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const result = await api.uploadHelpAttachment(file);
      setAttachments(current => [...current, { name: result.name, text: result.text, size: result.size }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '附件上传失败');
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="agent-chat-page" aria-label={`${session.agent.name}问答`}>
      <header className="agent-chat-head">
        <button className="agent-chat-back" type="button" onClick={onBack}>
          ← 返回
        </button>
        <span className="agent-chat-icon">{session.agent.icon}</span>
        <div className="agent-chat-title">
          <span className="eyebrow">AGENT SESSION</span>
          <h2>{session.agent.name}</h2>
          <p title={title}>{title}</p>
        </div>
        <div className="agent-chat-badges">
          <span>{session.config.mode === 'local' ? '本地模型' : '云端模型'}</span>
          <span>
            {session.config.permission === 'read'
              ? '只读'
              : session.config.permission === 'write'
                ? '可写入'
                : '写入前确认'}
          </span>
          {session.caseName && <span>{session.caseName}</span>}
        </div>
      </header>

      <div
        className={`agent-chat-body ${outlineItems.length > 0 ? 'has-outline' : ''} ${
          outlineOpen ? 'outline-expanded' : ''
        }`}
      >
        {outlineItems.length > 0 && (
          <aside
            className={`structured-toc agent-chat-outline ${outlineOpen ? 'expanded' : ''}`}
            aria-label={multiTopic ? '会话目录' : '结构化输出目录'}
          >
            {!outlineOpen ? (
              <div className="structured-toc-rail">
                {outlineItems.map(item => (
                  <button
                    type="button"
                    className={`structured-toc-line-button ${
                      activeOutlineId === item.id ? 'active' : ''
                    }`}
                    key={item.id}
                    onClick={() => {
                      setOutlineOpen(true);
                      setActiveOutlineId(item.id);
                    }}
                    aria-label={`展开目录：${item.label}`}
                    title={item.label}
                  >
                    <span className="structured-toc-line" aria-hidden="true" />
                  </button>
                ))}
              </div>
            ) : (
              <nav
                className="structured-toc-panel"
                aria-label={multiTopic ? '会话目录树' : '结构化输出目录树'}
              >
                <div className="structured-toc-head">
                  <span>{multiTopic ? '会话目录' : '目录'}</span>
                  <button
                    type="button"
                    className="structured-toc-collapse"
                    onClick={() => setOutlineOpen(false)}
                    aria-label="收起目录"
                    title="收起目录"
                  >
                    ‹
                  </button>
                </div>
                <ul className="structured-toc-tree">
                  {outlineItems.map(item => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={`structured-toc-item ${item.children ? 'has-children' : ''} ${
                          activeOutlineId === item.id ? 'active' : ''
                        }`}
                        onClick={() => jumpToOutline(item.id)}
                        title={item.label}
                      >
                        {item.label}
                      </button>
                      {item.children && item.children.length > 0 && (
                        <ul className="structured-toc-children">
                          {item.children.map(child => (
                            <li key={child.id}>
                              <button
                                type="button"
                                className={`structured-toc-item child ${
                                  activeOutlineId === child.id ? 'active' : ''
                                }`}
                                onClick={() => jumpToOutline(child.id)}
                                title={child.label}
                              >
                                {child.label}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </aside>
        )}
      <div className="agent-chat-scroll" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="agent-chat-empty">
            <strong>Agent 已就绪</strong>
            <span>发送任务要求后，将按当前配置与预设参数执行。</span>
          </div>
        )}
        {messages.map((message, index) => {
          const runningMessage =
            sending && index === messages.length - 1 && message.role === 'assistant';
          const combined =
            message.role === 'assistant' &&
            Boolean(message.structured || runningMessage || (message.events?.length || 0) > 0);
          return (
            <article
              id={message.role === 'user' ? `agent-topic-${index}` : undefined}
              key={`${message.role}-${index}`}
              className={`agent-chat-message ${message.role} ${message.error ? 'error' : ''} ${combined ? 'has-structured' : ''}`}
            >
              <div className={`agent-chat-bubble ${combined ? 'combined' : ''}`}>
                {combined ? (
                  <>
                    {(message.events?.length || runningMessage) && (
                      <AgentExecutionTrace events={message.events || []} running={runningMessage} />
                    )}
                    {message.structured ? (
                      <StructuredAgentResult
                        result={message.structured}
                        idPrefix={`agent-result-${index}`}
                      />
                    ) : (
                      <div className="agent-chat-running-text">
                        {message.content || (runningMessage ? '正在执行任务并生成结构化结果…' : '…')}
                      </div>
                    )}
                  </>
                ) : (
                  message.content || '…'
                )}
              </div>
              {message.meta && <small>{message.meta}</small>}
            </article>
          );
        })}
        <div ref={endRef} />
      </div>
      </div>

      <form className="agent-chat-composer" onSubmit={submit}>
        {attachments.length > 0 && (
          <div className="agent-chat-attachments">
            {attachments.map(item => (
              <span key={item.name}>
                {item.name} · {formatBytes(item.size)}
                <button
                  type="button"
                  onClick={() =>
                    setAttachments(current => current.filter(entry => entry.name !== item.name))
                  }
                  aria-label={`移除附件 ${item.name}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {error && <div className="agent-chat-error">{error}</div>}
        <div className="agent-chat-input-row">
          <button
            className="agent-chat-attach"
            type="button"
            onClick={pickFile}
            disabled={uploading || sending}
            aria-label="添加附件"
            title="添加附件"
          >
            {uploading ? <span className="agent-chat-spinner" /> : <IconPaperclip size={16} />}
          </button>
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={`向${session.agent.name}描述任务…`}
            disabled={sending}
          />
          <button
            className="agent-chat-send"
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label="发送"
            title="发送"
          >
            {sending ? <span className="agent-chat-spinner light" /> : <IconArrowUp size={16} />}
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          hidden
          accept=".pdf,.docx,.txt,.md,.csv,.json"
          onChange={event => void handleFile(event)}
        />
      </form>
    </section>
  );
}
