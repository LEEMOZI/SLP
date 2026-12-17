/** PDF 原文视图：渲染原件，并按解析段落文本高亮定位。 */

import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { baseToken } from './api';
import { apiUrl } from './connection';
import './PdfOriginalView.css';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

interface Props {
  materialId: string;
  /** 需要高亮定位的段落文本（来自解析结果） */
  focusText?: string;
  /** locator 里的页码（1 基），作为兜底 */
  focusPage?: number;
}

const PAGE_WIDTH = 720;
const MAX_PAGES = 40;
const MIN_NEEDLE = 8;

export default function PdfOriginalView({ materialId, focusText, focusPage }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageCount, setPageCount] = useState(0);
  const [hits, setHits] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = '';
    setLoading(true);
    setError('');
    setHits(0);

    const token = baseToken();
    const task = pdfjsLib.getDocument({ httpHeaders: token ? { 'X-SLP-Token': token } : {}, url: apiUrl(`/api/materials/${materialId}/original`) });
    const needle = (focusText || '').replace(/\s+/g, '');
    const probe = needle.slice(0, Math.min(24, Math.max(MIN_NEEDLE, needle.length)));

    void (async () => {
      try {
        const pdf = await task.promise;
        if (cancelled) return;
        setPageCount(pdf.numPages);

        const total = Math.min(pdf.numPages, MAX_PAGES);
        let hitCount = 0;
        let firstHitPage: number | null = null;

        for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          if (cancelled) return;

          const base = page.getViewport({ scale: 1 });
          const scale = PAGE_WIDTH / base.width;
          const viewport = page.getViewport({ scale });

          const wrapper = document.createElement('div');
          wrapper.className = 'pdf-page';
          wrapper.dataset.page = String(pageNumber);
          wrapper.style.width = `${viewport.width}px`;
          wrapper.style.height = `${viewport.height}px`;

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.className = 'pdf-page-canvas';
          wrapper.appendChild(canvas);
          container.appendChild(wrapper);

          const context = canvas.getContext('2d');
          if (context) {
            await page.render({ canvas, canvasContext: context, viewport }).promise;
          }

          if (probe.length >= MIN_NEEDLE) {
            const textContent = (await page.getTextContent()) as unknown as {
              items: Array<{
                str?: string;
                transform?: number[];
                width?: number;
                height?: number;
              }>;
            };

            for (const item of textContent.items) {
              const raw = (item.str || '').replace(/\s+/g, '');
              if (!raw || !raw.includes(probe.slice(0, MIN_NEEDLE))) continue;
              const transform = item.transform;
              if (!transform) continue;

              const height = item.height ?? 12;
              const width = item.width ?? 120;
              const mark = document.createElement('span');
              mark.className = 'pdf-highlight';
              mark.style.left = `${transform[4] * scale}px`;
              mark.style.top = `${viewport.height - (transform[5] + height) * scale}px`;
              mark.style.width = `${Math.max(width * scale, 40)}px`;
              mark.style.height = `${Math.max(height * scale, 14)}px`;
              wrapper.appendChild(mark);
              hitCount += 1;
              if (firstHitPage === null) firstHitPage = pageNumber;
            }
          }
        }

        if (cancelled) return;
        setHits(hitCount);

        const scrollTarget = firstHitPage ?? (focusPage && focusPage <= total ? focusPage : null);
        if (scrollTarget) {
          const node = container.querySelector(`[data-page="${scrollTarget}"]`);
          node?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'PDF 加载失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      void task.destroy();
    };
  }, [materialId, focusText, focusPage]);

  return (
    <div className="pdf-original">
      <div className="pdf-original-bar">
        <span className="pdf-original-meta">
          {loading
            ? '加载中…'
            : `共 ${pageCount} 页${pageCount > MAX_PAGES ? `（仅渲染前 ${MAX_PAGES} 页）` : ''}`}
        </span>
        {hits > 0 && <span className="pdf-original-hit">已定位 {hits} 处</span>}
        {!loading && hits === 0 && focusText && (
          <span className="pdf-original-miss">未在原文中定位到该段落</span>
        )}
      </div>

      {error && <div className="view-error" role="alert">{error}</div>}

      <div className="pdf-original-scroll">
        <div ref={containerRef} className="pdf-original-pages" />
      </div>
    </div>
  );
}
