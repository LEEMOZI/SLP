/** 客户与联系人：分类 → 列表 → 详情；按自然人 / 机构展示不同信息项 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { api, ApiRequestError } from '../api';
import { parseVCards } from '../contactsImport';
import { CLIENT_CATEGORIES, clientCategoryLabel } from '../clientCategories';
import type { CaseItem, ClientItem, ContactItem } from '../types';
import { IconContactBook, IconSearch, IconUsers } from '../icons';
import './ClientsView.css';

interface Props {
  /** 第二列选中的客户分类；空字符串表示全部 */
  category: string;
  onChanged?: () => void;
}

type EntityType = 'PERSON' | 'ORGANIZATION';

interface ClientForm {
  entityType: EntityType;
  name: string;
  category: string;
  idNumber: string;
  employer: string;
  legalCode: string;
  registeredAddress: string;
  contactPerson: string;
  address: string;
  phone: string;
  email: string;
  notes: string;
}

const ENTITY_LABELS: Record<EntityType, string> = {
  PERSON: '自然人',
  ORGANIZATION: '机构',
};

function emptyForm(category: string): ClientForm {
  return {
    entityType: 'ORGANIZATION',
    name: '',
    category: category || 'WORK_CLIENT',
    idNumber: '',
    employer: '',
    legalCode: '',
    registeredAddress: '',
    contactPerson: '',
    address: '',
    phone: '',
    email: '',
    notes: '',
  };
}

function formFromClient(client: ClientItem): ClientForm {
  return {
    entityType: client.entity_type === 'PERSON' ? 'PERSON' : 'ORGANIZATION',
    name: client.name,
    category: client.category,
    idNumber: client.id_number,
    employer: client.employer,
    legalCode: client.legal_code,
    registeredAddress: client.registered_address,
    contactPerson: client.contact_person,
    address: client.address,
    phone: client.phone,
    email: client.email,
    notes: client.notes,
  };
}

function payloadFromForm(form: ClientForm) {
  return {
    name: form.name.trim(),
    category: form.category,
    entity_type: form.entityType,
    id_number: form.idNumber.trim(),
    employer: form.employer.trim(),
    legal_code: form.legalCode.trim(),
    registered_address: form.registeredAddress.trim(),
    contact_person: form.contactPerson.trim(),
    address: form.address.trim(),
    phone: form.phone.trim(),
    email: form.email.trim(),
    notes: form.notes.trim(),
  };
}

