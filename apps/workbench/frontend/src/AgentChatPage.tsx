/** Agent 专属问答页：多轮任务执行、附件与历史续聊 */

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from './api';
import {
  agentContext,
  saveAgentTask,
  type AgentConfig,
  type AgentDefinition,
  type AgentMessage,
  type AgentTaskRecord,
} from './agents';
import { IconArrowUp, IconPaperclip } from './icons';
import './AgentChatPage.css';

export interface AgentChatSession {
  id: string;
  agent: AgentDefinition;
  config: AgentConfig;
  params: Record<string, string>;
  caseName?: string;
  messages: AgentMessage[];
  initialQuestion?: string;
  title?: string;
  createdAt?: string;
  returnView: string;
}

interface Props {
  session: AgentChatSession;
  onBack: () => void;
}

interface Attachment {
  name: string;
  text: string;
  size: number;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function describeError(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export default function AgentChatPage({ session, onBack }: Props) {
  const [messages, setMessages] = useState<AgentMessage[]>(session.messages);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const started = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const createdAt = session.createdAt ?? new Date().toISOString();
  const title =
    session.title ||
    session.messages.find(message => message.role === 'user')?.content.split('\n')[0] ||
    `${session.agent.name}任务`;
  const lastError = messages.some(message => message.error);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (started.current || !session.initialQuestion || session.messages.length > 0) return;
    started.current = true;
    void sendMessage(session.initialQuestion, []);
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
  ]);

  async function sendMessage(question: string, prior: AgentMessage[]) {
    const trimmed = question.trim();
    if (!trimmed || sending) return;
    const history = prior.map(message => ({ role: message.role, content: message.content }));
    setMessages([...prior, { role: 'user', content: trimmed }, { role: 'assistant', content: '', meta: '思考中…' }]);
    setSending(true);
    setError('');
    try {
      const result = await api.helpChat({
        question: trimmed,
        mode: session.config.mode,
        model: session.config.model || undefined,
        history,
        attachments: attachments.map(item => ({ name: item.name, text: item.text })),
        system_prompt: session.config.systemPrompt,
        context: agentContext(session.agent, session.config, session.params, session.caseName),
        max_tokens: 4096,
      });
      const answer = result.answer || '模型没有返回内容。';
      setMessages(current =>
        current.map(message =>
          message.role === 'assistant' && message.meta === '思考中…'
            ? { role: 'assistant', content: answer, meta: `${result.mode} · ${result.model}` }
            : message,
        ),
      );
    } catch (cause) {
      setMessages(current =>
        current.map(message =>
          message.role === 'assistant' && message.meta === '思考中…'
            ? { role: 'assistant', content: `执行失败：${describeError(cause)}`, error: true }
            : message,
        ),
      );
    } finally {
      setSending(false);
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

      <div className="agent-chat-scroll">
        {messages.length === 0 && (
          <div className="agent-chat-empty">
            <strong>Agent 已就绪</strong>
            <span>发送任务要求后，将按当前配置与预设参数执行。</span>
          </div>
        )}
        {messages.map((message, index) => (
          <article
            key={`${message.role}-${index}`}
            className={`agent-chat-message ${message.role} ${message.error ? 'error' : ''}`}
          >
            <div className="agent-chat-bubble">{message.content || '…'}</div>
            {message.meta && <small>{message.meta}</small>}
          </article>
        ))}
        <div ref={endRef} />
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
