import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, X } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

export type ModalState =
  | {
      kind: 'prompt';
      title: string;
      description?: string;
      placeholder?: string;
      defaultValue?: string;
      confirmLabel?: string;
      onConfirm: (value: string) => void;
    }
  | {
      kind: 'confirm';
      title: string;
      description: string;
      confirmLabel?: string;
      danger?: boolean;
      onConfirm: () => void;
    }
  | {
      kind: 'pick';
      title: string;
      description?: string;
      options: Array<{ label: string; detail: string; value: string }>;
      onPick: (value: string) => void;
    };

interface AppModalProps {
  modal: ModalState | null;
  onClose: () => void;
}

export function AppModal({ modal, onClose }: AppModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(Boolean(modal), dialogRef);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!modal) return;
    if (modal.kind === 'prompt') {
      setValue(modal.defaultValue ?? '');
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 0);
    }
  }, [modal]);

  useEffect(() => {
    if (!modal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, onClose]);

  if (!modal) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md overflow-hidden rounded-xl border p-5"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {modal.title}
            </h2>
            {modal.description && (
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {modal.description}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label={t('lightbox.closeDialog')}
            onClick={onClose}
            className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        {modal.kind === 'prompt' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = value.trim();
              if (!trimmed) return;
              onClose();
              modal.onConfirm(trimmed);
            }}
          >
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={modal.placeholder}
              className="mb-4 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: 'var(--border)',
                  color: 'var(--text-secondary)',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!value.trim()}
                className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                style={{ background: 'var(--accent)' }}
              >
                {modal.confirmLabel ?? 'Create'}
              </button>
            </div>
          </form>
        )}

        {modal.kind === 'confirm' && (
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                modal.onConfirm();
              }}
              className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
              style={{
                background: modal.danger ? 'var(--danger)' : 'var(--accent)',
              }}
            >
              {modal.confirmLabel ?? 'Confirm'}
            </button>
          </div>
        )}

        {modal.kind === 'pick' && (
          <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
            {modal.options.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onClose();
                  modal.onPick(opt.value);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-hover)]"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <FileText size={14} style={{ color: 'var(--accent)' }} />
                <span className="min-w-0 flex-1 truncate font-medium">{opt.label}</span>
                <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
                  {opt.detail}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
