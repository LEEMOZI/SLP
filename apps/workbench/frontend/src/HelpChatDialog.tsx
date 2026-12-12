/** 使用咨询独立会话窗口：多轮问答 + 会话附件 */

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from './api';
import { appendHelpExchange } from './helpHistory';
import { IconArrowUp, IconPaperclip } from './icons';
import './HelpChatDialog.css';

interface Props {
  mode: 'local' | 'remote';
  model: string;
  initialQuestion: string;
  initialAttachments?: HelpAttachment[];
  onSaved?: () => void;
  onClose: () => void;
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
  meta?: string;
  pending?: boolean;
  error?: boolean;
}

export interface HelpAttachment {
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

export default function HelpChatDialog({
  mode,
  model,
  initialQuestion,
  initialAttachments,
  onSaved,
  onClose,
}: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<HelpAttachment[]>(initialAttachments ?? []);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const started = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void sendMessage(initialQuestion, []);
    // 仅首轮自动发送
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function sendMessage(question: string, prior: Message[]) {
    const trimmed = question.trim();
    if (!trimmed || sending) return;
    const history = prior
      .filter(message => !message.pending && !message.error)
      .map(message => ({ role: message.role, content: message.content }));
    setMessages([...prior, { role: 'user', content: trimmed }, { role: 'assistant', content: '', pending: true }]);
    setSending(true);
    setError('');
    try {
      const result = await api.helpChat({
        question: trimmed,
        mode,
        model: model || undefined,
        history,
        attachments: attachments.map(item => ({ name: item.name, text: item.text })),
      });
      const answer = result.answer || '模型没有返回内容。';
      setMessages(current =>
        current.map(message =>
          message.pending
            ? {
                role: 'assistant',
                content: answer,
                meta: `${result.mode} · ${result.model}`,
              }
            : message,
        ),
      );
      appendHelpExchange({
        question: trimmed,
        answer,
        mode,
        model: result.model,
      });
      onSaved?.();
    } catch (cause) {
      setMessages(current =>
        current.map(message =>
          message.pending
            ? { role: 'assistant', content: `回答失败：${describeError(cause)}`, error: true }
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

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    setUploading(true);
    setError('');
    const remaining = Math.max(0, 5 - attachments.length);
    for (const file of files.slice(0, remaining)) {
      if (file.size > 10 * 1024 * 1024) {
        setError(`${file.name} 超过 10MB，未上传`);
        continue;
      }
      try {
        const result = await api.uploadHelpAttachment(file);
        setAttachments(current => [
          ...current,
          { name: result.name, text: result.text, size: result.size },
        ]);
      } catch (cause) {
        setError(`上传 ${file.name} 失败：${describeError(cause)}`);
      }
    }
    if (files.length > remaining) {
      setError('每次会话最多上传 5 个附件');
    }
    setUploading(false);
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="dialog help-chat-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-chat-title"
      >
        <header className="help-chat-head">
          <div>
            <h2 id="help-chat-title">使用咨询</h2>
            <p>
              {mode === 'local' ? '本地模型' : '云端模型'}
              {model ? ` · ${model}` : ''}
            </p>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="help-chat-messages">
          {messages.map((message, index) => (
            <div
              key={`${message.role}-${index}`}
              className={`help-chat-message ${message.role} ${message.error ? 'error' : ''}`}
            >
              <div className="help-chat-bubble">
                {message.pending ? (
                  <span className="help-chat-typing">正在思考…</span>
                ) : (
                  message.content
                )}
              </div>
              {message.meta && <span className="help-chat-meta">{message.meta}</span>}
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form className="help-chat-composer" onSubmit={submit}>
          {attachments.length > 0 && (
            <div className="help-chat-attachments">
              {attachments.map((attachment, index) => (
                <span className="help-chat-file" key={`${attachment.name}-${index}`}>
                  <span className="help-chat-file-name" title={attachment.name}>
                    {attachment.name}
                  </span>
                  <span className="help-chat-file-size">{formatBytes(attachment.size)}</span>
                  <button
                    type="button"
                    className="help-chat-file-remove"
                    onClick={() =>
                      setAttachments(current => current.filter((_, itemIndex) => itemIndex !== index))
                    }
                    aria-label={`移除 ${attachment.name}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          {error && <div className="help-chat-error">{error}</div>}

          <div className="help-chat-composer-box">
            <textarea
              ref={inputRef}
              className="help-chat-textarea"
              rows={2}
              placeholder="继续提问…（Enter 发送，Shift+Enter 换行）"
              value={draft}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  submit();
                }
              }}
              disabled={sending}
            />
            <div className="help-chat-composer-actions">
              <button
                type="button"
                className="help-chat-icon-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={sending || uploading}
                title="添加附件"
                aria-label="添加附件"
              >
                {uploading ? <span className="help-chat-spinner" /> : <IconPaperclip size={15} />}
              </button>
              <button
                className="help-chat-send"
                type="submit"
                title="发送"
                aria-label="发送"
                disabled={sending || !draft.trim()}
              >
                <IconArrowUp size={16} />
              </button>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept=".pdf,.docx,.txt,.md,.markdown,.csv,.json,.log,.xml,.html"
            onChange={event => void handleFiles(event)}
          />
        </form>
      </section>
    </div>
  );
}
