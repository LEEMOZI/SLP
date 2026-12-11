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

const EXT_LABELS: Record<string, string> = {
  pdf: 'PDF',
  docx: 'DOCX',
  md: 'MD',
  txt: 'TXT',
};

const EXT_CHIP_LABELS: Record<string, string> = {
  pdf: 'PDF',
  docx: 'Word',
  md: 'Markdown',
  txt: '文本',
};

const EXT_ORDER = ['pdf', 'docx', 'md', 'txt'];

const EMPTY: FileEntryList = { items: [], total: 0, uploads: 0, generated: 0, exts: {} };

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(value: string): string {
  return value ? value.slice(0, 16).replace('T', ' ') : '';
}

function sortExts(exts: Record<string, number>): string[] {
  return Object.keys(exts).sort((a, b) => {
    const left = EXT_ORDER.indexOf(a);
    const right = EXT_ORDER.indexOf(b);
    if (left !== -1 || right !== -1) {
      return (left === -1 ? EXT_ORDER.length : left) - (right === -1 ? EXT_ORDER.length : right);
    }
    return a.localeCompare(b);
  });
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

  const extOptions = sortExts(data.exts);
  const typeTotal = extOptions.reduce((sum, key) => sum + data.exts[key], 0);
  const activeCounts: Record<SourceTab, number> = {
    all: data.uploads + data.generated,
    upload: data.uploads,
    generated: data.generated,
  };

  return (
    <div className="files-main">
      <header className="files-head">
        <div>
          <h1>文件</h1>
          <p>跨任务汇总的本地上传与生成文件，点击直接用默认应用打开原文件。</p>
        </div>
        <span className="files-count">{activeCounts.all} 个文件</span>
      </header>

      <div className="files-toolbar">
        <label className="files-search">
          <IconSearch size={16} />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="搜索文件名、案件或类型…"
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
        {extOptions.map(key => (
          <button
            key={key}
            type="button"
            data-ext={key}
            className={`files-type ${ext === key ? 'active' : ''}`}
            onClick={() => setExt(ext === key ? '' : key)}
          >
            {EXT_CHIP_LABELS[key] ?? key.toUpperCase()}
            <span>{data.exts[key]}</span>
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
        <ul className="files-list">
          {data.items.map(item => (
            <li key={item.id} className={`file-row ${item.available ? '' : 'missing'}`}>
              <button
                type="button"
                className="file-open"
                onClick={() => void handleOpen(item)}
                disabled={busyId === item.id}
                title={
                  item.available
                    ? `原存储位置：files/${item.storage_hint}`
                    : '原文件已不在存储路径'
                }
              >
                <span className="file-ext" data-ext={item.ext}>
                  {EXT_LABELS[item.ext] ?? item.ext.toUpperCase()}
                </span>
                <span className="file-info">
                  <span className="file-name">
                    <IconFile size={14} />
                    {item.name}
                    {item.version ? ` · v${item.version}` : ''}
                  </span>
                  <span className="file-meta">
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
                    <span>{formatSize(item.size_bytes)}</span>
                    <span>{formatTime(item.created_at)}</span>
                    {!item.available && <span className="file-missing">原文件缺失</span>}
                  </span>
                </span>
              </button>

              <div className="file-actions">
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
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
