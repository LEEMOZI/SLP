/** 文件总览 PDF 预览：把 blob URL 渲染为画布，避免依赖浏览器内置 PDF 插件 */

import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import './FilePdfPreview.css';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

const PAGE_WIDTH = 720;
const MAX_PAGES = 30;

interface Props {
  url: string;
}

export default function FilePdfPreview({ url }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pageCount, setPageCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = '';
    setLoading(true);
    setError('');
    setPageCount(0);

    const task = pdfjsLib.getDocument({ url });

    void (async () => {
      try {
        const pdf = await task.promise;
        if (cancelled) return;
        setPageCount(pdf.numPages);

        const total = Math.min(pdf.numPages, MAX_PAGES);
        for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          if (cancelled) return;

          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: PAGE_WIDTH / base.width });

          const wrapper = document.createElement('div');
          wrapper.className = 'file-pdf-page';

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.className = 'file-pdf-canvas';
          wrapper.appendChild(canvas);
          container.appendChild(wrapper);

          const context = canvas.getContext('2d');
          if (context) {
            await page.render({ canvas, canvasContext: context, viewport }).promise;
          }
        }
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'PDF 加载失败');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      void task.destroy();
    };
  }, [url]);

  return (
    <div className="file-pdf-preview">
      <div className={`file-pdf-status ${error ? 'error' : ''}`}>
        {error
          ? error
          : loading
            ? '正在加载 PDF…'
            : `共 ${pageCount} 页${pageCount > MAX_PAGES ? `（仅显示前 ${MAX_PAGES} 页）` : ''}`}
      </div>
      <div ref={containerRef} className="file-pdf-pages" />
    </div>
  );
}
