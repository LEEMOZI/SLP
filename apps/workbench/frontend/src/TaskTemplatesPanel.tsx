import { FormEvent, useEffect, useState } from 'react';
import { api } from './api';
import type {
  DeliveryVersion,
  Material,
  MaterialSegment,
  TaskItem,
  TaskTemplate,
  TemplateTaskCreate,
} from './types';

interface Props {
  caseId: string;
  onCreated: (task: TaskItem, template: TaskTemplate) => void;
  onExported: (delivery: DeliveryVersion, template: TaskTemplate) => void;
  /** 页面级已提供标题时，隐藏面板内重复标题 */
  hideHeading?: boolean;
}

const DOC_TYPE_OPTIONS = [
  { value: 'complaint', label: '民事起诉状' },
  { value: 'defense', label: '答辩状' },
  { value: 'representation', label: '代理词' },
  { value: 'legal_opinion', label: '法律意见书' },
];

export default function TaskTemplatesPanel({
  caseId,
  onCreated,
  onExported,
  hideHeading = false,
}: Props) {
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [active, setActive] = useState<TaskTemplate | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [materialId, setMaterialId] = useState('');
  const [segments, setSegments] = useState<MaterialSegment[]>([]);
  const [selectedSegments, setSelectedSegments] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [title, setTitle] = useState('');
  const [contractType, setContractType] = useState('');
  const [focusPoints, setFocusPoints] = useState('');
  const [docType, setDocType] = useState('complaint');
  const [parties, setParties] = useState('');
  const [claims, setClaims] = useState('');
  const [facts, setFacts] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [exportingId, setExportingId] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api
      .listTaskTemplates()
      .then(result => {
        if (current) setTemplates(result.items);
      })
      .catch(cause => {
        if (current) setLoadError(cause instanceof Error ? cause.message : '模板列表加载失败');
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    setError('');
    setQuestion('');
    setTitle('');
    setContractType('');
    setFocusPoints('');
    setDocType('complaint');
    setParties('');
    setClaims('');
    setFacts('');
    setSelectedSegments([]);
    setSegments([]);
    if (active.required_inputs.includes('material_id') || active.id === 'legal-research') {
      api
        .listMaterials(caseId)
        .then(result => {
          setMaterials(result.items);
          const first = result.items.find(item => item.current_version_id) ?? result.items[0];
          setMaterialId(first?.id ?? '');
        })
        .catch(() => setMaterials([]));
    }
  }, [active?.id, caseId]);

  useEffect(() => {
    if (!active || active.id !== 'legal-research') return;
    const material = materials.find(item => item.id === materialId);
    if (!material?.current_version_id) {
      setSegments([]);
      setSelectedSegments([]);
      return;
    }
    let current = true;
    api
      .listMaterialSegments(material.id, material.current_version_id, 0)
      .then(page => {
        if (current) {
          setSegments(page.items);
          setSelectedSegments([]);
        }
      })
      .catch(() => {
        if (current) setSegments([]);
      });
    return () => {
      current = false;
    };
  }, [materialId, materials, active?.id]);

  function toggleSegment(segmentId: string) {
    setSelectedSegments(current =>
      current.includes(segmentId)
        ? current.filter(item => item !== segmentId)
        : [...current, segmentId]
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!active) return;
    let payload: TemplateTaskCreate = { title: title.trim() || undefined };
    if (active.id === 'legal-research') {
      if (selectedSegments.length === 0) {
        setError('请至少选择一个材料段落作为研究来源');
        return;
      }
      payload = {
        ...payload,
        question: question.trim() || undefined,
        sources: selectedSegments.map(id => ({ kind: 'material_segment', id })),
      };
    } else if (active.id === 'contract-review') {
      if (!materialId) {
        setError('请选择要审查的合同材料');
        return;
      }
      payload = {
        ...payload,
        material_id: materialId,
        contract_type: contractType.trim(),
        focus_points: focusPoints.trim(),
      };
    } else {
      payload = {
        ...payload,
        doc_type: docType,
        parties: parties.trim(),
        claims: claims.trim(),
        facts: facts.trim(),
        focus_points: focusPoints.trim(),
      };
    }
    setBusy(true);
    try {
      const task = await api.createTaskFromTemplate(caseId, active.id, payload);
      onCreated(task, active);
      setActive(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '任务创建失败');
    } finally {
      setBusy(false);
    }
  }

  const availableCount = templates.filter(item => item.available).length;

  async function handleTemplateClick(template: TaskTemplate) {
    if (!template.available) return;
    if (template.task_type !== 'export') {
      setActive(template);
      return;
    }
    setExportingId(template.id);
    setError('');
    try {
      const delivery = await api.exportTemplate(caseId, template.id);
      onExported(delivery, template);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '导出失败');
    } finally {
      setExportingId(null);
    }
  }

  return (
    <section className="panel templates-panel" aria-label="任务模板">
      {!hideHeading && (
        <header className="panel-section-heading">
          <h4>任务模板</h4>
          <span>{loading ? '加载中…' : `${availableCount} 个可用`}</span>
        </header>
      )}
      {(loadError || error) && (
        <div className="notice error" role="alert">
          {loadError || error}
        </div>
      )}
      <div className="template-grid">
        {templates.map(template => (
          <button
            type="button"
            key={template.id}
            className={`template-card ${template.available ? '' : 'unavailable'}`}
            onClick={() => void handleTemplateClick(template)}
            disabled={!template.available || exportingId === template.id}
            title={template.unavailable_reason ?? template.description}
          >
            <strong>{template.name}</strong>
            <span>{template.description}</span>
            {template.task_type === 'export' && (
              <em>{exportingId === template.id ? '生成中…' : '生成 DOCX'}</em>
            )}
            {!template.available && <em>暂不可用</em>}
          </button>
        ))}
      </div>

      {active && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !busy) setActive(null);
          }}
        >
          <section
            className="dialog dialog-wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="template-title"
          >
            <div className="dialog-heading">
              <div>
                <span className="eyebrow">TASK TEMPLATE</span>
                <h2 id="template-title">{active.name}</h2>
              </div>
              <button
                className="icon-button"
                type="button"
                onClick={() => setActive(null)}
                disabled={busy}
                aria-label="关闭"
              >
                ×
              </button>
            </div>
            {(error || active.unavailable_reason) && (
              <div
                className={`notice ${error ? 'error' : 'warning'}`}
                role={error ? 'alert' : 'note'}
              >
                {error || active.unavailable_reason}
              </div>
            )}
            <form onSubmit={event => void handleSubmit(event)}>
              <label className="field-label" htmlFor="template-name">
                任务名称（可选）
              </label>
              <input
                id="template-name"
                className="text-input"
                value={title}
                maxLength={160}
                placeholder={active.name}
                onChange={event => setTitle(event.target.value)}
                disabled={busy}
              />

              {active.id === 'legal-research' && (
                <>
                  <label className="field-label" htmlFor="template-question">
                    研究问题
                  </label>
                  <textarea
                    id="template-question"
                    className="text-input"
                    rows={3}
                    value={question}
                    placeholder="例如：该违约金条款是否可能被调整？"
                    onChange={event => setQuestion(event.target.value)}
                    disabled={busy}
                  />
                  <label className="field-label" htmlFor="template-material">
                    来源材料
                  </label>
                  <select
                    id="template-material"
                    className="text-input"
                    value={materialId}
                    onChange={event => setMaterialId(event.target.value)}
                    disabled={busy}
                  >
                    <option value="">选择材料</option>
                    {materials.map(material => (
                      <option key={material.id} value={material.id}>
                        {material.original_name}
                        {material.current_version_id ? '' : '（未解析）'}
                      </option>
                    ))}
                  </select>
                  <label className="field-label">选择段落（{selectedSegments.length} 已选）</label>
                  <div className="segment-list">
                    {segments.length === 0 ? (
                      <div className="empty-state compact">该材料暂无可用段落，请先完成解析。</div>
                    ) : (
                      segments.map(segment => (
                        <label key={segment.id} className="segment-item">
                          <input
                            type="checkbox"
                            checked={selectedSegments.includes(segment.id)}
                            onChange={() => toggleSegment(segment.id)}
                            disabled={busy}
                          />
                          <span>
                            {segment.sequence}. {segment.text.slice(0, 90)}
                            {segment.text.length > 90 ? '…' : ''}
                          </span>
                        </label>
                      ))
                    )}
                  </div>
                </>
              )}

              {active.id === 'contract-review' && (
                <>
                  <label className="field-label" htmlFor="review-material">
                    合同材料
                  </label>
                  <select
                    id="review-material"
                    className="text-input"
                    value={materialId}
                    onChange={event => setMaterialId(event.target.value)}
                    disabled={busy}
                  >
                    <option value="">选择材料</option>
                    {materials.map(material => (
                      <option key={material.id} value={material.id}>
                        {material.original_name}
                      </option>
                    ))}
                  </select>
                  <label className="field-label" htmlFor="review-type">
                    合同类型
                  </label>
                  <input
                    id="review-type"
                    className="text-input"
                    value={contractType}
                    maxLength={40}
                    placeholder="例如：建设工程施工合同"
                    onChange={event => setContractType(event.target.value)}
                    disabled={busy}
                  />
                  <label className="field-label" htmlFor="review-focus">
                    审查重点
                  </label>
                  <textarea
                    id="review-focus"
                    className="text-input"
                    rows={3}
                    value={focusPoints}
                    placeholder="例如：付款条件、违约责任、解除权"
                    onChange={event => setFocusPoints(event.target.value)}
                    disabled={busy}
                  />
                </>
              )}

              {active.id === 'litigation-draft' && (
                <>
                  <label className="field-label" htmlFor="doc-type">
                    文书类型
                  </label>
                  <select
                    id="doc-type"
                    className="text-input"
                    value={docType}
                    onChange={event => setDocType(event.target.value)}
                    disabled={busy}
                  >
                    {DOC_TYPE_OPTIONS.map(option => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <label className="field-label" htmlFor="doc-parties">
                    当事人
                  </label>
                  <textarea
                    id="doc-parties"
                    className="text-input"
                    rows={2}
                    value={parties}
                    placeholder="原告：…；被告：…"
                    onChange={event => setParties(event.target.value)}
                    disabled={busy}
                  />
                  <label className="field-label" htmlFor="doc-claims">
                    诉讼请求
                  </label>
                  <textarea
                    id="doc-claims"
                    className="text-input"
                    rows={3}
                    value={claims}
                    placeholder="逐项列明诉讼请求"
                    onChange={event => setClaims(event.target.value)}
                    disabled={busy}
                  />
                  <label className="field-label" htmlFor="doc-facts">
                    事实与理由
                  </label>
                  <textarea
                    id="doc-facts"
                    className="text-input"
                    rows={4}
                    value={facts}
                    placeholder="按时间顺序陈述事实"
                    onChange={event => setFacts(event.target.value)}
                    disabled={busy}
                  />
                  <label className="field-label" htmlFor="doc-focus">
                    写作要点（可选）
                  </label>
                  <textarea
                    id="doc-focus"
                    className="text-input"
                    rows={2}
                    value={focusPoints}
                    onChange={event => setFocusPoints(event.target.value)}
                    disabled={busy}
                  />
                </>
              )}

              <div className="dialog-actions">
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => setActive(null)}
                  disabled={busy}
                >
                  取消
                </button>
                <button className="button primary" type="submit" disabled={busy}>
                  {busy ? '正在创建任务…' : '创建任务'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
