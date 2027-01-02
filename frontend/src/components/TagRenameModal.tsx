import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tag, X } from 'lucide-react';
import { api } from '../api';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface TagRenameModalProps {
  open: boolean;
  initialTag: string;
  onClose: () => void;
  onRenamed: (oldTag: string, newTag: string) => Promise<void>;
}

interface PreviewState {
  affected: Array<{ path: string; title: string; matches: number; subtag_matches: number }>;
  total_notes: number;
  total_matches: number;
  total_subtag_matches: number;
}

export function TagRenameModal({ open, initialTag, onClose, onRenamed }: TagRenameModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  useFocusTrap(open, dialogRef);

  const [newTag, setNewTag] = useState('');
  const [includeSubtags, setIncludeSubtags] = useState(true);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNewTag(initialTag);
    setIncludeSubtags(true);
    setPreview(null);
    setError(null);
    setBusy(false);
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(id);
  }, [open, initialTag]);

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

  const cleanNew = newTag.trim().replace(/^#/, '');

  const runPreview = async () => {
    if (!cleanNew || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.renameTag({
        old_tag: initialTag,
        new_tag: cleanNew,
        include_subtags: includeSubtags,
        dry_run: true,
      });
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('tagRename.error'));
    } finally {
      setBusy(false);
    }
  };

  const applyRename = async () => {
    if (!cleanNew || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.renameTag({
        old_tag: initialTag,
        new_tag: cleanNew,
        include_subtags: includeSubtags,
        dry_run: false,
      });
      await onRenamed(initialTag, cleanNew);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('tagRename.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-20 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('tagRename.title')}
        className="w-full max-w-md overflow-hidden rounded-2xl border shadow-2xl"
        style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            <Tag size={15} style={{ color: 'var(--accent)' }} />
            <span>{t('tagRename.title')}</span>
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
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {t('tagRename.fromLabel')}: <strong style={{ color: 'var(--text-primary)' }}>#{initialTag}</strong>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {t('tagRename.newTagLabel')}
            </span>
            <input
              ref={inputRef}
              type="text"
              value={newTag}
              onChange={(e) => {
                setNewTag(e.target.value);
                setPreview(null);
              }}
              placeholder="new-tag"
              className="w-full rounded-lg border px-3 py-1.5 text-sm outline-none focus:border-[var(--accent)]"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={includeSubtags}
              onChange={(e) => {
                setIncludeSubtags(e.target.checked);
                setPreview(null);
              }}
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
            <span>{t('tagRename.includeSubtags', { tag: initialTag })}</span>
          </label>

          {error && (
            <p className="text-xs" style={{ color: '#ef4444' }}>
              {error}
            </p>
          )}

          {preview && (
            <div
              className="rounded-xl border p-3 text-xs"
              style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="mb-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('tagRename.previewSummary', {
                  matches: preview.total_matches,
                  notes: preview.total_notes,
                })}
                {preview.total_subtag_matches > 0 && (
                  <span className="ml-1" style={{ color: 'var(--text-muted)' }}>
                    ({t('tagRename.subtagsCount', { count: preview.total_subtag_matches })})
                  </span>
                )}
              </div>
              {preview.affected.length > 0 && (
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {preview.affected.map((item) => (
                    <div key={item.path} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                        {item.path}
                      </span>
                      <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
                        {item.matches}
                      </span>
                    </div>
                  ))}
                </div>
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
              disabled={!cleanNew || busy}
              onClick={() => void runPreview()}
              className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] disabled:opacity-45"
              style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
            >
              {t('tagRename.preview')}
            </button>
            <button
              type="button"
              disabled={!cleanNew || busy || (preview !== null && preview.total_matches === 0)}
              onClick={() => void applyRename()}
              className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-45"
              style={{ background: 'var(--accent)' }}
            >
              {t('tagRename.apply')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
