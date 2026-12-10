import { FormEvent, useState } from 'react';
import type { CaseItem, CaseUpdatePayload, ClientItem, Confidentiality } from './types';

interface Props {
  caseItem: CaseItem;
  clients: ClientItem[];
  busy: boolean;
  onSave: (payload: CaseUpdatePayload) => void;
  onClose: () => void;
}

const CONFIDENTIALITY_OPTIONS: Array<{ value: Confidentiality; label: string }> = [
  { value: 'normal', label: '普通' },
  { value: 'confidential', label: '保密' },
  { value: 'secret', label: '绝密' },
];

export default function CaseEditDialog({ caseItem, clients, busy, onSave, onClose }: Props) {
  const [caseNo, setCaseNo] = useState(caseItem.case_no);
  const [caseType, setCaseType] = useState(caseItem.case_type);
  const [jurisdiction, setJurisdiction] = useState(caseItem.jurisdiction);
  const [stage, setStage] = useState(caseItem.stage);
  const [leadUser, setLeadUser] = useState(caseItem.lead_user);
  const [opposingParty, setOpposingParty] = useState(caseItem.opposing_party);
  const [clientId, setClientId] = useState(caseItem.client_id ?? '');
  const [confidentiality, setConfidentiality] = useState<Confidentiality>(caseItem.confidentiality);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSave({
      case_no: caseNo.trim(),
      case_type: caseType.trim(),
      jurisdiction: jurisdiction.trim(),
      stage: stage.trim(),
      lead_user: leadUser.trim(),
      opposing_party: opposingParty.trim(),
      client_id: clientId || null,
      confidentiality,
    });
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="dialog dialog-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-case-title"
      >
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">CASE PROFILE</span>
            <h2 id="edit-case-title">编辑案件信息</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="关闭"
          >
            ×
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div>
              <label className="field-label" htmlFor="case-no">
                案件编号
              </label>
              <input
                id="case-no"
                className="text-input"
                value={caseNo}
                maxLength={80}
                onChange={event => setCaseNo(event.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="case-type">
                案件类型
              </label>
              <input
                id="case-type"
                className="text-input"
                value={caseType}
                maxLength={40}
                placeholder="如：建设工程施工合同"
                onChange={event => setCaseType(event.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="case-jurisdiction">
                管辖
              </label>
              <input
                id="case-jurisdiction"
                className="text-input"
                value={jurisdiction}
                maxLength={120}
                placeholder="如：上海市第一中级人民法院"
                onChange={event => setJurisdiction(event.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="case-stage">
                阶段
              </label>
              <input
                id="case-stage"
                className="text-input"
                value={stage}
                maxLength={40}
                placeholder="如：一审"
                onChange={event => setStage(event.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="case-lead">
                负责人
              </label>
              <input
                id="case-lead"
                className="text-input"
                value={leadUser}
                maxLength={80}
                onChange={event => setLeadUser(event.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="case-opposing">
                对方当事人
              </label>
              <input
                id="case-opposing"
                className="text-input"
                value={opposingParty}
                maxLength={160}
                onChange={event => setOpposingParty(event.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="case-client">
                关联客户
              </label>
              <select
                id="case-client"
                className="text-input"
                value={clientId}
                onChange={event => setClientId(event.target.value)}
                disabled={busy}
              >
                <option value="">未关联</option>
                {clients.map(client => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="case-confidentiality">
                保密级别
              </label>
              <select
                id="case-confidentiality"
                className="text-input"
                value={confidentiality}
                onChange={event => setConfidentiality(event.target.value as Confidentiality)}
                disabled={busy}
              >
                {CONFIDENTIALITY_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="field-help">案件名称创建后不可修改；客户可在「客户与联系人」中新建。</p>
          <div className="dialog-actions">
            <button className="button secondary" type="button" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button className="button primary" type="submit" disabled={busy}>
              {busy ? '正在保存…' : '保存'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
