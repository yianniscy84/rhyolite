import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, ExternalLink, FileText, FolderOpen } from 'lucide-react';
import { api } from '../../api';
import type { NoteSummary } from '../../types';
import { parseFrontmatter } from '../../utils/frontmatter';
import { MarkdownPreview } from '../MarkdownPreview';

interface CachedNote {
  content: string;
  frontmatter: Record<string, unknown>;
}

const noteCache = new Map<string, CachedNote>();

interface CanvasNoteCardProps {
  filePath: string;
  notes: NoteSummary[];
  theme: 'dark' | 'light';
  readOnly: boolean;
  onOpenNote: (path: string) => void;
  onOpenImage?: (src: string, alt: string) => void;
}

export function CanvasNoteCard({
  filePath,
  notes,
  theme,
  readOnly,
  onOpenNote,
  onOpenImage,
}: CanvasNoteCardProps) {
  const { t } = useTranslation();
  const isImage = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(filePath);
  const isMd = /\.md$/i.test(filePath);
  const title = filePath.split('/').pop()?.replace(/\.md$/i, '') || t('canvasView.noteCard');

  const [noteData, setNoteData] = useState<CachedNote | null>(() => noteCache.get(filePath) ?? null);
  const [loading, setLoading] = useState<boolean>(isMd && !noteCache.has(filePath));
  const [propsOpen, setPropsOpen] = useState(false);

  useEffect(() => {
    if (!isMd) {
      setLoading(false);
      return;
    }
    const cached = noteCache.get(filePath);
    if (cached) {
      setNoteData(cached);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .getNote(filePath)
      .then((detail) => {
        if (cancelled) return;
        const parsed = parseFrontmatter(detail.content);
        const entry: CachedNote = {
          content: detail.content,
          frontmatter: parsed.data ?? {},
        };
        noteCache.set(filePath, entry);
        setNoteData(entry);
      })
      .catch(() => {
        if (!cancelled) setNoteData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filePath, isMd]);

  const propEntries = noteData ? Object.entries(noteData.frontmatter) : [];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl">
      {/* Compact card header */}
      <div
        className="flex shrink-0 items-center justify-between gap-2 border-b px-2.5 py-1.5"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--bg-base)',
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <FileText size={12} className="shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="truncate text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {title}
          </span>
        </div>
        <button
          type="button"
          title={t('canvasView.openNote')}
          aria-label={t('canvasView.openNote')}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            if (isImage && onOpenImage) {
              onOpenImage(`/api/attachment?path=${encodeURIComponent(filePath)}`, filePath);
            } else {
              onOpenNote(filePath);
            }
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--accent)' }}
        >
          {isImage ? <ExternalLink size={11} /> : <FolderOpen size={11} />}
          <span className="hidden sm:inline">{t('canvasView.openNote')}</span>
        </button>
      </div>

      {/* Body */}
      {isImage ? (
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2">
          <img
            src={`/api/attachment?path=${encodeURIComponent(filePath)}`}
            alt={title}
            className="max-h-full max-w-full rounded object-contain"
          />
        </div>
      ) : isMd ? (
        <div
          className="min-h-0 flex-1 overflow-y-auto px-3 py-2 text-xs leading-relaxed"
          onWheel={(e) => {
            if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
          }}
          onPointerDown={(e) => {
            // Allow scrolling and clicking links inside note cards without starting a card drag
            // when interacting with the body scroll area.
            const target = e.target as HTMLElement | null;
            if (target?.closest('a, button')) e.stopPropagation();
          }}
        >
          {loading ? (
            <div className="py-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('canvasView.loading')}
            </div>
          ) : !noteData ? (
            <div className="truncate py-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {filePath}
            </div>
          ) : (
            <>
              {propEntries.length > 0 && (
                <div
                  className="mb-2 rounded-lg border"
                  style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-base)' }}
                >
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setPropsOpen((v) => !v)}
                    className="flex w-full items-center gap-1 px-2 py-1 text-left text-[10px] font-medium"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {propsOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                    <span>{t('livePreview.propertiesCount', { count: propEntries.length })}</span>
                  </button>
                  {propsOpen && (
                    <div className="space-y-1 border-t px-2 py-1.5 text-[10px]" style={{ borderColor: 'var(--border-subtle)' }}>
                      {propEntries.map(([k, v]) => (
                        <div key={k} className="flex gap-2">
                          <span className="shrink-0 font-medium" style={{ color: 'var(--text-muted)' }}>
                            {k}
                          </span>
                          <span className="min-w-0 truncate" style={{ color: 'var(--text-secondary)' }}>
                            {Array.isArray(v) ? v.join(', ') : String(v ?? '')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="canvas-card-md">
                <MarkdownPreview
                  content={parseFrontmatter(noteData.content).body}
                  frontmatter={{}}
                  notes={notes}
                  notePath={filePath}
                  theme={theme}
                  readOnly={readOnly}
                  onOpenWikilink={(target) => onOpenNote(target)}
                  onSelectTag={() => undefined}
                  onToggleTask={() => undefined}
                  onOpenImage={onOpenImage}
                />
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center p-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <span className="truncate">{filePath}</span>
        </div>
      )}
    </div>
  );
}
