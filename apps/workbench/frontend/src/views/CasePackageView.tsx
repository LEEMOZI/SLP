/** D3 案件包：结构化导入导出（不含材料原件） */

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { CaseItem } from '../types';
import { IconBox } from '../icons';
import './CasePackageView.css';

export default function CasePackageView() {
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const result = await api.listCases(true);
      setCases(result.items);
      setSelectedId(current => current || result.items[0]?.id || '');
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '案件列表加载失败');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleExport() {
    if (!selectedId) return;
    try {
      const pkg = await api.exportCasePackage(selectedId);
      const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const caseName = cases.find(item => item.id === selectedId)?.name || 'case';
      anchor.href = url;
      anchor.download = `${caseName}-案件包.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice('已导出案件包（不含材料原件）');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '导出失败');
    }
  }

  async function handleImport(file: File) {
    try {
      const text = await file.text();
      const pkg = JSON.parse(text);
      const result = await api.importCasePackage(pkg);
      setNotice(
        `已导入「${result.case_name}」：期限 ${result.deadlines} 条，审查表单元格 ${result.cells} 个`,
      );
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '导入失败');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <main className="package-main">
      <div className="package-header">
        <h1 className="page-heading">
          <IconBox size={20} />
          案件包
        </h1>
        <p className="package-sub">导出或导入案件的结构化数据。不含材料原件与解析结果。</p>
      </div>

      {error && <div className="view-error" role="alert">{error}</div>}
      {notice && <div className="package-notice">{notice}</div>}

      <section className="package-block">
        <h3>导出</h3>
        <div className="package-row">
          <select className="text-input" value={selectedId} onChange={event => setSelectedId(event.target.value)}>
            {cases.length === 0 && <option value="">暂无案件</option>}
            {cases.map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <button className="btn-primary" type="button" onClick={() => void handleExport()} disabled={!selectedId}>
            导出 JSON
          </button>
        </div>
        <p className="package-hint">包含：案件基本信息、期限、审查表（含单元格与来源引用）。</p>
      </section>

      <section className="package-block">
        <h3>导入</h3>
        <div className="package-row">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            onChange={event => {
              const file = event.target.files?.[0];
              if (file) void handleImport(file);
            }}
          />
        </div>
        <p className="package-hint">同名案件会自动改名为「原名（导入）」，不会覆盖现有案件。</p>
      </section>
    </main>
  );
}
