/** C1 审查表：字段提取与可溯源单元格 */

import { useCallback, useEffect, useState } from 'react';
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
    try {
      const detail = await api.getExtractionTable(tableId);
      setCells(detail.cells);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '表格内容加载失败');
    }
  }, []);

  useEffect(() => {
    void loadTables();
  }, [loadTables]);

  useEffect(() => {
    if (selectedId) void loadCells(selectedId);
    else setCells([]);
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
      await api.upsertExtractionCell(selectedId, {
        row_key: rowKey,
        row_label: label,
        column_key: columnKey,
        value,
      });
      await loadCells(selectedId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败');
    }
  }

  async function handleAddRow() {
    if (!selected || !rowLabel.trim()) return;
    const rowKey = `row-${Date.now()}`;
    await saveCell(rowKey, rowLabel.trim(), selected.columns[0]?.key || 'col_1', '');
    setRowLabel('');
  }

  const rows = Array.from(
    cells.reduce((map, cell) => {
      const entry = map.get(cell.row_key) || { label: cell.row_label, cells: new Map() };
      entry.cells.set(cell.column_key, cell);
      map.set(cell.row_key, entry);
      return map;
    }, new Map<string, { label: string; cells: Map<string, ExtractionCell> }>()),
  );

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

              <div className="extraction-grid-wrap">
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
                    {rows.map(([rowKey, row]) => (
                      <tr key={rowKey}>
                        <th scope="row">{row.label}</th>
                        {selected.columns.map(column => {
                          const cell = row.cells.get(column.key);
                          return (
                            <td key={column.key}>
                              <input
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
