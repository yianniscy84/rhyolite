import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Folder, FolderPlus, X } from 'lucide-react';
import { api } from '../../api';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { collectFolders } from '../MoveToModal';

interface VaultFolderPickerModalProps {
  open: boolean;
  title: string;
  currentPath: string;
  allowRoot?: boolean;
  onClose: () => void;
  onSelect: (folderPath: string) => void;
}

export function VaultFolderPickerModal({
  open,
  title,
  currentPath,
  allowRoot = false,
  onClose,
  onSelect,
}: VaultFolderPickerModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  useFocusTrap(open, dialogRef);

  const [folders, setFolders] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setNewName('');
    setError(null);
    setActive(0);
    setLoading(true);
    let cancelled = false;
    api
      .tree()
      .then((res) => {
        if (cancelled) return;
        const collected = Array.from(new Set(collectFolders(res.tree))).sort((a, b) =>
          a.localeCompare(b),
        );
        setFolders(collected);
      })
      .catch(() => {
        if (!cancelled) setError(t('settings.vault.folderPickerLoadError'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    const id = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [open, t]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const normalizedCurrent = currentPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = folders.filter((f) => !q || f.toLowerCase().includes(q));
    const showRoot = allowRoot && (!q || t('sidebarPanels.root').toLowerCase().includes(q));
    return showRoot ? ['', ...filtered] : filtered;
  }, [folders, query, allowRoot, t]);

  useEffect(() => {
    setActive((prev) => Math.min(prev, Math.max(options.length - 1, 0)));
  }, [options.length]);

  if (!open) return null;

  const choose = (folder: string) => {
    onSelect(folder);
    onClose();
  };

  const handleCreate = async () => {
    const trimmed = newName.trim().replace(/^\/+|\/+$/g, '');
    if (!trimmed) return;
    setCreating(true);
    setError(null);
    try {
      await api.createFolder(trimmed);
      setFolders((prev) =>
        Array.from(new Set([...prev, trimmed])).sort((a, b) => a.localeCompare(b)),
      );
      setNewName('');
      onSelect(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.vault.folderPickerCreateError'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-xl border shadow-2xl"
        style={{
          background: 'var(--bg-base)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Folder size={15} style={{ color: 'var(--accent)' }} />
            <span>{title}</span>
          </span>
          <button
            type="button"
            aria-label={t('settings.close')}
            onClick={onClose}
            className="rounded-md p-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        <div className="border-b px-3 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, Math.max(options.length - 1, 0)));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter' && options[active] !== undefined) {
                e.preventDefault();
                choose(options[active]);
              }
            }}
            placeholder={t('settings.vault.folderPickerSearch')}
            aria-label={t('settings.vault.folderPickerSearch')}
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="min-h-[160px] flex-1 overflow-y-auto p-1.5">
          {loading ? (
            <div className="px-3 py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('settings.vault.folderPickerLoading')}
            </div>
          ) : options.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('settings.vault.folderPickerEmpty')}
            </div>
          ) : (
            options.map((folder, i) => {
              const selected = folder === normalizedCurrent;
              const highlighted = i === active;
              const label = folder || t('sidebarPanels.root');
              return (
                <button
                  key={folder || '__root__'}
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(folder)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors"
                  style={{
                    background: highlighted ? 'var(--bg-hover)' : undefined,
                    color: selected ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Folder
                      size={13}
                      className="shrink-0"
                      style={{ color: selected ? 'var(--accent)' : 'var(--text-muted)' }}
                    />
                    <span className="truncate">{label}</span>
                  </span>
                  {selected && <Check size={13} className="shrink-0" />}
                </button>
              );
            })
          )}
        </div>

        <div
          className="space-y-1.5 border-t px-3 py-2.5"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-sidebar)' }}
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleCreate();
                }
              }}
              placeholder={t('settings.vault.folderPickerNewPlaceholder')}
              aria-label={t('settings.vault.folderPickerNewPlaceholder')}
              className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              disabled={creating || !newName.trim()}
              onClick={() => void handleCreate()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <FolderPlus size={13} />
              <span>{t('settings.vault.folderPickerCreate')}</span>
            </button>
          </div>
          {error && (
            <div className="text-[11px]" style={{ color: 'var(--danger)' }}>
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
