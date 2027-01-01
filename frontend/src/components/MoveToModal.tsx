import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Folder, FolderPlus, X } from 'lucide-react';
import type { TreeNode } from '../types';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface MoveToModalProps {
  open: boolean;
  /** Vault-relative paths of the notes/folders being moved. */
  sources: string[];
  tree: TreeNode[];
  onClose: () => void;
  onMove: (targetFolder: string) => void;
  onCreateFolder: (path: string) => Promise<void>;
}

export function collectFolders(nodes: TreeNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.type !== 'folder') continue;
    out.push(n.path);
    if (n.children) collectFolders(n.children, out);
  }
  return out;
}

/** A folder is a valid target unless it is (inside) one of the folders being moved. */
export function isValidTarget(folder: string, sources: string[]): boolean {
  return !sources.some((s) => folder === s || folder.startsWith(`${s}/`));
}

export function MoveToModal({
  open,
  sources,
  tree,
  onClose,
  onMove,
  onCreateFolder,
}: MoveToModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  useFocusTrap(open, dialogRef);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [extra, setExtra] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    setNewName('');
    setError(null);
    setExtra([]);
    const id = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const options = useMemo(() => {
    const all = Array.from(new Set([...collectFolders(tree), ...extra])).sort((a, b) =>
      a.localeCompare(b),
    );
    const q = query.trim().toLowerCase();
    const folders = all.filter(
      (f) => isValidTarget(f, sources) && (!q || f.toLowerCase().includes(q)),
    );
    const showRoot = !q || t('sidebarPanels.root').toLowerCase().includes(q);
    return showRoot ? ['', ...folders] : folders;
  }, [tree, extra, query, sources, t]);

  useEffect(() => {
    setActive((prev) => Math.min(prev, Math.max(options.length - 1, 0)));
  }, [options.length]);

  if (!open) return null;

  const label = (folder: string) => folder || t('sidebarPanels.root');

  const choose = (folder: string) => {
    onClose();
    onMove(folder);
  };

  const submitNewFolder = async () => {
    const name = newName.trim().replace(/^\/+|\/+$/g, '');
    if (!name) return;
    const parent = options[active] ?? '';
    const path = parent ? `${parent}/${name}` : name;
    try {
      await onCreateFolder(path);
      setExtra((prev) => [...prev, path]);
      setNewName('');
      setError(null);
      setQuery('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('movePicker.createFailed'));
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
        aria-label={t('movePicker.title', { count: sources.length })}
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
            {t('movePicker.title', { count: sources.length })}
          </h2>
          <button
            type="button"
            aria-label={t('movePicker.close')}
            onClick={onClose}
            className="rounded p-1 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        <input
          ref={searchRef}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="move-to-list"
          aria-activedescendant={`move-to-opt-${active}`}
          value={query}
          placeholder={t('movePicker.searchPlaceholder')}
          aria-label={t('movePicker.searchPlaceholder')}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => Math.min(i + 1, options.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (options.length > 0) choose(options[active]);
            }
          }}
          className="mb-2 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          style={{
            background: 'var(--bg-base)',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        />

        <div
          id="move-to-list"
          role="listbox"
          aria-label={t('movePicker.folders')}
          className="mb-3 max-h-64 overflow-y-auto rounded-lg border"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {options.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('movePicker.noFolders')}
            </div>
          ) : (
            options.map((folder, i) => (
              <div
                key={folder || '__root__'}
                id={`move-to-opt-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(folder)}
                className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[13px]"
                style={{
                  background: i === active ? 'var(--bg-active)' : undefined,
                  color: 'var(--text-secondary)',
                }}
              >
                <Folder size={13} className="shrink-0 opacity-70" />
                <span className="min-w-0 truncate">{label(folder)}</span>
              </div>
            ))
          )}
        </div>

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submitNewFolder();
          }}
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t('movePicker.newFolderPlaceholder')}
            aria-label={t('movePicker.newFolderPlaceholder')}
            className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
            style={{
              background: 'var(--bg-base)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <FolderPlus size={12} /> {t('movePicker.createFolder')}
          </button>
        </form>
        {error && (
          <div role="alert" className="mt-2 text-[11px]" style={{ color: 'var(--danger)' }}>
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
