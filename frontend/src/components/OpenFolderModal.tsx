import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, Folder, X } from 'lucide-react';
import { api } from '../api';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { FolderBrowseResponse } from '../types';

interface OpenFolderModalProps {
  open: boolean;
  onClose: () => void;
  onOpen: (path: string) => Promise<void>;
}

export function OpenFolderModal({ open, onClose, onOpen }: OpenFolderModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  useFocusTrap(open, dialogRef);
  const [path, setPath] = useState('');
  const [listing, setListing] = useState<FolderBrowseResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const browse = useCallback(
    async (target: string) => {
      try {
        const res = await api.browseFolders(target);
        setListing(res);
        setPath(res.path);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('openFolder.browseFailed'));
      }
    },
    [t],
  );

  useEffect(() => {
    if (!open) return;
    setPath('');
    setListing(null);
    setError(null);
    setBusy(false);
    void browse('');
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open, browse]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = async () => {
    const trimmed = path.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onOpen(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('openFolder.failed'));
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('openFolder.title')}
        className="w-full max-w-md overflow-hidden rounded-xl border p-5"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {t('openFolder.title')}
          </h2>
          <button
            type="button"
            aria-label={t('openFolder.close')}
            onClick={onClose}
            className="rounded p-1 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        <label
          htmlFor="open-folder-path"
          className="mb-1 block text-[11px] font-medium"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('openFolder.pathLabel')}
        </label>
        <input
          id="open-folder-path"
          ref={inputRef}
          type="text"
          value={path}
          placeholder={t('openFolder.pathPlaceholder')}
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void submit();
            }
          }}
          className="mb-2 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          style={{
            background: 'var(--bg-base)',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        />

        <div className="mb-1 flex items-center justify-between text-[11px]">
          <span style={{ color: 'var(--text-muted)' }}>{t('openFolder.browse')}</span>
          <button
            type="button"
            disabled={!listing?.parent}
            onClick={() => listing?.parent && void browse(listing.parent)}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[var(--bg-hover)] disabled:opacity-40"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowUp size={11} /> {t('openFolder.up')}
          </button>
        </div>
        <div
          className="mb-2 max-h-56 overflow-y-auto rounded-lg border p-1"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
        >
          {listing && listing.entries.length === 0 && (
            <div className="px-2 py-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('openFolder.empty')}
            </div>
          )}
          {listing?.entries.map((entry) => (
            <button
              key={entry.path}
              type="button"
              onClick={() => void browse(entry.path)}
              className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-primary)' }}
            >
              <Folder size={12} className="shrink-0 opacity-70" />
              <span className="truncate">{entry.name}</span>
            </button>
          ))}
        </div>
        {listing?.looks_like_vault && (
          <div className="mb-2 text-[11px]" style={{ color: 'var(--accent)' }}>
            {t('openFolder.looksLikeVault')}
          </div>
        )}

        {error && (
          <div role="alert" className="mb-2 text-xs" style={{ color: 'var(--danger)' }}>
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-3 py-1.5 text-xs hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            {t('openFolder.close')}
          </button>
          <button
            type="button"
            disabled={!path.trim() || busy}
            onClick={() => void submit()}
            className="rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
            style={{ background: 'var(--accent)', color: 'var(--accent-contrast, #fff)' }}
          >
            {t('openFolder.openThis')}
          </button>
        </div>
      </div>
    </div>
  );
}
