import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Replace, X } from 'lucide-react';
import { api } from '../api';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface GlobalReplaceModalProps {
  open: boolean;
  initialQuery?: string;
  onClose: () => void;
  onApplied: (count: number, notesCount: number) => Promise<void>;
}

interface ReplacePreviewItem {
  path: string;
  title: string;
  count: number;
  previews: Array<{ line: number; before: string; after: string }>;
}

export function GlobalReplaceModal({
  open,
  initialQuery = '',
  onClose,
  onApplied,
}: GlobalReplaceModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const queryRef = useRef<HTMLInputElement | null>(null);
  useFocusTrap(open, dialogRef);

  const [query, setQuery] = useState(initialQuery);
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [affected, setAffected] = useState<ReplacePreviewItem[] | null>(null);
  const [totalMatches, setTotalMatches] = useState(0);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery);
    setAffected(null);
    setTotalMatches(0);
    setSelected({});
    setError(null);
    setBusy(false);
    const id = window.setTimeout(() => queryRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open, initialQuery]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const runPreview = async () => {
    if (!query || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.searchReplace({
        query,
        replacement,
        case_sensitive: caseSensitive,
        whole_word: wholeWord,
        dry_run: true,
      });
      setAffected(res.affected);
      setTotalMatches(res.total_matches);
      const sel: Record<string, boolean> = {};
      for (const item of res.affected) sel[item.path] = true;
      setSelected(sel);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('globalReplace.error'));
    } finally {
      setBusy(false);
    }
  };

  const applyReplace = async () => {
    if (!query || busy || !affected) return;
    const targetPaths = affected.filter((a) => selected[a.path]).map((a) => a.path);
    if (targetPaths.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.searchReplace({
        query,
        replacement,
        case_sensitive: caseSensitive,
        whole_word: wholeWord,
        paths: targetPaths,
        dry_run: false,
      });
      await onApplied(res.total_matches, res.total_notes);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('globalReplace.error'));
    } finally {
      setBusy(false);
    }
  };

  const selectedCount = affected ? affected.filter((a) => selected[a.path]).length : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-16 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('globalReplace.title')}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border shadow-2xl"
        style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            <Replace size={15} style={{ color: 'var(--accent)' }} />
            <span>{t('globalReplace.title')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-lg p-1 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        <div className="space-y-3 p-4">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {t('globalReplace.findLabel')}
              </span>
              <input
                ref={queryRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setAffected(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void runPreview();
                  }
                }}
                className="w-full rounded-lg border px-3 py-1.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  background: 'var(--bg-base)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {t('globalReplace.replaceLabel')}
              </span>
              <input
                type="text"
                value={replacement}
                onChange={(e) => {
                  setReplacement(e.target.value);
                  setAffected(null);
                }}
                className="w-full rounded-lg border px-3 py-1.5 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  background: 'var(--bg-base)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={caseSensitive}
                onChange={(e) => {
                  setCaseSensitive(e.target.checked);
                  setAffected(null);
                }}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              <span>{t('sidebarPanels.matchCase')}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={wholeWord}
                onChange={(e) => {
                  setWholeWord(e.target.checked);
                  setAffected(null);
                }}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              <span>{t('sidebarPanels.wholeWord')}</span>
            </label>
          </div>

          {error && (
            <p className="text-xs" style={{ color: '#ef4444' }}>
              {error}
            </p>
          )}

          {affected !== null && (
            <div
              className="rounded-xl border p-3"
              style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
            >
              {affected.length === 0 ? (
                <p className="py-2 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t('globalReplace.noMatches')}
                </p>
              ) : (
                <>
                  <div className="mb-2 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                    {t('globalReplace.previewSummary', {
                      matches: totalMatches,
                      notes: affected.length,
                    })}
                  </div>
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {affected.map((item) => (
                      <div
                        key={item.path}
                        className="rounded-lg border p-2 text-[11px]"
                        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                      >
                        <label className="flex cursor-pointer items-center justify-between gap-2 font-medium">
                          <span className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={Boolean(selected[item.path])}
                              onChange={(e) =>
                                setSelected((prev) => ({ ...prev, [item.path]: e.target.checked }))
                              }
                              className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                            />
                            <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                              {item.path}
                            </span>
                          </span>
                          <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
                            {item.count}
                          </span>
                        </label>
                        {item.previews.length > 0 && (
                          <div className="mt-1.5 space-y-1 pl-5 font-mono text-[10.5px]">
                            {item.previews.map((p) => (
                              <div key={p.line} className="truncate">
                                <span className="mr-1.5" style={{ color: 'var(--text-muted)' }}>
                                  L{p.line}:
                                </span>
                                <span className="line-through opacity-60">{p.before}</span>
                                <span className="mx-1" style={{ color: 'var(--text-muted)' }}>
                                  →
                                </span>
                                <span style={{ color: 'var(--accent-fg)' }}>{p.after}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="mr-auto rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={!query || busy}
              onClick={() => void runPreview()}
              className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] disabled:opacity-45"
              style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
            >
              {t('globalReplace.preview')}
            </button>
            <button
              type="button"
              disabled={busy || !affected || selectedCount === 0}
              onClick={() => void applyReplace()}
              className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-45"
              style={{ background: 'var(--accent)' }}
            >
              {t('globalReplace.replaceSelected', { count: selectedCount })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
