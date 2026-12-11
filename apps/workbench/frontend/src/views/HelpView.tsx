/** 帮助：推荐流程 + 常见问题 + 使用咨询（本地/云端模型） */

import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { IconFlow, IconHelp, IconUsers } from '../icons';
import './HelpView.css';

const FLOW = [
  { title: '建案', desc: '「我的案件」→ 新建案件，选分类并填案号' },
  { title: '上传材料', desc: '「材料管理」上传 PDF/DOCX，解析为可引用段落' },
  { title: '检索与摘要', desc: '「智能检索」查法条/判例，加入研究后生成带来源摘要' },
  { title: '审查与文书', desc: '合同审查按审查规则查缺失；诉讼文书生成初稿' },
  { title: '交付与期限', desc: '导出 DOCX/Markdown；期限中心管理日程并导出 .ics' },
];

const FAQ = [
  {
    q: '右上角服务指示灯是红的？',
    a: '对应服务未启动。本地模型需先开 LM Studio；检索服务需启动 8765/8766；解析需要 adapter 8790。',
  },
  {
    q: '上传材料后解析失败？',
    a: '能力适配器（8790）未启动时无法解析。启动后重试；扫描件需先做 OCR。',
  },
  {
    q: '助手回答不出内容？',
    a: '案内助手只依据本案研究摘要的来源作答。请先在「智能检索」加入研究并生成摘要。',
  },
  {
    q: '打开就是白屏？',
    a: '远程模式下代表连不上后端。按提示检查后端地址、令牌与 Tailscale；本机模式请确认 8780 已启动。',
  },
];

type Mode = 'local' | 'remote';

export default function HelpView() {
  const [mode, setMode] = useState<Mode>('local');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<{ text: string; meta: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');

  async function ask(event: FormEvent) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || asking) return;
    setAsking(true);
    setError('');
    setAnswer(null);
    try {
      const result = await api.helpChat(trimmed, mode);
      setAnswer({ text: result.answer, meta: `${result.mode} · ${result.model}` });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '咨询失败');
    } finally {
      setAsking(false);
    }
  }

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
            <h2 className="help-section-title">
              <IconFlow size={18} />
              推荐流程
            </h2>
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
            <h2 className="help-section-title">
              <IconHelp size={18} />
              常见问题
            </h2>
            <dl className="help-faq">
              {FAQ.map(item => (
                <div key={item.q}>
                  <dt>{item.q}</dt>
                  <dd>{item.a}</dd>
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
            <div className="help-mode-switch" role="tablist">
              {(['local', 'remote'] as const).map(value => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={mode === value}
                  className={`help-mode ${mode === value ? 'active' : ''}`}
                  onClick={() => setMode(value)}
                >
                  {value === 'local' ? '本地模型' : '云端模型'}
                </button>
              ))}
            </div>
          </div>

          <form className="help-consult" onSubmit={ask}>
            <textarea
              className="text-input help-consult-input"
              rows={4}
              placeholder="例如：材料解析一直失败怎么办？"
              value={question}
              onChange={event => setQuestion(event.target.value)}
              disabled={asking}
            />
            <div className="help-consult-actions">
              <span className="help-consult-hint">模型可在「设置 → 模型配置」中调整</span>
              <button className="btn-primary" type="submit" disabled={asking || !question.trim()}>
                {asking ? '思考中…' : '发送'}
              </button>
            </div>
          </form>

          {error && <div className="view-error" role="alert">{error}</div>}

          {answer && (
            <div className="help-answer">
              <p className="help-answer-text">{answer.text}</p>
              <span className="help-answer-meta">{answer.meta}</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
