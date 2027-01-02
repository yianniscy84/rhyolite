import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bookmark, BookmarkPlus, Pencil, Replace, Search, Trash2, X } from 'lucide-react';
import type { SavedSearch, SearchResult, TagItem, TaskItem } from '../types';

function highlightText(
  text: string,
  query: string,
  options?: { caseSensitive?: boolean; wholeWord?: boolean },
) {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = options?.wholeWord ? `\\b(${escaped})\\b` : `(${escaped})`;
  const flags = options?.caseSensitive ? 'g' : 'gi';
  const re = new RegExp(pattern, flags);
  const parts = text.split(re);
  if (parts.length <= 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="search-mark">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

interface SearchPanelProps {
  query: string;
  results: SearchResult[];
  activeIndex: number;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  savedSearches?: SavedSearch[];
  readOnly?: boolean;
  onQueryChange: (next: string) => void;
  onCaseSensitiveChange?: (next: boolean) => void;
  onWholeWordChange?: (next: boolean) => void;
  onSaveSearch?: (name: string) => void;
  onDeleteSavedSearch?: (id: string) => void;
  onApplySavedSearch?: (item: SavedSearch) => void;
  onOpenReplace?: () => void;
  onClear: () => void;
  onActiveIndexChange: (index: number) => void;
  onSelectNote: (path: string, line?: number) => void;
}

export function SearchPanel({
  query,
  results,
  activeIndex,
  caseSensitive = false,
  wholeWord = false,
  savedSearches = [],
  readOnly = false,
  onQueryChange,
  onCaseSensitiveChange,
  onWholeWordChange,
  onSaveSearch,
  onDeleteSavedSearch,
  onApplySavedSearch,
  onOpenReplace,
  onClear,
  onActiveIndexChange,
  onSelectNote,
}: SearchPanelProps) {
  const { t } = useTranslation();
  const [savingName, setSavingName] = useState(false);
  const [newName, setNewName] = useState('');

  const submitSave = () => {
    const trimmed = newName.trim() || query.trim().slice(0, 32);
    if (!trimmed || !query.trim() || !onSaveSearch) return;
    onSaveSearch(trimmed);
    setNewName('');
    setSavingName(false);
  };

  return (
    <div className="p-2">
      <div
        className="mb-1.5 flex items-center gap-1 rounded-md border px-2 py-1.5 focus-within:border-[var(--accent)]"
        style={{
          background: 'var(--bg-base)',
          borderColor: 'var(--border)',
        }}
      >
        <Search size={12} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            onActiveIndexChange(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              onActiveIndexChange(Math.min(activeIndex + 1, Math.max(results.length - 1, 0)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              onActiveIndexChange(Math.max(activeIndex - 1, 0));
            } else if (e.key === 'Enter' && results[activeIndex]) {
              e.preventDefault();
              onSelectNote(results[activeIndex].path, results[activeIndex].line);
            }
          }}
          placeholder={t('sidebarPanels.searchPlaceholder')}
          autoFocus
          className="min-w-0 flex-1 bg-transparent text-xs outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
        {onCaseSensitiveChange && (
          <button
            type="button"
            title={t('sidebarPanels.matchCase')}
            aria-label={t('sidebarPanels.matchCase')}
            aria-pressed={caseSensitive}
            onClick={() => onCaseSensitiveChange(!caseSensitive)}
            className="shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold transition-colors"
            style={{
              background: caseSensitive ? 'var(--accent-surface)' : 'transparent',
              color: caseSensitive ? 'var(--accent-fg)' : 'var(--text-muted)',
            }}
          >
            Aa
          </button>
        )}
        {onWholeWordChange && (
          <button
            type="button"
            title={t('sidebarPanels.wholeWord')}
            aria-label={t('sidebarPanels.wholeWord')}
            aria-pressed={wholeWord}
            onClick={() => onWholeWordChange(!wholeWord)}
            className="shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold underline decoration-dotted transition-colors"
            style={{
              background: wholeWord ? 'var(--accent-surface)' : 'transparent',
              color: wholeWord ? 'var(--accent-fg)' : 'var(--text-muted)',
            }}
          >
            ab
          </button>
        )}
        {query && (
          <button
            type="button"
            aria-label={t('sidebarPanels.clearSearch')}
            onClick={onClear}
            className="shrink-0 rounded p-0.5 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-1 px-0.5">
        {['tag:#', 'path:', 'has:task', 'before:', 'after:'].map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => onQueryChange(query.trim() ? `${query.trim()} ${chip}` : chip)}
            className="rounded border px-1.5 py-0.5 text-[10px] transition-colors hover:border-[var(--accent)]"
            style={{
              background: 'var(--bg-base)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            {chip}
          </button>
        ))}
        {!readOnly && onOpenReplace && (
          <button
            type="button"
            onClick={onOpenReplace}
            title={t('sidebarPanels.openReplace')}
            className="ml-auto inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors hover:border-[var(--accent)]"
            style={{
              background: 'var(--bg-base)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Replace size={10} />
            {t('sidebarPanels.replaceShort')}
          </button>
        )}
      </div>

      {/* Save current search bar */}
      {!readOnly && onSaveSearch && query.trim() && (
        <div className="mb-2 px-0.5">
          {savingName ? (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                submitSave();
              }}
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t('sidebarPanels.savedSearchNamePlaceholder')}
                autoFocus
                className="min-w-0 flex-1 rounded border px-1.5 py-0.5 text-[11px] outline-none focus:border-[var(--accent)]"
                style={{
                  background: 'var(--bg-base)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                style={{ background: 'var(--accent)', color: '#fff' }}
              >
                {t('common.save')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSavingName(false);
                  setNewName('');
                }}
                className="rounded p-0.5 hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X size={11} />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setNewName(query.trim().slice(0, 32));
                setSavingName(true);
              }}
              className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10px] transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <BookmarkPlus size={11} />
              {t('sidebarPanels.saveSearch')}
            </button>
          )}
        </div>
      )}

      {/* Saved searches list (shown when query is empty) */}
      {!query.trim() && savedSearches.length > 0 && (
        <div className="mb-2 space-y-1 px-0.5">
          <div
            className="flex items-center gap-1 px-0.5 text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            <Bookmark size={10} />
            {t('sidebarPanels.savedSearches')}
          </div>
          {savedSearches.map((item) => (
            <div
              key={item.id}
              className="group flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors hover:border-[var(--accent)]"
              style={{
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={() =>
                  onApplySavedSearch ? onApplySavedSearch(item) : onQueryChange(item.query)
                }
                className="min-w-0 flex-1 text-left"
              >
                <div className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                  {item.name}
                </div>
                <div className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {item.query}
                </div>
              </button>
              {!readOnly && onDeleteSavedSearch && (
                <button
                  type="button"
                  aria-label={t('sidebarPanels.deleteSavedSearch')}
                  onClick={() => onDeleteSavedSearch(item.id)}
                  className="shrink-0 rounded p-0.5 opacity-60 hover:bg-[var(--bg-hover)] hover:opacity-100"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 size={11} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {query.trim() && results.length === 0 ? (
        <p className="px-2 py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          {t('sidebarPanels.noResults')}
        </p>
      ) : (
        <div className="space-y-1.5">
          {results.map((res, idx) => {
            const isSel = idx === activeIndex;
            const hlQuery = res.match_query ?? query;
            const hlOpts = { caseSensitive, wholeWord };
            return (
              <button
                key={res.path}
                type="button"
                onMouseEnter={() => onActiveIndexChange(idx)}
                onClick={() => onSelectNote(res.path, res.line)}
                className="w-full rounded-lg border p-2 text-left transition-colors hover:border-[var(--accent)]"
                style={{
                  background: isSel ? 'var(--accent-surface)' : 'var(--bg-elevated)',
                  borderColor: isSel ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-medium">
                    {highlightText(res.title, hlQuery, hlOpts)}
                  </span>
                  {res.line ? (
                    <span className="shrink-0 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      :{res.line}
                    </span>
                  ) : null}
                </div>
                <div className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {res.folder || 'root'}
                </div>
                {res.snippet && (
                  <div
                    className="mt-1 line-clamp-2 text-[11px] leading-snug"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {highlightText(res.snippet, hlQuery, hlOpts)}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface TasksPanelProps {
  tasks: TaskItem[];
  filter: string;
  showCompleted: boolean;
  readOnly: boolean;
  onFilterChange: (next: string) => void;
  onShowCompletedChange: (checked: boolean) => void;
  onToggleTask: (path: string, line: number) => void;
  onSelectNote: (path: string) => void;
}

export function TasksPanel({
  tasks,
  filter,
  showCompleted,
  readOnly,
  onFilterChange,
  onShowCompletedChange,
  onToggleTask,
  onSelectNote,
}: TasksPanelProps) {
  const { t } = useTranslation();
  const tf = filter.trim().toLowerCase();
  const filteredTasks = tf
    ? tasks.filter(
        (t) =>
          t.text.toLowerCase().includes(tf) ||
          t.title.toLowerCase().includes(tf) ||
          t.path.toLowerCase().includes(tf),
      )
    : tasks;

  const grouped = new Map<string, { title: string; path: string; items: TaskItem[] }>();
  for (const t of filteredTasks) {
    const existing = grouped.get(t.path);
    if (existing) existing.items.push(t);
    else grouped.set(t.path, { title: t.title, path: t.path, items: [t] });
  }
  const groups = Array.from(grouped.values());

  return (
    <div className="p-2 text-xs">
      <div
        className="mb-2 flex items-center gap-1.5 rounded-md border px-2 py-1 focus-within:border-[var(--accent)]"
        style={{
          background: 'var(--bg-base)',
          borderColor: 'var(--border)',
        }}
      >
        <Search size={11} style={{ color: 'var(--text-muted)' }} />
        <input
          type="text"
          value={filter}
          onChange={(e) => onFilterChange(e.target.value)}
          placeholder={t('sidebarPanels.filterTasksPlaceholder')}
          className="w-full bg-transparent text-[11px] outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
        {filter && (
          <button
            type="button"
            aria-label={t('sidebarPanels.clearTaskFilter')}
            onClick={() => onFilterChange('')}
            className="rounded p-0.5 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={11} />
          </button>
        )}
      </div>

      <div className="mb-2 flex items-center justify-between px-1">
        <span
          className="text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('sidebarPanels.tasksCount', { count: filteredTasks.length })}
        </span>
        <label className="flex cursor-pointer items-center gap-1.5 text-[11px]">
          <input
            type="checkbox"
            checked={showCompleted}
            onChange={(e) => onShowCompletedChange(e.target.checked)}
            className="h-3 w-3 rounded accent-[var(--accent)]"
          />
          <span style={{ color: 'var(--text-muted)' }}>{t('sidebarPanels.done')}</span>
        </label>
      </div>

      {groups.length === 0 ? (
        <p className="px-2 py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          {showCompleted ? t('sidebarPanels.noTasks') : t('sidebarPanels.noOpenTasks')}
        </p>
      ) : (
        <div className="space-y-2.5">
          {groups.map((grp) => {
            const doneCount = grp.items.filter((i) => i.checked).length;
            return (
              <div
                key={grp.path}
                className="overflow-hidden rounded-lg border"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <button
                  type="button"
                  onClick={() => onSelectNote(grp.path)}
                  className="flex w-full items-center justify-between border-b px-2.5 py-1.5 text-left text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span className="truncate">{grp.title}</span>
                  <span className="ml-2 shrink-0 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {showCompleted ? `${doneCount}/${grp.items.length}` : grp.items.length}
                  </span>
                </button>
                <div className="divide-y divide-[var(--border-subtle)]" style={{ borderColor: 'var(--border-subtle)' }}>
                  {grp.items.map((task) => (
                    <label
                      key={`${task.path}:${task.line}`}
                      className="flex cursor-pointer items-start gap-2 px-2.5 py-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={task.checked}
                        disabled={readOnly}
                        onChange={() => onToggleTask(task.path, task.line)}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded accent-[var(--accent)]"
                      />
                      <span
                        className={`min-w-0 flex-1 break-words leading-snug ${
                          task.checked ? 'line-through opacity-60' : ''
                        }`}
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {task.text}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface TagsPanelProps {
  tags: TagItem[];
  selectedTag: string | null;
  activeTagObj: TagItem | null;
  readOnly?: boolean;
  onSelectTag: (tag: string | null) => void;
  onRenameTag?: (tag: string) => void;
  onSelectNote: (path: string) => void;
}

export function TagsPanel({
  tags,
  selectedTag,
  activeTagObj,
  readOnly = false,
  onSelectTag,
  onRenameTag,
  onSelectNote,
}: TagsPanelProps) {
  const { t } = useTranslation();
  return (
    <div className="p-2">
      {tags.length === 0 ? (
        <p className="px-2 py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          {t('sidebarPanels.noTags')}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5 pb-2">
            {tags.map((t) => {
              const active = selectedTag?.toLowerCase() === t.tag.toLowerCase();
              return (
                <button
                  key={t.tag}
                  type="button"
                  onClick={() => onSelectTag(active ? null : t.tag)}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                  style={{
                    background: active ? 'var(--accent)' : 'var(--accent-soft)',
                    color: active ? '#ffffff' : 'var(--accent)',
                  }}
                >
                  #{t.tag}
                  <span className="opacity-75">{t.count}</span>
                </button>
              );
            })}
          </div>
          {activeTagObj && (
            <div
              className="mt-2 space-y-1 border-t pt-2"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div
                className="flex items-center justify-between gap-2 px-1 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                <span className="truncate">{t('sidebarPanels.notesWithTag', { tag: activeTagObj.tag })}</span>
                {!readOnly && onRenameTag && (
                  <button
                    type="button"
                    onClick={() => onRenameTag(activeTagObj.tag)}
                    title={t('sidebarPanels.renameTag')}
                    aria-label={t('sidebarPanels.renameTag')}
                    className="shrink-0 rounded p-0.5 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Pencil size={11} />
                  </button>
                )}
              </div>
              {activeTagObj.notes.map((p) => {
                const title = p.split('/').pop()?.replace(/\.md$/i, '') ?? p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onSelectNote(p)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-[var(--bg-hover)]"
                  >
                    <span className="truncate">{title}</span>
                    <span
                      className="ml-2 shrink-0 text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : 'root'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
