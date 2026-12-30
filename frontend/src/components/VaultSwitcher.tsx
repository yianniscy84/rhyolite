import { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Database, Plus } from 'lucide-react';
import type { VaultItem } from '../types';

interface VaultSwitcherProps {
  activeVault: string;
  vaults: VaultItem[];
  multiVault: boolean;
  readOnly: boolean;
  onSelect: (name: string) => void;
  onCreate: () => void;
}

export function VaultSwitcher({
  activeVault,
  vaults,
  multiVault,
  readOnly,
  onSelect,
  onCreate,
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
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div ref={rootRef} className="relative border-b px-2.5 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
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
      >
        <span className="flex min-w-0 items-center gap-2">
          <Database size={13} className="shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="truncate font-medium">{activeVault || 'Vault'}</span>
        </span>
        <ChevronsUpDown size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
      </button>

      {open && (
        <div
          className="absolute left-2.5 right-2.5 top-[46px] z-40 overflow-hidden rounded-xl border p-1.5 text-xs"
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
          <div className="max-h-48 space-y-0.5 overflow-y-auto">
            {vaults.map((v) => (
              <button
                key={v.name}
                type="button"
                onClick={() => {
                  setOpen(false);
                  if (!v.active) onSelect(v.name);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  background: v.active ? 'var(--accent-surface)' : undefined,
                  color: v.active ? 'var(--accent-fg)' : 'var(--text-primary)',
                }}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {v.active ? (
                    <Check size={12} className="shrink-0" />
                  ) : (
                    <span className="w-3 shrink-0" />
                  )}
                  <span className="truncate font-medium">{v.name}</span>
                </span>
                <span className="shrink-0 text-[10px] opacity-70">{v.note_count}</span>
              </button>
            ))}
          </div>

          {multiVault && !readOnly && (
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
