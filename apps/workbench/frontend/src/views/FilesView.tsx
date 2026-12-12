/** 文件总览：本地上传 + 任务生成，只索引原文件，不复制 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import FilePdfPreview from '../FilePdfPreview';
import { isTauri, loadConnection } from '../connection';
import type { FileEntry, FileEntryList } from '../types';
import { IconDownload, IconEye, IconFile, IconFolder, IconSearch, IconShare } from '../icons';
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

const PAGE_SIZES = [10, 20, 50] as const;
type PageSize = (typeof PAGE_SIZES)[number];

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp']);
const TEXT_EXTS = new Set(['md', 'txt', 'csv', 'json', 'log', 'xml', 'html']);

type PreviewKind = 'pdf' | 'image' | 'text' | 'unsupported';

type FilePreview =
  | { kind: 'pdf' | 'image'; item: FileEntry; url: string }
  | { kind: 'text'; item: FileEntry; text: string }
  | { kind: 'unsupported'; item: FileEntry };

function previewKind(ext: string): PreviewKind {
  const value = ext.toLowerCase();
  if (value === 'pdf') return 'pdf';
  if (IMAGE_EXTS.has(value)) return 'image';
  if (TEXT_EXTS.has(value)) return 'text';
  return 'unsupported';
}

function imageMime(ext: string): string {
  const value = ext.toLowerCase();
  if (value === 'jpg' || value === 'jpeg') return 'image/jpeg';
  if (value === 'gif') return 'image/gif';
  if (value === 'webp') return 'image/webp';
  if (value === 'bmp') return 'image/bmp';
  return 'image/png';
}

function fileMime(ext: string): string {
  const value = ext.toLowerCase();
  if (value === 'pdf') return 'application/pdf';
  if (IMAGE_EXTS.has(value)) return imageMime(value);
  if (value === 'txt') return 'text/plain';
  if (value === 'md') return 'text/markdown';
  if (value === 'csv') return 'text/csv';
  if (value === 'json') return 'application/json';
  if (value === 'xml') return 'application/xml';
  if (value === 'html') return 'text/html';
  return 'application/octet-stream';
}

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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(10);
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [previewBusyId, setPreviewBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const canOpen = isTauri() && loadConnection().mode === 'local';
  const remoteMode = isTauri() && loadConnection().mode === 'remote';
  const canReveal = loadConnection().mode !== 'remote';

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

  useEffect(() => {
    setPage(1);
  }, [query, source, ext]);

  const previewUrl = preview && 'url' in preview ? preview.url : null;
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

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

  async function handleReveal(item: FileEntry) {
    if (!item.available) {
      onNotify('原文件已不在存储路径，无法定位', true);
      return;
    }
    if (!canReveal) {
      onNotify('远程模式下文件保存在 Studio；请在 Studio 本机打开文件夹', true);
      return;
    }
    setBusyId(item.id);
    try {
      await api.revealFile(item.id);
      onNotify(`已在文件夹中显示：${item.name}`);
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '打开文件夹失败', true);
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

  async function handlePreview(item: FileEntry) {
    if (!item.available) {
      onNotify('原文件已不在存储路径，无法预览', true);
      return;
    }
    const kind = previewKind(item.ext);
    if (kind === 'unsupported') {
      setPreview({ kind, item });
      return;
    }

    setPreviewBusyId(item.id);
    try {
      const blob = await api.readFileBlob(item.id);
      if (kind === 'text') {
        setPreview({ kind, item, text: await blob.text() });
      } else {
        const mime = kind === 'pdf' ? 'application/pdf' : imageMime(item.ext);
        const url = URL.createObjectURL(blob.slice(0, blob.size, mime));
        setPreview({ kind, item, url });
      }
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : '预览失败', true);
    } finally {
      setPreviewBusyId(null);
    }
  }

  async function handleShare(item: FileEntry) {
    if (!item.available) {
      onNotify('原文件已不在存储路径，无法转发', true);
      return;
    }
    setBusyId(item.id);
    try {
      const blob = await api.readFileBlob(item.id);
      const type = fileMime(item.ext);
      const file = new File([blob.slice(0, blob.size, type)], item.filename || item.name, {
        type,
      });
      const shareData: ShareData = { files: [file], title: item.name };
      if (
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare(shareData))
      ) {
        await navigator.share(shareData);
        onNotify('已打开系统分享面板');
        return;
      }
      await api.downloadFile(item.id, item.filename || item.name);
      onNotify('当前环境不支持系统分享，已下载文件');
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      onNotify(cause instanceof Error ? cause.message : '转发失败', true);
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
  const totalPages = Math.max(1, Math.ceil(data.items.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = data.items.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  return (
    <div className="files-main">
      <header className="files-head">
        <div className="files-head-main">
          <h1 className="page-heading">
            <IconFile size={20} />
            文件
          </h1>
          <p>跨任务汇总的本地上传与生成文件；点击文件用默认应用打开，点击存储路径定位到文件夹。</p>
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
        <>
          <div className="files-table-wrap">
            <table className="files-table">
            <thead>
              <tr>
                <th className="col-index">序号</th>
                <th className="col-name">文件名称</th>
                <th className="col-type">文件类型</th>
                <th className="col-size">文件大小</th>
                <th className="col-date">修改日期</th>
                <th className="col-path">存储路径</th>
                <th className="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((item, index) => (
                <tr key={item.id} className={`file-row ${item.available ? '' : 'missing'}`}>
                  <td className="files-index">{(safePage - 1) * pageSize + index + 1}</td>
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
                  <td className="files-type-cell">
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
                  <td className="files-path-cell" title={item.path || '原文件缺失'}>
                    {item.path ? (
                      <button
                        type="button"
                        className="files-path"
                        onClick={() => void handleReveal(item)}
                        disabled={!canReveal || !item.available || busyId === item.id}
                        title={
                          canReveal
                            ? `在文件夹中显示：${item.path}`
                            : '远程模式：请在 Studio 本机打开文件夹'
                        }
                        aria-label={`在文件夹中显示 ${item.name}`}
                      >
                        <IconFolder size={13} />
                        <span>{item.path}</span>
                      </button>
                    ) : (
                      <span className="files-path-missing">—</span>
                    )}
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
                      className="file-icon-btn"
                      onClick={() => void handlePreview(item)}
                      disabled={previewBusyId === item.id || busyId === item.id || !item.available}
                      aria-label={`预览 ${item.name}`}
                      title="预览"
                    >
                      <IconEye size={15} />
                    </button>
                    <button
                      type="button"
                      className="file-icon-btn"
                      onClick={() => void handleDownload(item)}
                      disabled={busyId === item.id || !item.available}
                      aria-label={`下载 ${item.name}`}
                      title="下载"
                    >
                      <IconDownload size={15} />
                    </button>
                    <button
                      type="button"
                      className="file-icon-btn"
                      onClick={() => void handleShare(item)}
                      disabled={busyId === item.id || !item.available}
                      aria-label={`转发 ${item.name}`}
                      title="转发"
                    >
                      <IconShare size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <div className="files-pagination">
            <label className="files-page-size">
              每页显示
              <select
                value={pageSize}
                aria-label="每页显示文件数"
                onChange={event => {
                  setPageSize(Number(event.target.value) as PageSize);
                  setPage(1);
                }}
              >
                {PAGE_SIZES.map(size => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              条
            </label>
            <div className="files-pager" role="group" aria-label="文件翻页">
              <button
                type="button"
                className="files-page-btn"
                onClick={() => setPage(1)}
                disabled={safePage <= 1}
                aria-label="第一页"
                title="第一页"
              >
                «
              </button>
              <button
                type="button"
                className="files-page-btn"
                onClick={() => setPage(current => Math.max(1, current - 1))}
                disabled={safePage <= 1}
                aria-label="上一页"
                title="上一页"
              >
                ‹
              </button>
              <span className="files-page-info">
                第 {safePage} / {totalPages} 页
              </span>
              <button
                type="button"
                className="files-page-btn"
                onClick={() => setPage(current => Math.min(totalPages, current + 1))}
                disabled={safePage >= totalPages}
                aria-label="下一页"
                title="下一页"
              >
                ›
              </button>
              <button
                type="button"
                className="files-page-btn"
                onClick={() => setPage(totalPages)}
                disabled={safePage >= totalPages}
                aria-label="最后一页"
                title="最后一页"
              >
                »
              </button>
            </div>
          </div>
        </>
      )}

      {preview && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setPreview(null);
          }}
        >
          <section
            className="dialog file-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="file-preview-title"
          >
            <div className="dialog-heading">
              <div className="file-preview-heading">
                <span className="eyebrow">FILE PREVIEW</span>
                <h2 id="file-preview-title">{preview.item.name}</h2>
              </div>
              <button
                className="icon-button"
                type="button"
                onClick={() => setPreview(null)}
                aria-label="关闭预览"
              >
                ×
              </button>
            </div>
            <div className="file-preview-body">
              {preview.kind === 'pdf' && <FilePdfPreview url={preview.url} />}
              {preview.kind === 'image' && (
                <img
                  className="file-preview-image"
                  src={preview.url}
                  alt={preview.item.name}
                />
              )}
              {preview.kind === 'text' && (
                <pre className="file-preview-text">{preview.text}</pre>
              )}
              {preview.kind === 'unsupported' && (
                <div className="file-preview-unsupported">
                  <p>该格式暂不支持应用内预览。</p>
                  <button
                    className="file-btn primary"
                    type="button"
                    onClick={() => void handleOpen(preview.item)}
                    disabled={!preview.item.available}
                  >
                    {canOpen ? '用默认应用打开' : '下载文件'}
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
