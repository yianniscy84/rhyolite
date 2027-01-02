import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import DOMPurify from 'dompurify';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  Check,
  Code2,
  Copy,
  Download,
  Maximize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface DiagramLightboxData {
  svg: string;
  title: string;
  source: string;
}

interface DiagramLightboxProps {
  diagram: DiagramLightboxData;
  onClose: () => void;
}

const MIN_SCALE = 0.2;
const MAX_SCALE = 5;
const ZOOM_STEP = 1.25;
const PAN_STEP = 48;
const FIT_PADDING = 40;

function clampScale(scale: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

function parseSvgSize(svgMarkup: string): { width: number; height: number } {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (svg) {
      const vb = svg.getAttribute('viewBox');
      if (vb) {
        const parts = vb.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
          return { width: parts[2], height: parts[3] };
        }
      }
      const wAttr = svg.getAttribute('width');
      const hAttr = svg.getAttribute('height');
      const w = wAttr ? parseFloat(wAttr) : NaN;
      const h = hAttr ? parseFloat(hAttr) : NaN;
      if (w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h) && !wAttr?.includes('%') && !hAttr?.includes('%')) {
        return { width: w, height: h };
      }
    }
  } catch {
    // Fall back to default dimensions below
  }
  return { width: 800, height: 600 };
}

function prepareSvgMarkup(rawSanitized: string, size: { width: number; height: number }): string {
  const sanitized = DOMPurify.sanitize(rawSanitized, {
    USE_PROFILES: { svg: true, svgFilters: true },
  });
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(sanitized, 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (svg) {
      svg.setAttribute('width', String(size.width));
      svg.setAttribute('height', String(size.height));
      svg.style.removeProperty('max-width');
      svg.style.display = 'block';
      svg.style.maxWidth = 'none';
      svg.style.width = `${size.width}px`;
      svg.style.height = `${size.height}px`;
      return new XMLSerializer().serializeToString(svg);
    }
  } catch {
    // Return sanitized markup as-is
  }
  return sanitized;
}

function slugifyTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'mermaid-diagram'
  );
}

