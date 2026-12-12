/** 帮助：推荐流程 + 常见问题 + 使用咨询（模型下拉 + 独立会话窗口） */

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../api';
import HelpChatDialog, { type HelpAttachment } from '../HelpChatDialog';
import HelpHistoryDialog from '../HelpHistoryDialog';
import HelpInfoDialog from '../HelpInfoDialog';
import { formatHelpTime, loadHelpHistory, type HelpExchange } from '../helpHistory';
import {
  IconArrowUp,
  IconClock,
  IconFlow,
  IconHelp,
  IconList,
  IconMessage,
  IconPaperclip,
  IconUsers,
} from '../icons';
import './HelpView.css';

const FLOW = [
  {
    title: '建案',
    desc: '「我的案件」→ 新建案件，选分类并填案号',
    detail:
      '在「我的案件」点击新建案件，选择案件分类与子类，填写案号后保存。创建完成后进入案件概览，可继续上传材料、查看时间线与待办。',
  },
  {
    title: '上传材料',
    desc: '「材料管理」上传 PDF/DOCX，解析为可引用段落',
    detail:
      '进入案件工作区的「材料管理」，上传 PDF/DOCX 等材料。解析成功后可看到段落定位；若解析失败，先确认能力适配器（8790）已启动，扫描件需要先做 OCR。',
  },
  {
    title: '检索与摘要',
    desc: '「智能检索」查法条/判例，加入研究后生成带来源摘要',
    detail:
      '在「智能检索」输入问题检索法条或类案，把结果加入研究；生成摘要时会保留来源与定位，便于在文书、审查和交付物中回溯引用。',
  },
  {
    title: '审查与文书',
    desc: '合同审查按审查规则查缺失；诉讼文书生成初稿',
    detail:
      '合同审查会用 Playbook 规则检查缺失与命中条款，并给出修改建议；诉讼文书基于案件事实和材料生成初稿，可导出 DOCX 继续编辑。',
  },
  {
    title: '交付与期限',
    desc: '导出 DOCX/Markdown；期限中心管理日程并导出 .ics',
    detail:
      '在交付物中心导出 DOCX/Markdown；期限中心用于登记开庭、举证、上诉等期限，支持提醒与导出 .ics 日历，避免遗漏关键节点。',
  },
];

const FAQ = [
  {
    q: '右上角服务指示灯是红的？',
    a: '对应服务未启动。本地模型需先开 LM Studio；检索服务需启动 8765/8766；解析需要 adapter 8790。',
    detail:
      '状态栏和设置页的服务状态会显示每个服务的连通性。本地模型需先启动 LM Studio 并在管理 → 模型中配置地址；法规检索、类案检索分别对应 8765/8766；材料解析依赖能力适配器 8790。',
  },
  {
    q: '上传材料后解析失败？',
    a: '能力适配器（8790）未启动时无法解析。启动后重试；扫描件需先做 OCR。',
    detail:
      '先确认能力适配器（8790）已启动，再在材料管理里重试解析。扫描版 PDF 没有文本层，需要先做 OCR；加密 PDF 需要先解除密码保护。',
  },
  {
    q: '助手回答不出内容？',
    a: '案内助手只依据本案研究摘要的来源作答。请先在「智能检索」加入研究并生成摘要。',
    detail:
      '案内助手不会凭空作答，只依据当前案件的研究摘要与引用来源。请先在「智能检索」中把检索结果加入研究并生成摘要，再向助手提问。',
  },
  {
    q: '打开就是白屏？',
    a: '远程模式下代表连不上后端。按提示检查后端地址、令牌与 Tailscale；本机模式请确认 8780 已启动。',
    detail:
      '远程模式白屏通常是客户端连不上远程后端：检查远程地址、端口、访问令牌和 Tailscale 是否连通；本机模式请确认 8780 已启动，必要时完全退出应用后重开。',
  },
];

type Mode = 'local' | 'remote';

const EMPTY_MODELS: Record<Mode, string[]> = { local: [], remote: [] };
const EMPTY_CONFIGURED: Record<Mode, string[]> = { local: [], remote: [] };

