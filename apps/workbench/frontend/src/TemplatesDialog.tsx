import { FormEvent, useEffect, useState } from 'react';
import { api } from './api';
import { IconLayers } from './icons';
import type { TemplateDetail, TemplateItem, TemplateVariable } from './types';

interface Props {
  /** 作为弹窗被关闭时调用；页面模式下不需要 */
  onClose?: () => void;
  /** 页面模式：去掉遮罩与关闭按钮，按独立页面渲染 */
  asPage?: boolean;
  /** 页面标题，默认「模板库」 */
  title?: string;
  /** 标题右侧说明 */
  subtitle?: string;
}

function parseVariables(text: string): TemplateVariable[] {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const [key, label, required] = line.split('|').map(part => part.trim());
      return { key, label: label || key, required: (required || '').toLowerCase() === 'true' };
    });
}

function collectRenderVariables(variables: TemplateVariable[], body: string): TemplateVariable[] {
  const result = variables.map(variable => ({ ...variable, label: variable.label || variable.key }));
  const seen = new Set(result.map(variable => variable.key));
  const pattern = /\{\{?(\w+)\}\}?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(body)) !== null) {
    const key = match[1];
    if (!seen.has(key)) {
      seen.add(key);
      result.push({ key, label: key, required: false });
    }
  }
  return result;
}

const EMPTY_VARIABLES = '客户名称|客户名称|true\n合同名称|合同名称|true';

