import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Send, X, Zap } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface QuickCaptureModalProps {
  open: boolean;
  targetPath: string;
  onClose: () => void;
  onSubmit: (text: string, options: { asTask: boolean; addTimestamp: boolean }) => Promise<void>;
}

export function QuickCaptureModal({
  open,
  targetPath,
  onClose,
  onSubmit,
}: QuickCaptureModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  useFocusTrap(open, dialogRef);

  const [text, setText] = useState('');
  const [asTask, setAsTask] = useState(false);
  const [addTimestamp, setAddTimestamp] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setText('');
    setError(null);
    setSaving(false);
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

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

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit(trimmed, { asTask, addTimestamp });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('quickCapture.error'));
    } finally {
      setSaving(false);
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
        aria-label={t('quickCapture.title')}
        className="w-full max-w-lg overflow-hidden rounded-2xl border shadow-2xl"
        style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            <Zap size={15} style={{ color: 'var(--accent)' }} />
            <span>{t('quickCapture.title')}</span>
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 p-4">
          <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t('quickCapture.target', { path: targetPath })}
          </div>
          <textarea
            ref={inputRef}
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={t('quickCapture.placeholder')}
            className="w-full resize-none rounded-xl border px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
            style={{
              background: 'var(--bg-base)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          />

          {error && (
            <p className="text-xs" style={{ color: '#ef4444' }}>
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={asTask}
                  onChange={(e) => setAsTask(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                />
                <span>{t('quickCapture.asTask')}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={addTimestamp}
                  onChange={(e) => setAddTimestamp(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                />
                <span>{t('quickCapture.addTimestamp')}</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={!text.trim() || saving}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-45"
                style={{ background: 'var(--accent)' }}
              >
                <Send size={12} />
                {saving ? t('quickCapture.saving') : t('quickCapture.capture')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