function mergeModels(...lists: string[][]): string[] {
  return Array.from(new Set(lists.flat().map(item => item.trim()).filter(Boolean)));
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function HelpView() {
  const [mode, setMode] = useState<Mode>('local');
  const [question, setQuestion] = useState('');
  const [models, setModels] = useState<Record<Mode, string[]>>(EMPTY_MODELS);
  const [configured, setConfigured] = useState<Record<Mode, string[]>>(EMPTY_CONFIGURED);
  const [selectedModels, setSelectedModels] = useState<Record<Mode, string>>({
    local: '',
    remote: '',
  });
  const [modelsLoaded, setModelsLoaded] = useState<Record<Mode, boolean>>({
    local: false,
    remote: false,
  });
  const [loadingMode, setLoadingMode] = useState<Mode | null>(null);
  const [modelsError, setModelsError] = useState<Record<Mode, string>>({
    local: '',
    remote: '',
  });
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [chat, setChat] = useState<{
    question: string;
    mode: Mode;
    model: string;
    attachments: HelpAttachment[];
  } | null>(null);
  const [attachments, setAttachments] = useState<HelpAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [consultError, setConsultError] = useState('');
  const [history, setHistory] = useState<HelpExchange[]>([]);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFocus, setHistoryFocus] = useState<string | undefined>(undefined);
  const [infoDialog, setInfoDialog] = useState<'flow' | 'faq' | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void (async () => {
      try {
        const settings = await api.getModelSettings();
        const localModels = mergeModels([settings.local.model, settings.local.quality_model]);
        const remoteModels = mergeModels([settings.cloud.model, settings.cloud.quality_model]);
        setConfigured({ local: localModels, remote: remoteModels });
        setModels(current => ({
          local: mergeModels(current.local, localModels),
          remote: mergeModels(current.remote, remoteModels),
        }));
        setSelectedModels(current => ({
          local: current.local || settings.local.model,
          remote: current.remote || settings.cloud.model,
        }));
      } catch {
        // 模型列表接口会作为兜底
      }
    })();
  }, []);

  useEffect(() => {
    if (!modelMenuOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModelMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [modelMenuOpen]);

  useEffect(() => {
    setHistory(loadHelpHistory());
  }, [historyVersion]);

  async function ensureModels(target: Mode) {
    if (modelsLoaded[target] || loadingMode === target) return;
    setLoadingMode(target);
    setModelsError(current => ({ ...current, [target]: '' }));
    try {
      const result = await api.getHelpModels(target);
      setModels(current => ({
        ...current,
        [target]: mergeModels(current[target], result.models),
      }));
      setConfigured(current => ({
        ...current,
        [target]: mergeModels(current[target], result.configured),
      }));
      setSelectedModels(current => ({
        ...current,
        [target]:
          current[target] || result.configured[0] || result.models[0] || current[target] || '',
      }));
      setModelsLoaded(current => ({ ...current, [target]: true }));
      if (!result.ok && result.message) {
        setModelsError(current => ({ ...current, [target]: result.message }));
      }
    } catch (cause) {
      setModelsError(current => ({
        ...current,
        [target]: cause instanceof Error ? cause.message : '读取模型列表失败',
      }));
    } finally {
      setLoadingMode(null);
    }
  }

  function handleModeClick(target: Mode) {
    const opening = mode === target ? !modelMenuOpen : true;
    setMode(target);
    setModelMenuOpen(opening);
    if (opening) void ensureModels(target);
  }

  function selectModel(name: string) {
    setSelectedModels(current => ({ ...current, [mode]: name }));
    setModelMenuOpen(false);
  }

  function startChat(event: FormEvent) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;
    setChat({ question: trimmed, mode, model: selectedModels[mode], attachments });
    setQuestion('');
    setAttachments([]);
    setConsultError('');
    setModelMenuOpen(false);
  }

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    setUploading(true);
    setConsultError('');
    const remaining = Math.max(0, 5 - attachments.length);
    for (const file of files.slice(0, remaining)) {
      if (file.size > 10 * 1024 * 1024) {
        setConsultError(`${file.name} 超过 10MB，未上传`);
        continue;
      }
      try {
        const result = await api.uploadHelpAttachment(file);
        setAttachments(current => [
          ...current,
          { name: result.name, text: result.text, size: result.size },
        ]);
      } catch (cause) {
        setConsultError(
          `上传 ${file.name} 失败：${cause instanceof Error ? cause.message : String(cause)}`,
        );
      }
    }
    if (files.length > remaining) {
      setConsultError('每次最多上传 5 个附件');
    }
    setUploading(false);
  }

  const currentModels = models[mode];
  const currentConfigured = configured[mode];
  const currentSelected = selectedModels[mode];
  const loading = loadingMode === mode;

  return (
    <div className="help-main">
      <header className="help-head">
        <h1 className="page-heading">
          <IconHelp size={20} />
          帮助
        </h1>
        <p>上手路径、常见问题，以及可直接提问的使用咨询</p>
      </header>

      <div className="help-layout">
        <div className="help-left">
          <section className="help-section help-card">
            <div className="help-section-head">
              <h2 className="help-section-title">
                <IconFlow size={18} />
                推荐流程
              </h2>
              <button
                type="button"
                className="help-more-link"
                onClick={() => setInfoDialog('flow')}
                title="查看全部推荐流程"
              >
                <IconList size={12} />
                更多
              </button>
            </div>
            <ol className="help-flow">
              {FLOW.map((item, index) => (
                <li key={item.title}>
                  <span className="help-flow-step">{index + 1}</span>
                  <strong>{item.title}</strong>
                  <span className="help-flow-desc">{item.desc}</span>
                </li>
              ))}
            </ol>
          </section>

          <section className="help-section help-card">
            <div className="help-section-head">
              <h2 className="help-section-title">
                <IconHelp size={18} />
                常见问题
              </h2>
              <button
                type="button"
                className="help-more-link"
                onClick={() => setInfoDialog('faq')}
                title="查看全部常见问题"
              >
                <IconList size={12} />
                更多
              </button>
            </div>
            <dl className="help-faq">
              {FAQ.map((item, index) => (
                <div className="help-faq-item" key={item.q}>
                  <span className="help-faq-index">{index + 1}</span>
                  <div className="help-faq-text">
                    <dt>{item.q}</dt>
                    <dd>{item.a}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <section className="help-section help-card help-consult-card">
          <div className="help-consult-head">
            <h2 className="help-section-title">
              <IconUsers size={18} />
              使用咨询
            </h2>
            <div className="help-model-picker" ref={pickerRef}>
              <div className="help-mode-switch" role="tablist" aria-label="咨询模型类型">
                {(['local', 'remote'] as const).map(value => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={mode === value}
                    aria-expanded={modelMenuOpen && mode === value}
                    className={`help-mode ${mode === value ? 'active' : ''}`}
                    onClick={() => handleModeClick(value)}
                  >
                    {value === 'local' ? '本地模型' : '云端模型'}
                    <span className="help-mode-caret" aria-hidden="true">▾</span>
                  </button>
                ))}
              </div>

              {modelMenuOpen && (
                <div className="help-model-menu" role="listbox" aria-label="选择模型">
                  <div className="help-model-menu-head">选择模型</div>
                  {currentModels.length === 0 && loading && (
                    <div className="help-model-empty">正在读取模型列表…</div>
                  )}
                  {currentModels.map(name => (
                    <button
                      key={name}
                      type="button"
                      role="option"
                      aria-selected={name === currentSelected}
                      className={`help-model-option ${name === currentSelected ? 'selected' : ''}`}
                      onClick={() => selectModel(name)}
                      title={name}
                    >
                      <span className="help-model-name">{name}</span>
                      {currentConfigured.includes(name) && (
                        <span className="help-model-tag">已配置</span>
                      )}
                    </button>
                  ))}
                  {currentModels.length === 0 && !loading && (
                    <div className="help-model-empty">未读取到模型，请检查管理 → 模型配置</div>
                  )}
                  {loading && currentModels.length > 0 && (
                    <div className="help-model-note">正在同步可用模型…</div>
                  )}
                  {modelsError[mode] && (
                    <div className="help-model-note">{modelsError[mode]}</div>
                  )}
                </div>
              )}
            </div>
          </div>

          <form className="help-consult" onSubmit={startChat}>
            {attachments.length > 0 && (
              <div className="help-consult-files">
                {attachments.map((attachment, index) => (
                  <span className="help-consult-file" key={`${attachment.name}-${index}`}>
                    <span className="help-consult-file-name" title={attachment.name}>
                      {attachment.name}
                    </span>
                    <span className="help-consult-file-size">{formatBytes(attachment.size)}</span>
                    <button
                      type="button"
                      className="help-consult-file-remove"
                      onClick={() =>
                        setAttachments(current =>
                          current.filter((_, itemIndex) => itemIndex !== index),
                        )
                      }
                      aria-label={`移除 ${attachment.name}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="help-composer">
              <textarea
                className="help-composer-input help-consult-input"
                rows={4}
                placeholder="例如：材料解析一直失败怎么办？"
                value={question}
                onChange={event => setQuestion(event.target.value)}
              />
              <div className="help-composer-actions">
                <button
                  type="button"
                  className="help-consult-attach"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  title="添加附件"
                  aria-label="添加附件"
                >
                  {uploading ? (
                    <span className="help-consult-spinner" aria-hidden="true" />
                  ) : (
                    <IconPaperclip size={15} />
                  )}
                </button>
                <button
                  className="help-consult-send"
                  type="submit"
                  title="发送"
                  aria-label="发送"
                  disabled={!question.trim() || uploading}
                >
                  <IconArrowUp size={16} />
                </button>
              </div>
            </div>
            {consultError && <div className="help-consult-error">{consultError}</div>}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              accept=".pdf,.docx,.txt,.md,.markdown,.csv,.json,.log,.xml,.html"
              onChange={event => void handleFiles(event)}
            />
          </form>

          <div className="help-recent">
            <div className="help-recent-head">
              <h3 className="help-section-title help-recent-title">
                <IconMessage size={18} />
                近期咨询
              </h3>
              <button
                type="button"
                className="help-more-link"
                onClick={() => {
                  setHistoryFocus(undefined);
                  setHistoryOpen(true);
                }}
                title="查看全部咨询记录"
              >
                <IconClock size={12} />
                更多
              </button>
            </div>
            {history.length === 0 ? (
              <p className="help-recent-empty">暂无咨询记录</p>
            ) : (
              history.slice(0, 3).map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  className="help-recent-item"
                  onClick={() => {
                    setHistoryFocus(item.id);
                    setHistoryOpen(true);
                  }}
                >
                  <span className="help-recent-index">{index + 1}</span>
                  <span className="help-recent-question">{item.question}</span>
                  <span className="help-recent-time">{formatHelpTime(item.createdAt)}</span>
                </button>
              ))
            )}
          </div>
        </section>
      </div>

      {chat && (
        <HelpChatDialog
          mode={chat.mode}
          model={chat.model}
          initialQuestion={chat.question}
          initialAttachments={chat.attachments}
          onSaved={() => setHistoryVersion(version => version + 1)}
          onClose={() => setChat(null)}
        />
      )}

      {historyOpen && (
        <HelpHistoryDialog
          items={history}
          initialId={historyFocus}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      {infoDialog === 'flow' && (
        <HelpInfoDialog
          title="全部推荐流程"
          items={FLOW.map(item => ({ title: item.title, content: item.detail }))}
          numbered
          onClose={() => setInfoDialog(null)}
        />
      )}

      {infoDialog === 'faq' && (
        <HelpInfoDialog
          title="全部常见问题"
          items={FAQ.map(item => ({ title: item.q, content: item.detail }))}
          numbered
          onClose={() => setInfoDialog(null)}
        />
      )}
    </div>
  );
}
