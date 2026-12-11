/** 文件总览：本地上传 + 任务生成，只索引原文件，不复制 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { isTauri, loadConnection } from '../connection';
import type { FileEntry, FileEntryList } from '../types';
import { IconFile, IconSearch } from '../icons';
import './FilesView.css';

interface Props {
  onNotify: (message: string, isError?: boolean) => void;
}

type SourceTab = 'all' | 'upload' | 'generated';

const SOURCE_TABS: Array<{ value: SourceTab; label: string }> = [
  { value: 'all', label: '全部文件' },
  { value: 'upload', label: '本地上传' },
  { value: 'generated', label: '任务生成' },
];

/** 固定类型标签：与后端 EXT_GROUPS 对应 */
const TYPE_FILTERS = [
  { value: 'doc', label: 'DOC/DOCX' },
  { value: 'ppt', label: 'PPT/PPTX' },
  { value: 'xls', label: 'XLS/XLSX' },
  { value: 'pdf', label: 'PDF' },
  { value: 'wps', label: 'WPS' },
  { value: 'image', label: 'JPG/PNG' },
  { value: 'text', label: 'TXT/MD' },
];

const EXT_LABELS: Record<string, string> = {
  pdf: 'PDF',
  doc: 'DOC',
  docx: 'DOCX',
  ppt: 'PPT',
  pptx: 'PPTX',
  xls: 'XLS',
  xlsx: 'XLSX',
  wps: 'WPS',
  et: 'ET',
  dps: 'DPS',
  jpg: 'JPG',
  jpeg: 'JPEG',
  png: 'PNG',
  gif: 'GIF',
  webp: 'WEBP',
  md: 'MD',
  txt: 'TXT',
};

const EMPTY: FileEntryList = { items: [], total: 0, uploads: 0, generated: 0, exts: {} };

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