export default function TemplatesDialog({
  onClose,
  asPage = false,
  title = '模板库',
  subtitle,
}: Props) {
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [detail, setDetail] = useState<TemplateDetail | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | 'create' | 'version' | 'approve'>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [showVersion, setShowVersion] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('合同');
  const [maintainer, setMaintainer] = useState('');
  const [conditions, setConditions] = useState('');
  const [body, setBody] = useState('');
  const [variablesText, setVariablesText] = useState(EMPTY_VARIABLES);

  const [versionBody, setVersionBody] = useState('');
  const [versionMaintainer, setVersionMaintainer] = useState('');
  const [versionConditions, setVersionConditions] = useState('');
  const [versionVariables, setVersionVariables] = useState(EMPTY_VARIABLES);
  const [renderValues, setRenderValues] = useState<Record<string, string>>({});
  const [renderedContent, setRenderedContent] = useState('');
  const [renderError, setRenderError] = useState('');
  const [rendering, setRendering] = useState(false);

  function clearRenderState() {
    setRenderValues({});
    setRenderedContent('');
    setRenderError('');
  }

  async function loadList(preferId?: string | null) {
    try {
      const listed = await api.listDocumentTemplates();
      setTemplates(listed.items);
      const target = preferId ?? selectedId ?? listed.items[0]?.id ?? null;
      setSelectedId(target);
      if (target) {
        setDetail(await api.getDocumentTemplate(target));
      } else {
        setDetail(null);
      }
      clearRenderState();
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '模板列表加载失败');
    }
  }

  useEffect(() => {
    void loadList();
  }, []);

  async function handleSelect(templateId: string) {
    setSelectedId(templateId);
    try {
      setDetail(await api.getDocumentTemplate(templateId));
      setShowVersion(false);
      clearRenderState();
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '模板详情加载失败');
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !body.trim()) return;
    setBusy('create');
    setError('');
    try {
      const created = await api.createDocumentTemplate({
        name: name.trim(),
        category: category.trim() || '其他',
        body,
        variables: parseVariables(variablesText),
        applicable_conditions: conditions.trim(),
        maintainer: maintainer.trim(),
      });
      setName('');
      setBody('');
      setConditions('');
      setMaintainer('');
      setShowCreate(false);
      setNotice(`模板“${created.template.name}”已创建（v1 草稿）`);
      await loadList(created.template.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '模板创建失败');
    } finally {
      setBusy(null);
    }
  }

  async function handleAddVersion(event: FormEvent) {
    event.preventDefault();
    if (!detail || !versionBody.trim()) return;
    setBusy('version');
    setError('');
    try {
      const version = await api.addDocumentTemplateVersion(detail.template.id, {
        body: versionBody,
        variables: parseVariables(versionVariables),
        applicable_conditions: versionConditions.trim(),
        maintainer: versionMaintainer.trim(),
      });
      setShowVersion(false);
      setVersionBody('');
      setNotice(`已新增 v${version.version_number}（草稿）`);
      await loadList(detail.template.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '新增版本失败');
    } finally {
      setBusy(null);
    }
  }

  async function handleApprove() {
    if (!detail) return;
    setBusy('approve');
    setError('');
    try {
      const version = await api.approveDocumentTemplate(detail.template.id);
      setNotice(
        `v${version.version_number} 已审核（${new Date(version.reviewed_at || '').toLocaleString('zh-CN')}）`
      );
      await loadList(detail.template.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '审核失败');
    } finally {
      setBusy(null);
    }
  }

  const current = detail?.template.current_version ?? null;
  const renderVariables = current ? collectRenderVariables(current.variables, current.body) : [];

  async function handleRender() {
    if (!detail || !current) return;
    setRendering(true);
    setRenderError('');
    try {
      const result = await api.renderDocumentTemplate(detail.template.id, renderValues, current.id);
      setRenderedContent(result.rendered_content);
    } catch (cause) {
      setRenderedContent('');
      setRenderError(cause instanceof Error ? cause.message : '试渲染失败');
    } finally {
      setRendering(false);
    }
  }

  const panel = (
      <section
        className={asPage ? 'page-panel' : 'dialog dialog-wide'}
        role={asPage ? undefined : 'dialog'}
        aria-modal={asPage ? undefined : true}
        aria-labelledby="templates-title"
      >
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">DOCUMENT TEMPLATES</span>
            <h2 id="templates-title" className="page-heading">
              <IconLayers size={20} />
              {title}
              {subtitle && <small>{subtitle}</small>}
            </h2>
          </div>
          {!asPage && (
            <button
              className="icon-button"
              type="button"
              onClick={onClose}
              disabled={busy !== null}
              aria-label="关闭"
            >
              ×
            </button>
          )}
        </div>

        {(error || notice) && (
          <div
            className={`message ${error ? 'error' : 'success'}`}
            role={error ? 'alert' : 'status'}
          >
            <span>{error || notice}</span>
          </div>
        )}

        <div className="clients-layout">
          <div className="clients-column">
            <button
              className="button secondary"
              type="button"
              onClick={() => setShowCreate(value => !value)}
            >
              {showCreate ? '收起新建' : '新建模板'}
            </button>
            {showCreate && (
              <form
                className="inline-form template-create-form"
                onSubmit={event => void handleCreate(event)}
              >
                <input
                  className="text-input"
                  placeholder="模板名称"
                  value={name}
                  maxLength={120}
                  onChange={event => setName(event.target.value)}
                  disabled={busy !== null}
                />
                <input
                  className="text-input"
                  placeholder="分类（如 合同/诉讼）"
                  value={category}
                  maxLength={40}
                  onChange={event => setCategory(event.target.value)}
                  disabled={busy !== null}
                />
                <input
                  className="text-input"
                  placeholder="维护人"
                  value={maintainer}
                  maxLength={80}
                  onChange={event => setMaintainer(event.target.value)}
                  disabled={busy !== null}
                />
                <input
                  className="text-input"
                  placeholder="适用条件"
                  value={conditions}
                  maxLength={1000}
                  onChange={event => setConditions(event.target.value)}
                  disabled={busy !== null}
                />
                <textarea
                  className="text-input"
                  rows={4}
                  placeholder="模板正文（用 {{变量}} 占位）"
                  value={body}
                  onChange={event => setBody(event.target.value)}
                  disabled={busy !== null}
                />
                <textarea
                  className="text-input"
                  rows={3}
                  placeholder="变量：key|标签|必填（每行一个）"
                  value={variablesText}
                  onChange={event => setVariablesText(event.target.value)}
                  disabled={busy !== null}
                />
                <button
                  className="button primary"
                  type="submit"
                  disabled={busy !== null || !name.trim() || !body.trim()}
                >
                  {busy === 'create' ? '创建中…' : '创建模板'}
                </button>
              </form>
            )}

            <div className="client-list">
              {templates.length === 0 && <div className="empty-state compact">暂无模板。</div>}
              {templates.map(template => (
                <button
                  type="button"
                  key={template.id}
                  className={`client-list-item ${selectedId === template.id ? 'selected' : ''}`}
                  onClick={() => void handleSelect(template.id)}
                >
                  <strong>{template.name}</strong>
                  <span>
                    {template.category} · v{template.current_version_number ?? '?'} ·{' '}
                    {template.current_version?.status === 'approved' ? '已审核' : '草稿'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="contacts-column">
            {!detail ? (
              <div className="empty-state compact">选择或新建一个模板。</div>
            ) : (
              <>
                <h3>
                  {detail.template.name} <small>{detail.template.category}</small>
                </h3>
                {current && (
                  <div className="template-preview">
                    <div className="template-meta">
                      v{current.version_number} ·{' '}
                      {current.status === 'approved' ? '已审核' : '草稿'}
                      {current.maintainer ? ` · 维护人：${current.maintainer}` : ''}
                      {current.reviewed_at
                        ? ` · 审核于 ${new Date(current.reviewed_at).toLocaleString('zh-CN')}`
                        : ''}
                    </div>
                    {current.applicable_conditions && (
                      <p className="field-help">适用条件：{current.applicable_conditions}</p>
                    )}
                    <div className="template-variables">
                      {current.variables.map(variable => (
                        <span key={variable.key} className="case-tag">
                          {variable.key}
                          {variable.required ? '（必填）' : ''}
                        </span>
                      ))}
                    </div>
                    <pre className="template-body">{current.body}</pre>
                  </div>
                )}

                {current && (
                  <div className="template-render-panel">
                    <div className="template-render-head">
                      <strong>试渲染</strong>
                      <span className="field-help">填入变量值预览渲染结果</span>
                    </div>
                    {renderVariables.length > 0 && (
                      <div className="template-render-fields">
                        {renderVariables.map(variable => (
                          <label key={variable.key} className="template-render-field">
                            <span>
                              {variable.label || variable.key}
                              {variable.required ? ' *' : ''}
                            </span>
                            <input
                              className="text-input"
                              value={renderValues[variable.key] ?? ''}
                              placeholder={variable.key}
                              onChange={event =>
                                setRenderValues(currentValues => ({
                                  ...currentValues,
                                  [variable.key]: event.target.value,
                                }))
                              }
                              disabled={rendering || busy !== null}
                            />
                          </label>
                        ))}
                      </div>
                    )}
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() => void handleRender()}
                      disabled={rendering || busy !== null}
                    >
                      {rendering ? '渲染中…' : '试渲染'}
                    </button>
                    {renderError && (
                      <div className="message error" role="alert">
                        <span>{renderError}</span>
                      </div>
                    )}
                    {renderedContent && (
                      <pre className="template-body template-rendered">{renderedContent}</pre>
                    )}
                  </div>
                )}

                <div className="decision-actions">
                  <button
                    className="button secondary"
                    type="button"
                    disabled={busy !== null}
                    onClick={() => {
                      setShowVersion(value => !value);
                      setVersionBody(current?.body ?? '');
                      setVersionMaintainer(current?.maintainer ?? '');
                      setVersionConditions(current?.applicable_conditions ?? '');
                      setVersionVariables(
                        (current?.variables ?? [])
                          .map(variable => `${variable.key}|${variable.label}|${variable.required}`)
                          .join('\n') || EMPTY_VARIABLES
                      );
                    }}
                  >
                    {showVersion ? '收起新版本' : '新增版本'}
                  </button>
                  <button
                    className="button primary"
                    type="button"
                    disabled={busy !== null || !current || current.status === 'approved'}
                    onClick={() => void handleApprove()}
                  >
                    {busy === 'approve' ? '审核中…' : '审核当前版本'}
                  </button>
                </div>

                {showVersion && (
                  <form className="inline-form" onSubmit={event => void handleAddVersion(event)}>
                    <textarea
                      className="text-input"
                      rows={5}
                      value={versionBody}
                      onChange={event => setVersionBody(event.target.value)}
                      disabled={busy !== null}
                    />
                    <input
                      className="text-input"
                      placeholder="维护人"
                      value={versionMaintainer}
                      maxLength={80}
                      onChange={event => setVersionMaintainer(event.target.value)}
                      disabled={busy !== null}
                    />
                    <input
                      className="text-input"
                      placeholder="适用条件"
                      value={versionConditions}
                      maxLength={1000}
                      onChange={event => setVersionConditions(event.target.value)}
                      disabled={busy !== null}
                    />
                    <textarea
                      className="text-input"
                      rows={3}
                      value={versionVariables}
                      onChange={event => setVersionVariables(event.target.value)}
                      disabled={busy !== null}
                    />
                    <button
                      className="button primary"
                      type="submit"
                      disabled={busy !== null || !versionBody.trim()}
                    >
                      {busy === 'version' ? '保存中…' : '保存为新版本'}
                    </button>
                  </form>
                )}

                <details className="fact-history">
                  <summary>版本历史（{detail.versions.length}）</summary>
                  <ul>
                    {detail.versions.map(version => (
                      <li key={version.id}>
                        v{version.version_number} ·{' '}
                        {version.status === 'approved' ? '已审核' : '草稿'} ·{' '}
                        {new Date(version.created_at).toLocaleString('zh-CN')}
                      </li>
                    ))}
                  </ul>
                </details>
              </>
            )}
          </div>
        </div>
      </section>
  );

  if (asPage) {
    return panel;
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose?.();
      }}
    >
      {panel}
    </div>
  );
}
