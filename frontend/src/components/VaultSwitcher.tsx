import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronsUpDown,
  Database,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { VaultItem } from '../types';

interface VaultSwitcherProps {
  activeVault: string;
  vaults: VaultItem[];
  hiddenVaults?: string[];
  multiVault: boolean;
  readOnly: boolean;
  onSelect: (name: string) => void;
  onCreate: () => void;
  onRename: (name: string) => void;
  onClose: (name: string) => void;
  onReopen: (name: string) => void;
  onDelete: (name: string) => void;
  dropUp?: boolean;
}

export function VaultSwitcher({
  activeVault,
  vaults,
  hiddenVaults = [],
  multiVault,
  readOnly,
  onSelect,
  onCreate,
  onRename,
  onClose,
  onReopen,
  onDelete,
  dropUp = false,
}: VaultSwitcherProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const canManage = multiVault && !readOnly;
  const totalCount = vaults.length + hiddenVaults.length;
  const displayNameFor = (v: VaultItem) => v.nickname?.trim() || v.name;
  const activeItem = vaults.find((v) => v.active || v.name === activeVault);
  const activeLabel = activeItem ? displayNameFor(activeItem) : activeVault || 'Vault';
  const activeTitle =
    activeItem && activeItem.nickname?.trim()
      ? `${activeItem.nickname.trim()} (${activeItem.name})`
      : undefined;

  return (
    <div
      ref={rootRef}
      className={dropUp ? 'relative px-2.5 py-2' : 'relative border-b px-2.5 py-2'}
      style={dropUp ? undefined : { borderColor: 'var(--border-subtle)' }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--bg-hover)]"
        style={{
          background: 'var(--bg-base)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
        }}
        aria-expanded={open}
        title={activeTitle}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Database size={13} className="shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="truncate font-medium">{activeLabel}</span>
        </span>
        <ChevronsUpDown size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
      </button>

      {open && (
        <div
          className={`absolute left-2.5 right-2.5 z-40 overflow-hidden rounded-xl border p-1.5 text-xs ${
            dropUp ? 'bottom-[46px]' : 'top-[46px]'
          }`}
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          <div
            className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            Vaults
          </div>
          <div className="max-h-56 space-y-0.5 overflow-y-auto">
            {vaults.map((v) => {
              const label = displayNameFor(v);
              const itemTitle = v.nickname?.trim() ? `${label} (${v.name})` : undefined;
              return (
              <div
                key={v.name}
                className="group relative flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  background: v.active ? 'var(--accent-surface)' : undefined,
                  color: v.active ? 'var(--accent-fg)' : 'var(--text-primary)',
                }}
              >
                <button
                  type="button"
                  title={itemTitle}
                  onClick={() => {
                    setOpen(false);
                    if (!v.active) onSelect(v.name);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  {v.active ? (
                    <Check size={12} className="shrink-0" />
                  ) : (
                    <span className="w-3 shrink-0" />
                  )}
                  <span className="truncate font-medium">{label}</span>
                </button>

                {/* Note count at rest; hover actions on hover/focus */}
                <span
                  className={
                    canManage
                      ? 'shrink-0 text-[10px] opacity-70 group-hover:hidden group-focus-within:hidden'
                      : 'shrink-0 text-[10px] opacity-70'
                  }
                >
                  {v.note_count}
                </span>

                {canManage && (
                  <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
                    <button
                      type="button"
                      title={`Rename ${v.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(false);
                        onRename(v.name);
                      }}
                      className="rounded p-1 transition-colors hover:bg-[var(--bg-elevated)]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <Pencil size={11} />
                    </button>
                    {vaults.length > 1 && (
                      <button
                        type="button"
                        title={`Close ${v.name} (hide without deleting)`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(false);
                          onClose(v.name);
                        }}
                        className="rounded p-1 transition-colors hover:bg-[var(--bg-elevated)]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <EyeOff size={11} />
                      </button>
                    )}
                    {totalCount > 1 && (
                      <button
                        type="button"
                        title={`Delete ${v.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(false);
                          onDelete(v.name);
                        }}
                        className="rounded p-1 transition-colors hover:bg-[var(--danger-soft)]"
                        style={{ color: 'var(--danger)' }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                )}
              </div>
              );
            })}
          </div>

          {canManage && hiddenVaults.length > 0 && (
            <>
              <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
              <div
                className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Closed ({hiddenVaults.length})
              </div>
              <div className="max-h-32 space-y-0.5 overflow-y-auto">
                {hiddenVaults.map((name) => (
                  <div
                    key={name}
                    className="group flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-left transition-colors hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onReopen(name);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                      title={`Reopen ${name}`}
                    >
                      <RotateCcw size={11} className="shrink-0" />
                      <span className="truncate">{name}</span>
                    </button>
                    <button
                      type="button"
                      title={`Delete ${name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(false);
                        onDelete(name);
                      }}
                      className="hidden shrink-0 rounded p-1 transition-colors hover:bg-[var(--danger-soft)] group-hover:flex group-focus-within:flex"
                      style={{ color: 'var(--danger)' }}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {canManage && (
            <>
              <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onCreate();
                }}
                className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--accent)' }}
              >
                <Plus size={13} />
                New vault
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
