import { FormEvent, useEffect, useState } from 'react';
import { api } from './api';
import type { ClientItem, ContactItem } from './types';

interface Props {
  /** 作为弹窗被关闭时调用；页面模式下不需要 */
  onClose?: () => void;
  onChanged: () => void;
  /** 页面模式：去掉遮罩与关闭按钮，按独立页面渲染 */
  asPage?: boolean;
}

export default function ClientsDialog({ onClose, onChanged, asPage = false }: Props) {
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [newName, setNewName] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactRole, setContactRole] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadClients(preferId?: string | null) {
    try {
      const result = await api.listClients();
      setClients(result.items);
      const target = preferId ?? selectedId ?? result.items[0]?.id ?? null;
      setSelectedId(target);
      if (target) {
        const loaded = await api.listContacts(target);
        setContacts(loaded.items);
      } else {
        setContacts([]);
      }
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '客户列表加载失败');
    }
  }

  useEffect(() => {
    void loadClients();
  }, []);

  async function handleSelect(clientId: string) {
    setSelectedId(clientId);
    try {
      const loaded = await api.listContacts(clientId);
      setContacts(loaded.items);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '联系人加载失败');
    }
  }

  async function handleCreateClient(event: FormEvent) {
    event.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    try {
      const created = await api.createClient(newName, newNotes);
      setNewName('');
      setNewNotes('');
      setNotice(`客户“${created.name}”已创建`);
      onChanged();
      await loadClients(created.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '客户创建失败');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateContact(event: FormEvent) {
    event.preventDefault();
    if (!selectedId || !contactName.trim()) return;
    setBusy(true);
    try {
      await api.createContact(selectedId, {
        name: contactName,
        role: contactRole,
        phone: contactPhone,
        email: contactEmail,
      });
      setContactName('');
      setContactRole('');
      setContactPhone('');
      setContactEmail('');
      setNotice('联系人已添加');
      const loaded = await api.listContacts(selectedId);
      setContacts(loaded.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '联系人添加失败');
    } finally {
      setBusy(false);
    }
  }

  const body = (
      <section
        className={asPage ? 'page-panel' : 'dialog dialog-wide'}
        role={asPage ? undefined : 'dialog'}
        aria-modal={asPage ? undefined : true}
        aria-labelledby="clients-title"
      >
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">CLIENTS & CONTACTS</span>
            <h2 id="clients-title">客户与联系人</h2>
          </div>
          {!asPage && (
            <button
              className="icon-button"
              type="button"
              onClick={onClose}
              disabled={busy}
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
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
              }}
              aria-label="关闭提示"
            >
              ×
            </button>
          </div>
        )}

        <div className="clients-layout">
          <div className="clients-column">
            <form onSubmit={event => void handleCreateClient(event)} className="inline-form">
              <input
                className="text-input"
                placeholder="新客户名称"
                value={newName}
                maxLength={160}
                onChange={event => setNewName(event.target.value)}
                disabled={busy}
              />
              <input
                className="text-input"
                placeholder="备注（可选）"
                value={newNotes}
                maxLength={2000}
                onChange={event => setNewNotes(event.target.value)}
                disabled={busy}
              />
              <button className="button primary" type="submit" disabled={busy || !newName.trim()}>
                添加客户
              </button>
            </form>
            <div className="client-list">
              {clients.length === 0 ? (
                <div className="empty-state compact">暂无客户。</div>
              ) : (
                clients.map(client => (
                  <button
                    type="button"
                    key={client.id}
                    className={`client-list-item ${selectedId === client.id ? 'selected' : ''}`}
                    onClick={() => void handleSelect(client.id)}
                  >
                    <strong>{client.name}</strong>
                    {client.notes && <span>{client.notes}</span>}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="contacts-column">
            <h3>
              联系人
              {selectedId ? `（${clients.find(item => item.id === selectedId)?.name ?? ''}）` : ''}
            </h3>
            {selectedId ? (
              <>
                <ul className="contact-list">
                  {contacts.length === 0 && <li className="empty-state compact">暂无联系人。</li>}
                  {contacts.map(contact => (
                    <li key={contact.id} className="contact-item">
                      <strong>{contact.name}</strong>
                      <span>
                        {[contact.role, contact.phone, contact.email].filter(Boolean).join(' · ') ||
                          '—'}
                      </span>
                    </li>
                  ))}
                </ul>
                <form onSubmit={event => void handleCreateContact(event)} className="inline-form">
                  <input
                    className="text-input"
                    placeholder="姓名"
                    value={contactName}
                    maxLength={80}
                    onChange={event => setContactName(event.target.value)}
                    disabled={busy}
                  />
                  <input
                    className="text-input"
                    placeholder="职务"
                    value={contactRole}
                    maxLength={80}
                    onChange={event => setContactRole(event.target.value)}
                    disabled={busy}
                  />
                  <input
                    className="text-input"
                    placeholder="电话"
                    value={contactPhone}
                    maxLength={40}
                    onChange={event => setContactPhone(event.target.value)}
                    disabled={busy}
                  />
                  <input
                    className="text-input"
                    placeholder="邮箱"
                    value={contactEmail}
                    maxLength={160}
                    onChange={event => setContactEmail(event.target.value)}
                    disabled={busy}
                  />
                  <button
                    className="button secondary"
                    type="submit"
                    disabled={busy || !contactName.trim()}
                  >
                    添加联系人
                  </button>
                </form>
              </>
            ) : (
              <div className="empty-state compact">先创建或选择左侧客户。</div>
            )}
          </div>
        </div>
      </section>
  );

  if (asPage) {
    return body;
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose?.();
      }}
    >
      {body}
    </div>
  );
}
