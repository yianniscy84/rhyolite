import { useTranslation } from 'react-i18next';
import { Search, X } from 'lucide-react';
import type { SearchResult, TagItem, TaskItem } from '../types';

function highlightText(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase() ? (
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
  onQueryChange: (next: string) => void;
  onClear: () => void;
  onActiveIndexChange: (index: number) => void;
  onSelectNote: (path: string) => void;
}

export function SearchPanel({
  query,
  results,
  activeIndex,
  onQueryChange,
  onClear,
  onActiveIndexChange,
  onSelectNote,
}: SearchPanelProps) {
  const { t } = useTranslation();
  return (
    <div className="p-2">
      <div
        className="mb-2 flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 focus-within:border-[var(--accent)]"
        style={{
          background: 'var(--bg-base)',
          borderColor: 'var(--border)',
        }}
      >
        <Search size={12} style={{ color: 'var(--text-muted)' }} />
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
              onSelectNote(results[activeIndex].path);
            }
          }}
          placeholder={t('sidebarPanels.searchPlaceholder')}
          autoFocus
          className="w-full bg-transparent text-xs outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
        {query && (
          <button
            type="button"
            aria-label={t('sidebarPanels.clearSearch')}
            onClick={onClear}
            className="rounded p-0.5 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="mb-2 flex flex-wrap gap-1 px-0.5">
        {['tag:#', 'path:', 'has:task'].map((chip) => (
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
      </div>

      {query.trim() && results.length === 0 ? (
        <p className="px-2 py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          {t('sidebarPanels.noResults')}
        </p>
      ) : (
        <div className="space-y-1.5">
          {results.map((res, idx) => {
            const isSel = idx === activeIndex;
            return (
              <button
                key={res.path}
                type="button"
                onMouseEnter={() => onActiveIndexChange(idx)}
                onClick={() => onSelectNote(res.path)}
                className="w-full rounded-lg border p-2 text-left transition-colors hover:border-[var(--accent)]"
                style={{
                  background: isSel ? 'var(--accent-surface)' : 'var(--bg-elevated)',
                  borderColor: isSel ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              >
                <div className="truncate text-xs font-medium">{highlightText(res.title, query)}</div>
                <div className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {res.folder || 'root'}
                </div>
                {res.snippet && (
                  <div
                    className="mt-1 line-clamp-2 text-[11px] leading-snug"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {highlightText(res.snippet, query)}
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
  onSelectTag: (tag: string | null) => void;
  onSelectNote: (path: string) => void;
}

export function TagsPanel({
  tags,
  selectedTag,
  activeTagObj,
  onSelectTag,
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
                className="px-1 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('sidebarPanels.notesWithTag', { tag: activeTagObj.tag })}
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
