/** C1 审查表：字段提取与可溯源单元格 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { ExtractionCell, ExtractionTable } from '../types';
import { IconTable } from '../icons';
import './ExtractionTablesView.css';

interface Props {
  caseId: string;
  archived: boolean;
}

const DEFAULT_COLUMNS = '金额|amount, 履行期|term';

export default function ExtractionTablesView({ caseId, archived }: Props) {
  const [missingOnly, setMissingOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [loadedTable, setLoadedTable] = useState('');
  const latest = useRef(0);
  const [tables, setTables] = useState<ExtractionTable[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cells, setCells] = useState<ExtractionCell[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [name, setName] = useState('');
  const [columnDraft, setColumnDraft] = useState(DEFAULT_COLUMNS);
  const [rowLabel, setRowLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const selected = tables.find(table => table.id === selectedId) || null;

  const loadTables = useCallback(async () => {
    try {
      const list = await api.listExtractionTables(caseId);
      setTables(list);
      setSelectedId(current => current ?? list[0]?.id ?? null);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '审查表加载失败');
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  const loadCells = useCallback(async (tableId: string) => {
    const request = ++latest.current;
    try {
      const detail = await api.getExtractionTable(tableId);
      if (request !== latest.current) return;
      setLoadedTable(tableId);
      setCells(detail.cells);
      setError('');
    } catch (cause) {
      if (request === latest.current) setError(cause instanceof Error ? cause.message : '表格内容加载失败');
    }
  }, []);

  useEffect(() => {
    void loadTables();
  }, [loadTables]);

  useEffect(() => {
    setQuery('');
    setMissingOnly(false);
    if (selectedId) void loadCells(selectedId);
    else setCells([]);
    return () => { latest.current++; };
  }, [selectedId, loadCells]);

  function parseColumns(): Array<{ key: string; label: string }> {
    return columnDraft
      .split(',')
      .map(part => part.trim())
      .filter(Boolean)
      .map((part, index) => {
        const [label, key] = part.split('|').map(value => value.trim());
        return { key: key || `col_${index + 1}`, label: label || key || `字段${index + 1}` };
      });
  }

  async function handleCreate() {
    const columns = parseColumns();
    if (new Set(columns.map(c => c.key)).size !== columns.length) {
      setError('字段标识不能重复');
      return;
    }
    if (!name.trim() || columns.length === 0) {
      setError('请填写表名与至少一个字段');
      return;
    }
    setBusy(true);
    try {
      const created = await api.createExtractionTable(caseId, { name: name.trim(), columns });
      setName('');
      setNotice(`已创建「${created.name}」`);
      await loadTables();
      setSelectedId(created.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '创建失败');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(tableId: string) {
    if (!window.confirm('删除该审查表？')) return;
    try {
      await api.deleteExtractionTable(tableId);
      if (selectedId === tableId) setSelectedId(null);
      await loadTables();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '删除失败');
    }
  }

  async function saveCell(rowKey: string, label: string, columnKey: string, value: string) {
    if (!selectedId) return;
    try {
      const revision = latest.current;
      const origin = cells.find(c => c.row_key === rowKey && c.column_key === columnKey);
      const saved = await api.upsertExtractionCell(selectedId, {
        row_key: rowKey,
        row_label: label,
        column_key: columnKey,
        value,
        source_id: origin?.source_id ?? undefined,
        locator: origin?.locator ?? undefined,
      });
      setCells(previous => {
        if (latest.current !== revision) return previous;
        const index = previous.findIndex(c => c.row_key === rowKey && c.column_key === columnKey);
        return index < 0 ? [...previous, saved] : previous.map((cell, i) => i === index ? saved : cell);
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败');
    }
  }

  async function handleAddRow() {
    if (loadedTable !== selectedId || !selected || !rowLabel.trim()) return;
    const rowKey = `row-${Date.now()}`;
    await saveCell(rowKey, rowLabel.trim(), selected.columns[0]?.key || 'col_1', '');
    setRowLabel('');
  }

  const rows = Array.from(
    (loadedTable === selectedId ? cells : []).reduce((map, cell) => {
      const entry = map.get(cell.row_key) || { label: cell.row_label, cells: new Map() };
      entry.cells.set(cell.column_key, cell);
      map.set(cell.row_key, entry);
      return map;
    }, new Map<string, { label: string; cells: Map<string, ExtractionCell> }>()),
  );

  const gaps = (row: typeof rows[number][1]) =>
    selected?.columns.filter(column => !row.cells.get(column.key)?.value?.trim()).length ?? 0;
  const empty = rows.reduce((count, [, row]) => count + gaps(row), 0);
  const visible = rows.filter(([, row]) =>
    (!missingOnly || gaps(row) > 0) &&
    [row.label, ...Array.from(row.cells.values(), c => c.value)]
      .some(text => text?.toLowerCase().includes(query.trim().toLowerCase())));
  if (loading) {
    return <div className="extraction-loading">加载中…</div>;
  }

  return (
    <div className="extraction-main">
      <div className="extraction-header">
        <h2 className="page-heading">
          <IconTable size={20} />
          审查表
        </h2>
        <span className="extraction-sub">按字段横向对比多份材料，每格可回溯来源</span>
      </div>

      {error && <div className="view-error" role="alert">{error}</div>}
      {notice && <div className="extraction-notice">{notice}</div>}

      <div className="extraction-layout">
        <aside className="extraction-sidebar">
          {!archived && (
            <div className="extraction-create">
              <select className="text-input" aria-label="套用字段模板" value="" disabled={busy}
                onChange={e => setColumnDraft(e.target.value)}>
                <option value="" disabled>套用字段模板</option>
                <option value="相对方|party, 金额|amount, 履行期限|term, 违约责任|liability, 争议解决|forum">合同条款对比</option>
                <option value="形成日期|date, 提交方|party, 证明目的|purpose, 原文摘录|quote, 页码|page">诉讼证据目录</option>
              </select>
              <input
                className="text-input"
                placeholder="表名，如：合同关键条款"
                value={name}
                onChange={event => setName(event.target.value)}
                disabled={busy}
              />
              <input
                className="text-input"
                placeholder="字段（标签|key，逗号分隔）"
                value={columnDraft}
                onChange={event => setColumnDraft(event.target.value)}
                disabled={busy}
              />
              <button className="btn-primary" type="button" onClick={() => void handleCreate()} disabled={busy}>
                新建审查表
              </button>
            </div>
          )}

          <ul className="extraction-table-list">
            {tables.length === 0 && <li className="extraction-empty">暂无审查表</li>}
            {tables.map(table => (
              <li key={table.id}>
                <button
                  type="button"
                  className={`extraction-table-item ${selectedId === table.id ? 'active' : ''}`}
                  onClick={() => setSelectedId(table.id)}
                >
                  <span className="extraction-table-name">{table.name}</span>
                  <span className="extraction-table-meta">{table.columns.length} 个字段</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="extraction-canvas">
          {!selected ? (
            <div className="extraction-empty">选择或新建一张审查表</div>
          ) : (
            <>
              <div className="extraction-canvas-header">
                <h3>{selected.name}</h3>
                {!archived && (
                  <button className="btn-danger" type="button" onClick={() => void handleDelete(selected.id)}>
                    删除
                  </button>
                )}
              </div>

              <div className="review-filters">
                <input className="text-input" type="search" placeholder="搜索材料或字段内容" value={query}
                  onChange={event => setQuery(event.target.value)} />
                <label><input type="checkbox" checked={missingOnly} onChange={event => setMissingOnly(event.target.checked)} /> 仅看缺项</label>
                <span aria-live="polite">显示 {visible.length} / {rows.length} 行 · 全表 {empty} 格待补</span>
              </div>
              <div className="extraction-grid-wrap" key={selected.id}>
                <table className="extraction-grid">
                  <thead>
                    <tr>
                      <th>材料 / 文档</th>
                      {selected.columns.map(column => (
                        <th key={column.key}>{column.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={selected.columns.length + 1} className="extraction-empty-cell">
                          暂无数据行，先在下方添加一行
                        </td>
                      </tr>
                    )}
                    {rows.length > 0 && !visible.length && <tr><td colSpan={selected.columns.length + 1}>没有符合条件的材料</td></tr>}
                    {visible.map(([rowKey, row]) => (
                      <tr key={rowKey}>
                        <th scope="row">{row.label}</th>
                        {selected.columns.map(column => {
                          const cell = row.cells.get(column.key);
                          return (
                            <td key={column.key}>
                              <input
                                aria-label={row.label + ' · ' + column.label}
                                placeholder="待补"
                                className="extraction-cell-input"
                                defaultValue={cell?.value ?? ''}
                                disabled={archived}
                                onBlur={event => {
                                  const next = event.target.value;
                                  if (next !== (cell?.value ?? '')) {
                                    void saveCell(rowKey, row.label, column.key, next);
                                  }
                                }}
                              />
                              {cell?.source_id && (
                                <span className="extraction-source" title={cell.source_id}>
                                  有来源
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {!archived && (
                <div className="extraction-add-row">
                  <input
                    className="text-input"
                    placeholder="新增一行：材料或文档名称"
                    value={rowLabel}
                    onChange={event => setRowLabel(event.target.value)}
                  />
                  <button className="btn-secondary" type="button" onClick={() => void handleAddRow()}>
                    添加行
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
