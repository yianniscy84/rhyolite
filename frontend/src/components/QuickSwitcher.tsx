import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  CheckSquare,
  Database,
  FilePlus,
  FileText,
  Moon,
  Network,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { NoteSummary } from '../types';
import { getMatchedAlias, getNoteAliases, noteMatchesQuery } from '../utils/noteAliases';

export interface PaletteAction {
  id: string;
  label: string;
  detail?: string;
  icon: 'new' | 'daily' | 'graph' | 'settings' | 'theme' | 'live' | 'tasks' | 'reindex' | 'vault' | 'format';
  run: () => void;
}

interface QuickSwitcherProps {
  open: boolean;
  notes: NoteSummary[];
  actions: PaletteAction[];
  recentPaths?: string[];
  onClose: () => void;
  onSelectNote: (path: string) => void;
  onCreateNote: (name: string) => void;
  onClearRecent?: () => void;
}

interface SwitcherItem {
  id: string;
  label: string;
  detail: string;
  kind: 'note' | 'create' | 'action';
  path?: string;
  action?: PaletteAction;
  group?: 'recent' | 'notes';
}

function ActionIcon({ kind }: { kind: PaletteAction['icon'] }) {
  const cls = { color: 'var(--accent)' };
  switch (kind) {
    case 'new':
      return <FilePlus size={15} style={cls} />;
    case 'daily':
      return <CalendarDays size={15} style={cls} />;
    case 'graph':
      return <Network size={15} style={cls} />;
    case 'settings':
      return <Settings size={15} style={cls} />;
    case 'theme':
      return <Moon size={15} style={cls} />;
    case 'live':
      return <Sparkles size={15} style={cls} />;
    case 'tasks':
      return <CheckSquare size={15} style={cls} />;
    case 'reindex':
      return <RefreshCw size={15} style={cls} />;
    case 'vault':
      return <Database size={15} style={cls} />;
    case 'format':
      return <Wand2 size={15} style={cls} />;
  }
}

export function QuickSwitcher({
  open,
  notes,
  actions,
  recentPaths,
  onClose,
  onSelectNote,
  onCreateNote,
  onClearRecent,
}: QuickSwitcherProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const items = useMemo<SwitcherItem[]>(() => {
    const q = query.trim().toLowerCase();
    const toNoteItem = (n: NoteSummary, group?: SwitcherItem['group']): SwitcherItem => {
      const aliases = getNoteAliases(n);
      const matchedAlias = q ? getMatchedAlias(n, q) : null;
      const detail = matchedAlias
        ? t('quickSwitcher.alias', { alias: matchedAlias })
        : aliases.length > 0
          ? `${n.folder || 'root'} · ${aliases.join(', ')}`
          : n.folder || 'root';
      return {
        id: `note:${n.path}`,
        label: n.title,
        detail,
        kind: 'note',
        path: n.path,
        group,
      };
    };

    let matchedNotes: SwitcherItem[];
    if (q) {
      matchedNotes = notes
        .filter((n) => noteMatchesQuery(n, q))
        .slice(0, 12)
        .map((n) => toNoteItem(n));
    } else {
      const byPath = new Map(notes.map((n) => [n.path, n]));
      const seen = new Set<string>();
      const recentItems: SwitcherItem[] = [];
      for (const path of recentPaths ?? []) {
        const note = byPath.get(path);
        if (!note || seen.has(note.path)) continue;
        seen.add(note.path);
        recentItems.push(toNoteItem(note, 'recent'));
        if (recentItems.length >= 8) break;
      }
      const restItems = notes
        .filter((n) => !seen.has(n.path))
        .slice(0, 6)
        .map((n) => toNoteItem(n, 'notes'));
      matchedNotes = [...recentItems, ...restItems];
    }

    const matchedActions: SwitcherItem[] = actions
      .filter((a) => !q || a.label.toLowerCase().includes(q) || (a.detail ?? '').toLowerCase().includes(q))
      .map((a) => ({
        id: `action:${a.id}`,
        label: a.label,
        detail: a.detail ?? 'Command',
        kind: 'action',
        action: a,
      }));

    const out: SwitcherItem[] = [...matchedNotes, ...matchedActions];

    if (query.trim()) {
      const exactExists = notes.some(
        (n) =>
          n.title.toLowerCase() === q ||
          n.path.toLowerCase() === q ||
          n.path.toLowerCase() === `${q}.md` ||
          getNoteAliases(n).some((alias) => alias.toLowerCase() === q),
      );
      if (!exactExists) {
        out.push({
          id: `create:${query.trim()}`,
          label: `Create "${query.trim()}"`,
          detail: 'New note',
          kind: 'create',
        });
      }
    }
    return out;
  }, [notes, actions, query, recentPaths, t]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const showGroupHeaders = !query.trim() && items.some((item) => item.group === 'recent');

  const activate = (item: SwitcherItem | undefined) => {
    if (!item) return;
    if (item.kind === 'note' && item.path) {
      onSelectNote(item.path);
    } else if (item.kind === 'create') {
      onCreateNote(query.trim());
    } else if (item.kind === 'action' && item.action) {
      item.action.run();
    }
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % Math.max(items.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + Math.max(items.length, 1)) % Math.max(items.length, 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      activate(items[activeIndex]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 pt-[13vh] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div
          className="flex items-center gap-2.5 border-b px-4 py-3"
          style={{ borderColor: 'var(--border)' }}
        >
          <Search size={16} style={{ color: 'var(--text-muted)' }} />
          <input
            ref={inputRef}
            id="quick-switcher-input"
            name="quickSwitcher"
            type="text"
            aria-label={t('quickSwitcherExtra.searchAria')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('quickSwitcherExtra.searchPlaceholder')}
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <kbd
            className="rounded-md border px-1.5 py-0.5 text-[10px]"
            style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-96 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              No matching notes or commands.
            </div>
          ) : (
            items.map((item, idx) => {
              const selected = idx === activeIndex;
              const showRecentHeader =
                showGroupHeaders && item.group === 'recent' && items[idx - 1]?.group !== 'recent';
              const showAllHeader =
                showGroupHeaders && item.group === 'notes' && items[idx - 1]?.group !== 'notes';
              return (
                <Fragment key={item.id}>
                  {showRecentHeader && (
                    <div
                      className="flex items-center justify-between px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>{t('quickSwitcher.recent')}</span>
                      {onClearRecent && (
                        <button
                          type="button"
                          onClick={onClearRecent}
                          className="rounded px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal transition-colors hover:bg-[var(--bg-hover)]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {t('quickSwitcher.clearRecent')}
                        </button>
                      )}
                    </div>
                  )}
                  {showAllHeader && (
                    <div
                      className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t('quickSwitcher.allNotes')}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => activate(item)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors"
                    style={{
                      background: selected ? 'var(--accent-surface)' : undefined,
                      color: selected ? 'var(--accent-fg)' : 'var(--text-secondary)',
                    }}
                  >
                    {item.kind === 'note' && (
                      <FileText
                        size={15}
                        style={{ color: selected ? 'var(--accent-fg)' : 'var(--text-muted)' }}
                      />
                    )}
                    {item.kind === 'create' && (
                      <FilePlus size={15} style={{ color: 'var(--accent)' }} />
                    )}
                    {item.kind === 'action' && item.action && <ActionIcon kind={item.action.icon} />}
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    <span className="shrink-0 text-[11px] opacity-70">{item.detail}</span>
                  </button>
                </Fragment>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