export default function FilesView({ onNotify }: Props) {
  const [data, setData] = useState<FileEntryList>(EMPTY);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<SourceTab>('all');
  const [ext, setExt] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const canOpen = isTauri() && loadConnection().mode === 'local';
  const remoteMode = isTauri() && loadConnection().mode === 'remote';

  const load = useCallback(async () => {
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setLoading(true);
    try {
      const result = await api.listFiles({ q: query.trim(), source, ext });
      if (seq !== requestSeq.current) return;
      setData(result);
      setError('');
    } catch (cause) {
      if (seq !== requestSeq.current) return;
      setError(cause instanceof Error ? cause.message : '文件列表加载失败');
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [query, source, ext]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), query.trim() ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, query]);

  async function handleOpen(item: FileEntry) {
    if (!item.available) {
      onNotify('原文件已不在存储路径，无法打开', true);
      return;
    }
    setBusyId(item.id);
    try {
      if (canOpen) {
        await api.openFile(item.id);
        onNotify(`已用默认应用打开：${item.name}`);
      } else {
        await api.downloadFile(item.id, item.filename);
        onNotify(remoteMode ? '已下载到本机；修改副本不会回写服务器' : `已下载：${item.filename}`);
      }
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '打开文件失败', true);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownload(item: FileEntry) {
    if (!item.available) {
      onNotify('原文件已不在存储路径，无法下载', true);
      return;
    }
    setBusyId(item.id);
    try {
      await api.downloadFile(item.id, item.filename);
      onNotify(`已下载：${item.filename}`);
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '下载失败', true);
    } finally {
      setBusyId(null);
    }
  }

  const typeTotal = Object.values(data.exts).reduce((sum, count) => sum + count, 0);
  const activeCounts: Record<SourceTab, number> = {
    all: data.uploads + data.generated,
    upload: data.uploads,
    generated: data.generated,
  };

  return (
    <div className="files-main">
      <header className="files-head">
        <div>
          <h1 className="page-heading">
            <IconFile size={20} />
            文件
          </h1>
          <p>跨任务汇总的本地上传与生成文件，点击直接用默认应用打开原文件。</p>
        </div>
        <div className="files-head-actions">
          <button
            className="files-refresh"
            type="button"
            onClick={() => void load()}
            disabled={loading}
          >
            刷新
          </button>
          <span className="files-count">{activeCounts.all} 个文件</span>
        </div>
      </header>

      <div className="files-toolbar">
        <label className="files-search">
          <IconSearch size={16} />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="搜索文件名、案件、类型或存储路径…"
            aria-label="搜索文件"
          />
          {query && (
            <button
              type="button"
              className="files-search-clear"
              onClick={() => setQuery('')}
              aria-label="清空搜索"
            >
              ×
            </button>
          )}
        </label>

        <div className="files-tabs" role="tablist" aria-label="文件来源">
          {SOURCE_TABS.map(tab => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={source === tab.value}
              className={`files-tab ${source === tab.value ? 'active' : ''}`}
              onClick={() => {
                setSource(tab.value);
                setExt('');
              }}
            >
              {tab.label}
              <span className="files-tab-count">{activeCounts[tab.value]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="files-types" aria-label="文件类型">
        <button
          type="button"
          className={`files-type ${ext === '' ? 'active' : ''}`}
          onClick={() => setExt('')}
        >
          全部类型
          <span>{typeTotal}</span>
        </button>
        {TYPE_FILTERS.map(filter => (
          <button
            key={filter.value}
            type="button"
            data-type={filter.value}
            className={`files-type ${ext === filter.value ? 'active' : ''}`}
            onClick={() => setExt(ext === filter.value ? '' : filter.value)}
          >
            {filter.label}
            <span>{data.exts[filter.value] ?? 0}</span>
          </button>
        ))}
      </div>

      {remoteMode && (
        <p className="files-hint">
          远程模式：文件保存在 Studio 上。点击“下载”把副本保存到本机，副本的修改不会回写服务器；如需直接编辑原文件，请在 Studio 本机使用。
        </p>
      )}
      {!isTauri() && (
        <p className="files-hint">浏览器预览仅支持下载；桌面应用内点击可直接用默认应用打开原文件。</p>
      )}

      {error && (
        <div className="view-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="files-empty">加载中…</div>
      ) : data.items.length === 0 ? (
        <div className="files-empty">
          {query || ext || source !== 'all'
            ? '没有匹配的文件'
            : '还没有文件：在案件材料中上传，或在研究摘要、合同审查等任务中导出后会出现在这里。'}
        </div>
      ) : (
        <div className="files-table-wrap">
          <table className="files-table">
            <thead>
              <tr>
                <th className="col-index">序号</th>
                <th>文件名称</th>
                <th className="col-type">文件类型</th>
                <th className="col-size">文件大小</th>
                <th className="col-date">修改日期</th>
                <th className="col-path">存储路径</th>
                <th className="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item, index) => (
                <tr key={item.id} className={`file-row ${item.available ? '' : 'missing'}`}>
                  <td className="files-index">{index + 1}</td>
                  <td className="files-name-cell">
                    <button
                      type="button"
                      className="file-open"
                      onClick={() => void handleOpen(item)}
                      disabled={busyId === item.id}
                      title={item.available ? '用默认应用打开原文件' : '原文件已不在存储路径'}
                    >
                      <span className="file-name">
                        <IconFile size={14} />
                        {item.name}
                        {item.version ? ` · v${item.version}` : ''}
                      </span>
                      <span className="file-sub">
                        <span className={`file-source ${item.source}`}>
                          {item.source === 'upload' ? '本地上传' : '任务生成'}
                        </span>
                        <span className="file-category">{item.category}</span>
                        {item.status && (
                          <span className={`file-status ${item.status}`}>
                            {item.status === 'official' ? '定稿' : '草稿'}
                          </span>
                        )}
                        <span className="file-case">{item.case_name}</span>
                        {!item.available && <span className="file-missing">原文件缺失</span>}
                      </span>
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="file-ext"
                      data-ext={item.ext}
                      onClick={() => setExt(item.type_group)}
                      title={`只看 ${EXT_LABELS[item.type_group] ?? item.type_group.toUpperCase()} 类型`}
                    >
                      {EXT_LABELS[item.ext] ?? item.ext.toUpperCase()}
                    </button>
                  </td>
                  <td className="files-size">{formatSize(item.size_bytes)}</td>
                  <td className="files-date">{formatTime(item.modified_at)}</td>
                  <td className="files-path" title={item.path || '原文件缺失'}>
                    {item.path || '—'}
                  </td>
                  <td className="files-actions">
                    {canOpen && (
                      <button
                        type="button"
                        className="file-btn primary"
                        onClick={() => void handleOpen(item)}
                        disabled={busyId === item.id || !item.available}
                      >
                        {busyId === item.id ? '打开中…' : '打开'}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`file-btn ${canOpen ? '' : 'primary'}`}
                      onClick={() => void handleDownload(item)}
                      disabled={busyId === item.id || !item.available}
                    >
                      {busyId === item.id && !canOpen ? '下载中…' : '下载'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