function formatTime(value: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 16).replace('T', ' ');
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function EntityFields({
  form,
  onChange,
  disabled,
}: {
  form: ClientForm;
  onChange: (patch: Partial<ClientForm>) => void;
  disabled?: boolean;
}) {
  const person = form.entityType === 'PERSON';
  return (
    <div className="client-form-grid">
      <label>
        <span>主体类型</span>
        <select
          value={form.entityType}
          onChange={event => onChange({ entityType: event.target.value as EntityType })}
          disabled={disabled}
        >
          <option value="ORGANIZATION">机构</option>
          <option value="PERSON">自然人</option>
        </select>
      </label>
      <label>
        <span>分类</span>
        <select
          value={form.category}
          onChange={event => onChange({ category: event.target.value })}
          disabled={disabled}
        >
          {CLIENT_CATEGORIES.map(item => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>

      <label className="full">
        <span>{person ? '姓名' : '机构名称'}</span>
        <input
          className="text-input"
          value={form.name}
          onChange={event => onChange({ name: event.target.value })}
          placeholder={person ? '自然人姓名' : '机构全称'}
          maxLength={160}
          disabled={disabled}
        />
      </label>

      {person ? (
        <>
          <label>
            <span>身份证号码</span>
            <input
              className="text-input"
              value={form.idNumber}
              onChange={event => onChange({ idNumber: event.target.value })}
              maxLength={40}
              disabled={disabled}
            />
          </label>
          <label>
            <span>工作单位</span>
            <input
              className="text-input"
              value={form.employer}
              onChange={event => onChange({ employer: event.target.value })}
              maxLength={160}
              disabled={disabled}
            />
          </label>
        </>
      ) : (
        <>
          <label>
            <span>统一社会组织信用代码</span>
            <input
              className="text-input"
              value={form.legalCode}
              onChange={event => onChange({ legalCode: event.target.value })}
              maxLength={40}
              disabled={disabled}
            />
          </label>
          <label>
            <span>住所地</span>
            <input
              className="text-input"
              value={form.registeredAddress}
              onChange={event => onChange({ registeredAddress: event.target.value })}
              maxLength={300}
              disabled={disabled}
            />
          </label>
          <label>
            <span>联系人</span>
            <input
              className="text-input"
              value={form.contactPerson}
              onChange={event => onChange({ contactPerson: event.target.value })}
              maxLength={80}
              disabled={disabled}
            />
          </label>
        </>
      )}

      <label>
        <span>{person ? '电话' : '联系电话'}</span>
        <input
          className="text-input"
          value={form.phone}
          onChange={event => onChange({ phone: event.target.value })}
          maxLength={40}
          disabled={disabled}
        />
      </label>
      <label>
        <span>电子邮箱</span>
        <input
          className="text-input"
          value={form.email}
          onChange={event => onChange({ email: event.target.value })}
          maxLength={160}
          disabled={disabled}
        />
      </label>
      <label className="full">
        <span>联系地址</span>
        <input
          className="text-input"
          value={form.address}
          onChange={event => onChange({ address: event.target.value })}
          maxLength={300}
          disabled={disabled}
        />
      </label>
      <label className="full">
        <span>备注</span>
        <textarea
          className="text-input"
          value={form.notes}
          onChange={event => onChange({ notes: event.target.value })}
          rows={2}
          maxLength={2000}
          disabled={disabled}
        />
      </label>
    </div>
  );
}

export default function ClientsView({ category, onChanged }: Props) {
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [allCases, setAllCases] = useState<CaseItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [query, setQuery] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<ClientForm>(() => emptyForm(category));
  const [editForm, setEditForm] = useState<ClientForm | null>(null);
  const [showCasePicker, setShowCasePicker] = useState(false);
  const [caseSelection, setCaseSelection] = useState<string[]>([]);
  const [caseQuery, setCaseQuery] = useState('');
  const [caseBusy, setCaseBusy] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactRole, setContactRole] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const importInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (preferId?: string | null) => {
      setLoading(true);
      try {
        const result = await api.listClients(category || undefined);
        setClients(result.items);
        const target =
          preferId && result.items.some(item => item.id === preferId)
            ? preferId
            : (result.items[0]?.id ?? null);
        setSelectedId(target);
        setContacts(target ? (await api.listContacts(target)).items : []);
        setError('');
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '客户列表加载失败');
      } finally {
        setLoading(false);
      }
    },
    [category],
  );

  useEffect(() => {
    setCreateForm(emptyForm(category));
    setEditForm(null);
    void load();
  }, [category, load]);

  const loadCases = useCallback(async () => {
    try {
      const result = await api.listCases(true);
      setAllCases(result.items);
    } catch {
      setAllCases([]);
    }
  }, []);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  const selected = clients.find(item => item.id === selectedId) ?? null;
  const linkedCases = selected
    ? allCases.filter(item => item.client_id === selected.id)
    : [];
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? clients.filter(item =>
        `${item.name} ${item.notes} ${item.phone} ${item.id_number} ${item.legal_code} ${item.contact_person}`
          .toLowerCase()
          .includes(needle),
      )
    : clients;

  async function handleSelect(clientId: string) {
    setSelectedId(clientId);
    setEditForm(null);
    resetContactForm();
    try {
      setContacts((await api.listContacts(clientId)).items);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '联系人加载失败');
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    const payload = payloadFromForm(createForm);
    if (!payload.name) return;
    setBusy(true);
    try {
      const created = await api.createClient(payload);
      setCreateForm(emptyForm(category));
      setShowCreate(false);
      setNotice(`已创建：${created.name}`);
      setError('');
      await load(created.id);
      onChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '创建失败');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(event: FormEvent) {
    event.preventDefault();
    if (!selected || !editForm) return;
    const payload = payloadFromForm(editForm);
    if (!payload.name) return;
    setBusy(true);
    try {
      const updated = await api.updateClient(selected.id, payload);
      setEditForm(null);
      setNotice(`已保存：${updated.name}`);
      setError('');
      await load(updated.id);
      onChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateContact(event: FormEvent) {
    event.preventDefault();
    if (!selected || !contactName.trim()) return;
    setBusy(true);
    try {
      if (editingContactId) {
        await api.updateContact(selected.id, editingContactId, {
          name: contactName,
          role: contactRole,
          phone: contactPhone,
          email: contactEmail,
        });
        setNotice('联系人已更新');
      } else {
        await api.createContact(selected.id, {
          name: contactName,
          role: contactRole,
          phone: contactPhone,
          email: contactEmail,
        });
        setNotice('联系人已添加');
      }
      resetContactForm();
      setContacts((await api.listContacts(selected.id)).items);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '联系人保存失败');
    } finally {
      setBusy(false);
    }
  }

  function resetContactForm() {
    setEditingContactId(null);
    setContactName('');
    setContactRole('');
    setContactPhone('');
    setContactEmail('');
  }

  function startEditContact(contact: ContactItem) {
    setEditingContactId(contact.id);
    setContactName(contact.name);
    setContactRole(contact.role);
    setContactPhone(contact.phone);
    setContactEmail(contact.email);
  }

  async function handleDeleteContact(contact: ContactItem) {
    if (!selected) return;
    if (!window.confirm(`确定删除联系人「${contact.name}」？`)) return;
    setBusy(true);
    try {
      await api.deleteContact(selected.id, contact.id);
      if (editingContactId === contact.id) resetContactForm();
      setContacts((await api.listContacts(selected.id)).items);
      setNotice('联系人已删除');
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '联系人删除失败');
    } finally {
      setBusy(false);
    }
  }

  function openCasePicker() {
    setCaseSelection(
      linkedCases.filter(item => !item.archived_at).map(item => item.id),
    );
    setCaseQuery('');
    setShowCasePicker(true);
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.(vcf|vcard)$/i.test(file.name)) {
      setError('请选择 vCard 通讯录文件（.vcf 或 .vcard）');
      return;
    }

    setImporting(true);
    setError('');
    setNotice('');
    try {
      const contacts = parseVCards(await file.text());
      if (contacts.length === 0) {
        setError('未从通讯录文件中解析到联系人');
        return;
      }

      const targetCategory = category || 'OTHER';
      let created = 0;
      let skipped = 0;
      let failed = 0;
      let firstId: string | null = null;

      for (const contact of contacts) {
        try {
          const client = await api.createClient({
            name: contact.name,
            category: targetCategory,
            entity_type: contact.entityType,
            phone: contact.phone,
            email: contact.email,
            address: contact.address,
            employer: contact.employer,
            notes: contact.notes,
          });
          created += 1;
          firstId ??= client.id;
        } catch (cause) {
          if (cause instanceof ApiRequestError && cause.status === 409) skipped += 1;
          else failed += 1;
        }
      }

      await load(firstId);
      onChanged?.();
      const parts = [`已导入 ${created} 位联系人`];
      if (skipped) parts.push(`跳过 ${skipped} 位重复`);
      if (failed) parts.push(`${failed} 位失败`);
      setNotice(parts.join('，'));
    } catch (cause) {
      setError(`通讯录导入失败：${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setImporting(false);
    }
  }

  async function handleSaveCaseLinks() {
    if (!selected) return;
    setCaseBusy(true);
    try {
      for (const item of allCases) {
        if (item.archived_at) continue;
        const wasLinked = item.client_id === selected.id;
        const willLink = caseSelection.includes(item.id);
        if (wasLinked === willLink) continue;
        await api.updateCase(item.id, {
          client_id: willLink ? selected.id : null,
        });
      }
      await loadCases();
      setShowCasePicker(false);
      setNotice('关联案件已更新');
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '关联案件保存失败');
    } finally {
      setCaseBusy(false);
    }
  }

  const isPerson = selected?.entity_type === 'PERSON';
  const caseNeedle = caseQuery.trim().toLowerCase();
  const caseOptions = caseNeedle
    ? allCases.filter(item =>
        `${item.name} ${item.case_no} ${item.client_name ?? ''}`
          .toLowerCase()
          .includes(caseNeedle),
      )
    : allCases;

  return (
    <div className="clients-view">
      <aside className="clients-list-panel">
        <div className="clients-panel-head">
          <span className="eyebrow">CONTACTS</span>
          <div className="clients-title-row">
            <h2>
              <IconUsers size={18} />
              {category ? clientCategoryLabel(category) : '全部联系人'}
            </h2>
            <span className="clients-count">{clients.length}</span>
            <button
              className="clients-import-btn"
              type="button"
              onClick={() => importInputRef.current?.click()}
              disabled={importing}
              title="导入通讯录（.vcf）"
            >
              {importing ? (
                <span className="clients-import-spinner" aria-hidden="true" />
              ) : (
                <IconContactBook size={13} />
              )}
              {importing ? '导入中…' : '导入通讯录'}
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".vcf,.vcard,text/vcard,text/x-vcard"
              hidden
              onChange={event => void handleImport(event)}
            />
          </div>
        </div>

        <div className="clients-search">
          <IconSearch size={15} />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="搜索名称、电话或证件号…"
            aria-label="搜索联系人"
          />
        </div>

        <button
          className="clients-new-btn"
          type="button"
          onClick={() => setShowCreate(value => !value)}
        >
          ＋ 新建联系人/机构
        </button>

        {showCreate && (
          <form className="clients-create-form" onSubmit={event => void handleCreate(event)}>
            <EntityFields
              form={createForm}
              onChange={patch => setCreateForm(current => ({ ...current, ...patch }))}
              disabled={busy}
            />
            <div className="clients-form-actions">
              <button className="btn-secondary" type="button" onClick={() => setShowCreate(false)}>
                取消
              </button>
              <button
                className="btn-primary"
                type="submit"
                disabled={busy || !createForm.name.trim()}
              >
                创建
              </button>
            </div>
          </form>
        )}

        <div className="clients-list">
          {loading ? (
            <div className="clients-empty compact">加载中…</div>
          ) : visible.length === 0 ? (
            <div className="clients-empty compact">
              {needle ? '没有匹配的联系人' : '该分类下暂无联系人'}
            </div>
          ) : (
            visible.map(item => (
              <button
                key={item.id}
                type="button"
                className={`clients-list-item ${item.id === selectedId ? 'selected' : ''}`}
                onClick={() => void handleSelect(item.id)}
              >
                <span className="clients-item-name">{item.name}</span>
                <span className="clients-item-meta">
                  {ENTITY_LABELS[item.entity_type === 'PERSON' ? 'PERSON' : 'ORGANIZATION']} ·{' '}
                  {clientCategoryLabel(item.category)}
                </span>
                {(item.phone || item.contact_person) && (
                  <span className="clients-item-notes">
                    {item.phone || item.contact_person}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </aside>

      <section className="client-detail-panel" aria-label="联系人详情">
        {error && (
          <div className="view-error" role="alert">
            {error}
          </div>
        )}
        {notice && <div className="clients-notice">{notice}</div>}

        {selected ? (
          <>
            <header className="client-detail-head">
              <div>
                <span className="eyebrow">CONTACT DETAIL</span>
                <div className="client-name-row">
                  <h1>{selected.name}</h1>
                  {!editForm && (
                    <button
                      className="btn-secondary client-action-btn"
                      type="button"
                      onClick={() => setEditForm(formFromClient(selected))}
                    >
                      编辑信息
                    </button>
                  )}
                </div>
                <div className="client-detail-meta">
                  <span className="client-category-badge">
                    {ENTITY_LABELS[isPerson ? 'PERSON' : 'ORGANIZATION']}
                  </span>
                  <span className="client-category-badge">{clientCategoryLabel(selected.category)}</span>
                  <span>创建 {formatTime(selected.created_at)}</span>
                  <span>更新 {formatTime(selected.updated_at)}</span>
                </div>
              </div>
            </header>

            {editForm ? (
              <form className="client-edit-form" onSubmit={event => void handleSaveEdit(event)}>
                <EntityFields
                  form={editForm}
                  onChange={patch => setEditForm(current => (current ? { ...current, ...patch } : current))}
                  disabled={busy}
                />
                <div className="clients-form-actions">
                  <button className="btn-secondary" type="button" onClick={() => setEditForm(null)}>
                    取消
                  </button>
                  <button
                    className="btn-primary"
                    type="submit"
                    disabled={busy || !editForm.name.trim()}
                  >
                    保存修改
                  </button>
                </div>
              </form>
            ) : (
              <>
                <dl className="client-info-grid">
                {isPerson ? (
                  <>
                    <div>
                      <dt>姓名</dt>
                      <dd>{selected.name}</dd>
                    </div>
                    <div>
                      <dt>身份证号码</dt>
                      <dd>{selected.id_number || '—'}</dd>
                    </div>
                    <div>
                      <dt>工作单位</dt>
                      <dd>{selected.employer || '—'}</dd>
                    </div>
                    <div>
                      <dt>电话</dt>
                      <dd>{selected.phone || '—'}</dd>
                    </div>
                    <div>
                      <dt>电子邮箱</dt>
                      <dd>{selected.email || '—'}</dd>
                    </div>
                    <div className="full">
                      <dt>联系地址</dt>
                      <dd>{selected.address || '—'}</dd>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <dt>机构名称</dt>
                      <dd>{selected.name}</dd>
                    </div>
                    <div>
                      <dt>统一社会组织信用代码</dt>
                      <dd>{selected.legal_code || '—'}</dd>
                    </div>
                    <div>
                      <dt>住所地</dt>
                      <dd>{selected.registered_address || '—'}</dd>
                    </div>
                    <div>
                      <dt>联系人</dt>
                      <dd>{selected.contact_person || '—'}</dd>
                    </div>
                    <div>
                      <dt>联系电话</dt>
                      <dd>{selected.phone || '—'}</dd>
                    </div>
                    <div>
                      <dt>电子邮箱</dt>
                      <dd>{selected.email || '—'}</dd>
                    </div>
                    <div className="full">
                      <dt>联系地址</dt>
                      <dd>{selected.address || '—'}</dd>
                    </div>
                  </>
                )}
                <div className="full">
                  <dt>备注</dt>
                  <dd>{selected.notes || '—'}</dd>
                </div>
              </dl>
              </>
            )}

            <section className="client-related-cases">
              <div className="client-related-head">
                <h3>
                  关联案件
                  <span className="clients-count">{linkedCases.length}</span>
                </h3>
                <button
                  className="btn-secondary client-action-btn"
                  type="button"
                  onClick={openCasePicker}
                >
                  选择案件
                </button>
              </div>
              {linkedCases.length === 0 ? (
                <div className="clients-empty compact">暂未关联案件。</div>
              ) : (
                <div className="client-case-chips">
                  {linkedCases.map(item => (
                    <span
                      key={item.id}
                      className="client-case-chip"
                      title={item.case_no || item.name}
                    >
                      {item.name}
                      {item.archived_at && <em>已归档</em>}
                    </span>
                  ))}
                </div>
              )}
            </section>

            {!isPerson && (
              <>
                <hr className="client-section-divider" />
                <section className="client-detail-block">
                  <div className="client-related-head">
                    <h3>
                      附加联系人
                      <span className="clients-count">{contacts.length}</span>
                    </h3>
                    <div className="client-contact-form-actions">
                      {editingContactId && (
                        <button
                          className="btn-secondary client-action-btn"
                          type="button"
                          onClick={resetContactForm}
                          disabled={busy}
                        >
                          取消
                        </button>
                      )}
                      <button
                        className="btn-secondary client-action-btn"
                        type="submit"
                        form="client-contact-form"
                        disabled={busy || !contactName.trim()}
                      >
                        {editingContactId ? '保存修改' : '添加联系人'}
                      </button>
                    </div>
                  </div>
                  {contacts.length === 0 ? (
                    <div className="clients-empty compact">暂无附加联系人，可在下方添加。</div>
                  ) : (
                    <ul className="client-contact-list">
                      {contacts.map(contact => (
                        <li key={contact.id} className="client-contact-card">
                          <div className="client-contact-head">
                            <div className="client-contact-name">
                              <strong>{contact.name}</strong>
                              <span>{contact.role || '—'}</span>
                            </div>
                            <div className="client-contact-actions">
                              <button
                                type="button"
                                className="client-contact-action"
                                onClick={() => startEditContact(contact)}
                              >
                                编辑
                              </button>
                              <button
                                type="button"
                                className="client-contact-action danger"
                                onClick={() => void handleDeleteContact(contact)}
                              >
                                删除
                              </button>
                            </div>
                          </div>
                          <div className="client-contact-meta">
                            <span>{contact.phone || '无电话'}</span>
                            <span>{contact.email || '无邮箱'}</span>
                          </div>
                          {contact.notes && <p>{contact.notes}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <form
                  id="client-contact-form"
                  className="client-contact-form"
                  onSubmit={event => void handleCreateContact(event)}
                >
                  <div className="client-contact-grid">
                    <input
                      className="text-input"
                      value={contactName}
                      onChange={event => setContactName(event.target.value)}
                      placeholder="姓名"
                      maxLength={80}
                      disabled={busy}
                    />
                    <input
                      className="text-input"
                      value={contactRole}
                      onChange={event => setContactRole(event.target.value)}
                      placeholder="职务"
                      maxLength={80}
                      disabled={busy}
                    />
                    <input
                      className="text-input"
                      value={contactPhone}
                      onChange={event => setContactPhone(event.target.value)}
                      placeholder="电话"
                      maxLength={40}
                      disabled={busy}
                    />
                    <input
                      className="text-input"
                      value={contactEmail}
                      onChange={event => setContactEmail(event.target.value)}
                      placeholder="邮箱"
                      maxLength={160}
                      disabled={busy}
                    />
                  </div>
                </form>
              </>
            )}
          </>
        ) : (
          <div className="clients-empty">选择左侧联系人查看详细信息</div>
        )}
      </section>

      {showCasePicker && selected && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setShowCasePicker(false);
          }}
        >
          <section
            className="dialog client-case-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="client-case-title"
          >
            <div className="dialog-heading">
              <div>
                <span className="eyebrow">RELATED CASES</span>
                <h2 id="client-case-title">关联案件</h2>
              </div>
              <button
                className="icon-button"
                type="button"
                onClick={() => setShowCasePicker(false)}
                aria-label="关闭"
              >
                ×
              </button>
            </div>
            <p className="client-case-desc">
              勾选与「{selected.name}」相关的案件；已被其他客户关联的案件会改挂到当前联系人。
            </p>
            <input
              className="text-input"
              value={caseQuery}
              onChange={event => setCaseQuery(event.target.value)}
              placeholder="搜索案件名称或案号…"
              aria-label="搜索案件"
            />
            <div className="client-case-options">
              {caseOptions.length === 0 ? (
                <div className="clients-empty compact">没有匹配的案件。</div>
              ) : (
                caseOptions.map(item => (
                  <label
                    key={item.id}
                    className={`client-case-option ${item.archived_at ? 'disabled' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={caseSelection.includes(item.id)}
                      disabled={Boolean(item.archived_at) || caseBusy}
                      onChange={event =>
                        setCaseSelection(current =>
                          event.target.checked
                            ? [...current, item.id]
                            : current.filter(id => id !== item.id),
                        )
                      }
                    />
                    <span className="client-case-text">
                      <strong>{item.name}</strong>
                      <small>
                        {item.case_no || '无案号'} ·{' '}
                        {item.client_name ? `当前：${item.client_name}` : '未关联客户'}
                      </small>
                    </span>
                    {item.archived_at && <em>已归档</em>}
                  </label>
                ))
              )}
            </div>
            <div className="quick-dialog-actions">
              <button
                className="btn-secondary"
                type="button"
                onClick={() => setShowCasePicker(false)}
                disabled={caseBusy}
              >
                取消
              </button>
              <button
                className="btn-primary"
                type="button"
                onClick={() => void handleSaveCaseLinks()}
                disabled={caseBusy}
              >
                {caseBusy ? '保存中…' : '保存关联'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
