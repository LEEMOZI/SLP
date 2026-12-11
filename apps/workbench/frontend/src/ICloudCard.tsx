/** iCloud 日历同步：期限单向推送（CalDAV） */

import { useEffect, useState } from 'react';
import { api } from './api';
import { IconCalendar } from './icons';

interface Props {
  onNotify: (message: string, isError?: boolean) => void;
}

export default function ICloudCard({ onNotify }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [appleId, setAppleId] = useState('');
  const [password, setPassword] = useState('');
  const [passwordHint, setPasswordHint] = useState('');
  const [calendarName, setCalendarName] = useState('SLP 期限');
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const config = await api.getICloudSettings();
        setEnabled(config.enabled);
        setAppleId(config.apple_id);
        setCalendarName(config.calendar_name);
        setPasswordHint(config.password_set ? config.password_hint : '');
        setLastSync(config.last_sync_at);
      } catch {
        onNotify('iCloud 配置读取失败', true);
      }
    })();
  }, [onNotify]);

  const payload = () => ({
    enabled,
    apple_id: appleId.trim(),
    calendar_name: calendarName.trim() || 'SLP 期限',
    ...(password.trim() ? { password: password.trim() } : {}),
  });

  async function save() {
    setBusy(true);
    try {
      const config = await api.saveICloudSettings(payload());
      setEnabled(config.enabled);
      setPassword('');
      setPasswordHint(config.password_set ? config.password_hint : '');
      onNotify('iCloud 配置已保存');
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '保存失败', true);
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setResult(null);
    try {
      await api.saveICloudSettings(payload());
      const res = await api.testICloud();
      setResult({ ok: true, message: `已连接日历：${res.calendar}` });
    } catch (cause) {
      setResult({ ok: false, message: cause instanceof Error ? cause.message : '连接失败' });
    } finally {
      setBusy(false);
    }
  }

  async function sync() {
    setBusy(true);
    setResult(null);
    try {
      const res = await api.syncICloud();
      setLastSync(res.last_sync_at);
      setResult({
        ok: res.failed.length === 0,
        message: `已同步 ${res.synced} 条${res.failed.length ? `，失败 ${res.failed.length} 条` : ''}`,
      });
    } catch (cause) {
      setResult({ ok: false, message: cause instanceof Error ? cause.message : '同步失败' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-card icloud-card">
      <div className="settings-card-head">
        <span className="settings-card-icon" aria-hidden="true"><IconCalendar size={18} /></span>
        <div className="settings-card-heading">
          <h2>iCloud 日历同步</h2>
          <p>把未完成期限推送为全天事件；需 Apple ID 的「App 专用密码」</p>
        </div>
        <span className={`settings-pill ${enabled ? 'ok' : 'muted'}`}>
          {enabled ? '已启用' : '未启用'}
        </span>
      </div>

      <div className="model-grid">
        <label className="model-field">
          <span>Apple ID</span>
          <input
            className="text-input"
            value={appleId}
            onChange={event => setAppleId(event.target.value)}
            placeholder="you@icloud.com"
            disabled={busy}
          />
        </label>
        <label className="model-field">
          <span>App 专用密码</span>
          <input
            className="text-input"
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            placeholder={passwordHint ? `已保存（${passwordHint}），留空不改` : 'xxxx-xxxx-xxxx-xxxx'}
            disabled={busy}
          />
        </label>
        <label className="model-field">
          <span>日历名称</span>
          <input
            className="text-input"
            value={calendarName}
            onChange={event => setCalendarName(event.target.value)}
            disabled={busy}
          />
        </label>
        <label className="model-field icloud-toggle">
          <span>启用同步</span>
          <label className="icloud-switch">
            <input
              type="checkbox"
              checked={enabled}
              onChange={event => setEnabled(event.target.checked)}
              disabled={busy}
            />
            <span>{enabled ? '已开启' : '已关闭'}</span>
          </label>
        </label>
      </div>

      {result && (
        <div className={`model-test ${result.ok ? 'ok' : 'bad'}`}>
          <strong>{result.message}</strong>
        </div>
      )}

      <p className="settings-hint">
        只做单向推送（SLP → iCloud），UID 固定，重复同步不会产生重复事件。
        {lastSync ? ` 上次同步：${lastSync.slice(0, 16).replace('T', ' ')}` : ''}
      </p>

      <div className="settings-card-actions">
        <button className="btn-secondary" type="button" onClick={() => void test()} disabled={busy}>
          测试连接
        </button>
        <button className="btn-secondary" type="button" onClick={() => void sync()} disabled={busy || !enabled}>
          立即同步
        </button>
        <button className="btn-primary" type="button" onClick={() => void save()} disabled={busy}>
          保存配置
        </button>
      </div>
    </section>
  );
}