export function DiagramLightbox({ diagram, onClose }: DiagramLightboxProps) {
  const { t } = useTranslation();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const [scale, setScale] = useState(1);
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(true, dialogRef);

  const svgSize = useMemo(() => parseSvgSize(diagram.svg), [diagram.svg]);
  const safeSvg = useMemo(() => prepareSvgMarkup(diagram.svg, svgSize), [diagram.svg, svgSize]);

  const computeFitTransform = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return { scale: 1, x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    const availW = Math.max(rect.width - FIT_PADDING * 2, 120);
    const availH = Math.max(rect.height - FIT_PADDING * 2, 120);
    if (rect.width <= 0 || rect.height <= 0) {
      return { scale: 1, x: 0, y: 0 };
    }
    const fitScale = clampScale(Math.min(availW / svgSize.width, availH / svgSize.height));
    return { scale: fitScale, x: 0, y: 0 };
  }, [svgSize.height, svgSize.width]);

  const fitToView = useCallback(() => {
    const fit = computeFitTransform();
    setScale(fit.scale);
    setTranslate({ x: fit.x, y: fit.y });
    setHasInteracted(false);
  }, [computeFitTransform]);

  const resetToActualSize = useCallback(() => {
    setScale(1);
    setTranslate({ x: 0, y: 0 });
    setHasInteracted(true);
  }, []);

  const zoomAtPoint = useCallback(
    (nextScaleRaw: number, clientX?: number, clientY?: number) => {
      const nextScale = clampScale(nextScaleRaw);
      const stage = stageRef.current;
      if (!stage || clientX === undefined || clientY === undefined) {
        setScale((prev) => {
          const ratio = nextScale / prev;
          setTranslate((t) => ({ x: t.x * ratio, y: t.y * ratio }));
          return nextScale;
        });
        setHasInteracted(true);
        return;
      }

      const rect = stage.getBoundingClientRect();
      const cx = clientX - (rect.left + rect.width / 2);
      const cy = clientY - (rect.top + rect.height / 2);

      setScale((prev) => {
        if (prev === nextScale) return prev;
        const ratio = nextScale / prev;
        setTranslate((t) => ({
          x: cx - (cx - t.x) * ratio,
          y: cy - (cy - t.y) * ratio,
        }));
        return nextScale;
      });
      setHasInteracted(true);
    },
    [],
  );

  useLayoutEffect(() => {
    fitToView();
  }, [fitToView, showSource]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!hasInteracted) {
        const fit = computeFitTransform();
        setScale(fit.scale);
        setTranslate({ x: fit.x, y: fit.y });
      }
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [computeFitTransform, hasInteracted]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomAtPoint(scale * factor, e.clientX, e.clientY);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [scale, zoomAtPoint]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomAtPoint(scale * ZOOM_STEP);
      } else if (e.key === '-') {
        e.preventDefault();
        zoomAtPoint(scale / ZOOM_STEP);
      } else if (e.key === '0' || e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        fitToView();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setTranslate((t) => ({ x: t.x + PAN_STEP, y: t.y }));
        setHasInteracted(true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setTranslate((t) => ({ x: t.x - PAN_STEP, y: t.y }));
        setHasInteracted(true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setTranslate((t) => ({ x: t.x, y: t.y + PAN_STEP }));
        setHasInteracted(true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setTranslate((t) => ({ x: t.x, y: t.y - PAN_STEP }));
        setHasInteracted(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fitToView, onClose, scale, zoomAtPoint]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: translate.x,
      originY: translate.y,
    };
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture issues in synthetic test environments
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    setTranslate({
      x: drag.originX + (e.clientX - drag.startX),
      y: drag.originY + (e.clientY - drag.startY),
    });
    setHasInteracted(true);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const fit = computeFitTransform();
    if (Math.abs(scale - fit.scale) < 0.05) {
      zoomAtPoint(Math.max(fit.scale * 2, 1.5), e.clientX, e.clientY);
    } else {
      fitToView();
    }
  };

  const handleDownloadSvg = () => {
    const blob = new Blob([safeSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slugifyTitle(diagram.title)}.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopySource = async () => {
    try {
      await navigator.clipboard.writeText(diagram.source);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  const zoomPercent = Math.round(scale * 100);

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[100] flex flex-col bg-black/75 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Diagram preview: ${diagram.title}`}
    >
      {/* Top toolbar */}
      <div
        className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs shadow-lg"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="min-w-0 truncate font-medium">{diagram.title}</span>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => zoomAtPoint(scale / ZOOM_STEP)}
            disabled={scale <= MIN_SCALE}
            className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40"
            style={{ color: 'var(--text-secondary)' }}
            title={t('lightbox.zoomOutHint')}
            aria-label={t('lightbox.zoomOut')}
          >
            <ZoomOut size={14} />
          </button>

          <button
            type="button"
            onClick={fitToView}
            className="min-w-[46px] rounded-md px-1.5 py-1 text-center font-mono text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-primary)' }}
            title={t('lightbox.fitToView')}
            aria-label={t('lightbox.resetZoom')}
          >
            {zoomPercent}%
          </button>

          <button
            type="button"
            onClick={() => zoomAtPoint(scale * ZOOM_STEP)}
            disabled={scale >= MAX_SCALE}
            className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40"
            style={{ color: 'var(--text-secondary)' }}
            title={t('lightbox.zoomInHint')}
            aria-label={t('lightbox.zoomIn')}
          >
            <ZoomIn size={14} />
          </button>

          <span className="mx-1 h-4 w-px" style={{ background: 'var(--border)' }} />

          <button
            type="button"
            onClick={fitToView}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
            title={t('lightbox.fitToView')}
          >
            <Maximize2 size={13} />
            <span className="hidden sm:inline">{t('lightbox.fit')}</span>
          </button>

          <button
            type="button"
            onClick={resetToActualSize}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
            title={t('lightbox.actualSize')}
          >
            <RotateCcw size={13} />
            <span className="hidden sm:inline">100%</span>
          </button>

          <span className="mx-1 h-4 w-px" style={{ background: 'var(--border)' }} />

          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              background: showSource ? 'var(--accent-surface)' : 'transparent',
              color: showSource ? 'var(--accent-fg)' : 'var(--text-secondary)',
            }}
            aria-pressed={showSource}
            title={t('lightbox.toggleSource')}
          >
            <Code2 size={13} />
            <span className="hidden sm:inline">{t('lightbox.source')}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
            title={t('lightbox.downloadSvg')}
          >
            <Download size={13} />
            <span className="hidden sm:inline">SVG</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
            title={t('lightbox.closeEsc')}
            aria-label={t('lightbox.closeDiagram')}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Main content area */}
      <div
        className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Interactive SVG stage */}
        <div
          ref={stageRef}
          className="relative flex min-h-0 flex-1 select-none items-center justify-center overflow-hidden rounded-xl border shadow-2xl"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border)',
            cursor: dragging ? 'grabbing' : 'grab',
            touchAction: 'none',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          data-testid="diagram-stage"
        >
          <div
            className="diagram-lightbox-canvas origin-center will-change-transform"
            style={{
              transform: `translate3d(${translate.x}px, ${translate.y}px, 0) scale(${scale})`,
            }}
            data-testid="diagram-transform"
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: safeSvg }}
          />
          <div
            className="pointer-events-none absolute bottom-3 left-3 rounded-md border px-2 py-1 text-[10px] opacity-75"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
              color: 'var(--text-muted)',
            }}
          >
            {t('lightbox.panZoomHint')}
          </div>
        </div>

        {/* Optional Mermaid source panel */}
        {showSource && (
          <aside
            className="flex h-48 shrink-0 flex-col overflow-hidden rounded-xl border shadow-2xl lg:h-auto lg:w-80 xl:w-96"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
            aria-label={t('lightbox.mermaidSource')}
          >
            <div
              className="flex items-center justify-between border-b px-3 py-2 text-[11px] font-medium"
              style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
            >
              <span>{t('lightbox.mermaidSource')}</span>
              <button
                type="button"
                onClick={() => void handleCopySource()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: copied ? 'var(--success)' : 'var(--text-secondary)' }}
                title={t('lightbox.copySource')}
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                <span>{copied ? t('lightbox.copied') : t('lightbox.copy')}</span>
              </button>
            </div>
            <pre
              className="m-0 flex-1 overflow-auto p-3 font-mono text-[12px] leading-relaxed"
              style={{ background: 'var(--code-bg)', color: 'var(--text-primary)' }}
            >
              <code>{diagram.source}</code>
            </pre>
          </aside>
        )}
      </div>
    </div>
  );
}
