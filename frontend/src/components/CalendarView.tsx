import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  FileText,
  Flame,
  Hash,
} from 'lucide-react';
import { api } from '../api';
import type { NoteSummary } from '../types';

interface CalendarViewProps {
  notes: NoteSummary[];
  dailyFolder: string;
  activePath: string | null;
  readOnly: boolean;
  onOpenDate: (dateStr: string) => void;
  onSelectNote: (path: string) => void;
}

function toDateStr(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDays(dateStr: string, delta: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + delta);
  return toDateStr(d.getFullYear(), d.getMonth(), d.getDate());
}

function getIsoWeek(date: Date): number {
  const tmp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  return Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function formatReadableDate(dateStr: string, locale?: string): string {
  const d = parseDateStr(dateStr);
  return d.toLocaleDateString(locale || undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function makeExcerpt(rawContent: string): string {
  const withoutFm = rawContent.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
  const lines = withoutFm
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('```') && !l.startsWith('~~~'));
  const joined = lines.join(' ').replace(/\s+/g, ' ').trim();
  if (!joined) return 'Empty note.';
  return joined.length > 220 ? `${joined.slice(0, 217)}...` : joined;
}

export function CalendarView({
  notes,
  dailyFolder,
  activePath,
  readOnly,
  onOpenDate,
  onSelectNote,
}: CalendarViewProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language || undefined;
  const localizedMonths = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { month: 'long' });
    return Array.from({ length: 12 }, (_, idx) => fmt.format(new Date(2024, idx, 1)));
  }, [locale]);
  const localizedWeekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    // 2024-01-01 is Monday
    return Array.from({ length: 7 }, (_, idx) => fmt.format(new Date(2024, 0, idx + 1)));
  }, [locale]);

  const today = useMemo(() => new Date(), []);
  const todayStr = toDateStr(today.getFullYear(), today.getMonth(), today.getDate());

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayStr);

  const [previewExcerpt, setPreviewExcerpt] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Map YYYY-MM-DD -> NoteSummary (prefer notes inside dailyFolder)
  const dailyMap = useMemo(() => {
    const folderPrefix = `${dailyFolder.trim().replace(/^\/+|\/+$/g, '').toLowerCase()}/`;
    const map = new Map<string, NoteSummary>();
    for (const n of notes) {
      const m = n.title.match(/^(\d{4}-\d{2}-\d{2})$/);
      if (!m) continue;
      const dateStr = m[1];
      const existing = map.get(dateStr);
      const inDailyFolder = n.path.toLowerCase().startsWith(folderPrefix);
      if (!existing || inDailyFolder) {
        map.set(dateStr, n);
      }
    }
    return map;
  }, [dailyFolder, notes]);

  // Map YYYY-MM-DD -> non-daily notes modified on that local date
  const modifiedMap = useMemo(() => {
    const map = new Map<string, NoteSummary[]>();
    const dailyPaths = new Set(Array.from(dailyMap.values()).map((n) => n.path));
    for (const n of notes) {
      if (dailyPaths.has(n.path) || !n.mtime) continue;
      const d = new Date(n.mtime * 1000);
      const dateStr = toDateStr(d.getFullYear(), d.getMonth(), d.getDate());
      const list = map.get(dateStr);
      if (list) list.push(n);
      else map.set(dateStr, [n]);
    }
    return map;
  }, [dailyMap, notes]);

  // Year selector range (covers existing daily notes + +/-10 years around today)
  const yearOptions = useMemo(() => {
    let minY = today.getFullYear() - 5;
    let maxY = today.getFullYear() + 5;
    for (const dateStr of dailyMap.keys()) {
      const y = Number(dateStr.slice(0, 4));
      if (y && y < minY) minY = y;
      if (y && y > maxY) maxY = y;
    }
    if (viewYear < minY) minY = viewYear;
    if (viewYear > maxY) maxY = viewYear;
    const years: number[] = [];
    for (let y = minY; y <= maxY; y += 1) years.push(y);
    return years;
  }, [dailyMap, today, viewYear]);

  // Writing streak (consecutive days ending today or yesterday)
  const streak = useMemo(() => {
    let cursor = dailyMap.has(todayStr) ? todayStr : addDays(todayStr, -1);
    let count = 0;
    while (dailyMap.has(cursor)) {
      count += 1;
      cursor = addDays(cursor, -1);
    }
    return count;
  }, [dailyMap, todayStr]);

  // Build Monday-first rows with ISO week numbers
  const weeks = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // Mon = 0 ... Sun = 6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const rowCount = Math.ceil((startOffset + daysInMonth) / 7);

    const rows: Array<{
      weekNum: number;
      days: Array<{
        dateStr: string;
        day: number;
        inMonth: boolean;
        isWeekend: boolean;
      }>;
    }> = [];

    for (let r = 0; r < rowCount; r += 1) {
      const days = [];
      let mondayDate = first;
      for (let c = 0; c < 7; c += 1) {
        const idx = r * 7 + c;
        const d = new Date(viewYear, viewMonth, idx - startOffset + 1);
        if (c === 0) mondayDate = d;
        days.push({
          dateStr: toDateStr(d.getFullYear(), d.getMonth(), d.getDate()),
          day: d.getDate(),
          inMonth: d.getMonth() === viewMonth,
          isWeekend: c >= 5,
        });
      }
      rows.push({
        weekNum: getIsoWeek(mondayDate),
        days,
      });
    }
    return rows;
  }, [viewMonth, viewYear]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
  const monthNotes = useMemo(() => {
    return Array.from(dailyMap.entries())
      .filter(([dateStr]) => dateStr.startsWith(monthPrefix))
      .sort(([a], [b]) => b.localeCompare(a));
  }, [dailyMap, monthPrefix]);

  const selectedDailyNote = dailyMap.get(selectedDate) ?? null;
  const selectedModifiedNotes = modifiedMap.get(selectedDate) ?? [];

  // Lazy-load preview excerpt for selected day's daily note
  useEffect(() => {
    if (!selectedDailyNote) {
      setPreviewExcerpt(null);
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    api
      .getNote(selectedDailyNote.path)
      .then((detail) => {
        if (!cancelled) {
          setPreviewExcerpt(makeExcerpt(detail.content));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreviewExcerpt(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDailyNote]);

  const selectDateAndSync = (dateStr: string) => {
    setSelectedDate(dateStr);
    const d = parseDateStr(dateStr);
    if (d.getFullYear() !== viewYear) setViewYear(d.getFullYear());
    if (d.getMonth() !== viewMonth) setViewMonth(d.getMonth());
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDate(todayStr);
  };

  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'SELECT' || target.tagName === 'INPUT') return;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectDateAndSync(addDays(selectedDate, -1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      selectDateAndSync(addDays(selectedDate, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectDateAndSync(addDays(selectedDate, -7));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectDateAndSync(addDays(selectedDate, 7));
    } else if (e.key === 'Enter' && target.getAttribute('role') !== 'button') {
      e.preventDefault();
      if (selectedDailyNote) onSelectNote(selectedDailyNote.path);
      else if (!readOnly) onOpenDate(selectedDate);
    } else if (e.key.toLowerCase() === 't') {
      e.preventDefault();
      goToday();
    }
  };

  return (
    <div
      className="flex h-full flex-col overflow-y-auto p-5 md:p-8"
      style={{ background: 'var(--bg-base)' }}
      onKeyDown={handleGridKeyDown}
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 lg:flex-row lg:items-start">
        {/* Main month grid */}
        <div
          className="flex-1 rounded-2xl border p-5"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          {/* Header */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{ background: 'var(--accent-surface)', color: 'var(--accent)' }}
              >
                <CalendarDays size={17} />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Select month"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="rounded-lg border px-2 py-1 text-sm font-semibold outline-none focus:border-[var(--accent)]"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {localizedMonths.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Select year"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="rounded-lg border px-2 py-1 text-sm font-semibold outline-none focus:border-[var(--accent)]"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={goToday}
                className="rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: 'var(--border)',
                  color: 'var(--text-secondary)',
                }}
              >
                {t('calendar.today')}
              </button>
              <button
                type="button"
                onClick={prevMonth}
                title="Previous month"
                aria-label="Previous month"
                className="rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={nextMonth}
                title="Next month"
                aria-label="Next month"
                className="rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {/* Stats strip */}
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Flame size={12} style={{ color: streak > 0 ? 'var(--accent)' : 'var(--text-muted)' }} />
              <strong>{streak}</strong> {streak === 1 ? 'day streak' : 'day streak'}
            </span>
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <strong>{monthNotes.length}</strong>{' '}
              {monthNotes.length === 1 ? 'daily note' : 'daily notes'} this month
            </span>
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <strong>{dailyMap.size}</strong> total in <code>{dailyFolder || 'Daily'}/</code>
            </span>
          </div>

          {/* Weekday headers */}
          <div
            className="mb-2 grid grid-cols-[32px_repeat(7,minmax(0,1fr))] text-center text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            <div className="py-1 text-[10px] opacity-60">Wk</div>
            {localizedWeekdays.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          {/* Week rows */}
          <div className="space-y-1.5" tabIndex={0} aria-label="Calendar grid">
            {weeks.map((week) => (
              <div
                key={week.days[0].dateStr}
                className="grid grid-cols-[32px_repeat(7,minmax(0,1fr))] gap-1.5"
              >
                <div
                  className="flex items-center justify-center text-[10px] font-medium"
                  style={{ color: 'var(--text-muted)', opacity: 0.6 }}
                >
                  W{String(week.weekNum).padStart(2, '0')}
                </div>
                {week.days.map((cell) => {
                  const note = dailyMap.get(cell.dateStr);
                  const modifiedCount = modifiedMap.get(cell.dateStr)?.length ?? 0;
                  const isToday = cell.dateStr === todayStr;
                  const isSelected = cell.dateStr === selectedDate;
                  const isActive = note ? note.path === activePath : false;

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => selectDateAndSync(cell.dateStr)}
                      onDoubleClick={() => {
                        if (note) onSelectNote(note.path);
                        else if (!readOnly) onOpenDate(cell.dateStr);
                      }}
                      title={
                        note
                          ? `${note.path}${modifiedCount ? ` (+${modifiedCount} updated)` : ''}`
                          : modifiedCount
                            ? `${cell.dateStr} (${modifiedCount} updated)`
                            : readOnly
                              ? `${cell.dateStr} (read-only)`
                              : `${cell.dateStr} (double-click to create)`
                      }
                      className="group relative flex h-14 flex-col items-center justify-center gap-1 rounded-xl border text-xs transition-all hover:border-[var(--accent)]"
                      style={{
                        background:
                          isSelected || isActive
                            ? 'var(--accent-surface)'
                            : note
                              ? 'var(--bg-elevated)'
                              : cell.isWeekend
                                ? 'var(--bg-hover)'
                                : 'var(--bg-base)',
                        borderColor: isSelected
                          ? 'var(--accent)'
                          : isToday
                            ? 'var(--accent)'
                            : 'var(--border-subtle)',
                        borderWidth: isToday && !isSelected ? 1.5 : 1,
                        opacity: cell.inMonth ? 1 : 0.4,
                        color:
                          isSelected || isActive
                            ? 'var(--accent-fg)'
                            : isToday
                              ? 'var(--accent)'
                              : 'var(--text-primary)',
                      }}
                    >
                      <span className={isToday || isSelected || note ? 'font-semibold' : 'font-normal'}>
                        {cell.day}
                      </span>
                      <div className="flex h-2 items-center gap-1">
                        {note ? (
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: 'var(--accent)' }}
                          />
                        ) : null}
                        {modifiedCount > 0 ? (
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: 'var(--text-muted)', opacity: 0.65 }}
                          />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Legend & hint */}
          <div
            className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--accent)' }} />
                Daily note
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: 'var(--text-muted)', opacity: 0.65 }}
                />
                Other updated notes
              </span>
            </div>
            <span>Arrows to move, Enter or double-click to open, T for today</span>
          </div>
        </div>

        {/* Right panel: Selected day preview + entries this month */}
        <div className="flex w-full flex-col gap-4 lg:w-80">
          <div
            className="rounded-2xl border p-4"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
            }}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                {selectedDate === todayStr ? t('calendar.today') : selectedDate}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Previous day"
                  aria-label="Previous day"
                  onClick={() => selectDateAndSync(addDays(selectedDate, -1))}
                  className="rounded-md border p-1 transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                >
                  <ChevronLeft size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => selectDateAndSync(todayStr)}
                  disabled={selectedDate === todayStr}
                  className="rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                >
                  {t('calendar.today')}
                </button>
                <button
                  type="button"
                  title="Next day"
                  aria-label="Next day"
                  onClick={() => selectDateAndSync(addDays(selectedDate, 1))}
                  className="rounded-md border p-1 transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                >
                  <ChevronRight size={12} />
                </button>
              </div>
            </div>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {formatReadableDate(selectedDate, locale)}
            </h3>

            {selectedDailyNote ? (
              <div className="mt-3 space-y-3">
                {selectedDailyNote.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {selectedDailyNote.tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-medium"
                        style={{
                          background: 'var(--accent-surface)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        <Hash size={9} />
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <p
                  className="rounded-xl border p-3 text-xs leading-relaxed"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {previewLoading ? 'Loading preview...' : previewExcerpt ?? 'No preview available.'}
                </p>

                <button
                  type="button"
                  onClick={() => onSelectNote(selectedDailyNote.path)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
                  style={{ background: 'var(--accent)' }}
                >
                  <FileText size={13} />
                  Open daily note
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  No daily note for this date yet.
                </p>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => onOpenDate(selectedDate)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
                    style={{ background: 'var(--accent)' }}
                  >
                    <FilePlus2 size={13} />
                    Create daily note
                  </button>
                )}
              </div>
            )}

            {selectedModifiedNotes.length > 0 && (
              <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <div
                  className="mb-2 text-[10px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Updated on this day ({selectedModifiedNotes.length})
                </div>
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {selectedModifiedNotes.map((n) => (
                    <button
                      key={n.path}
                      type="button"
                      onClick={() => onSelectNote(n.path)}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <FileText size={12} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                      <span className="truncate">{n.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Month entries list */}
          <div
            className="rounded-2xl border p-4"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
            }}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Entries in {localizedMonths[viewMonth]}
              </h3>
            </div>

            {monthNotes.length === 0 ? (
              <p className="py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No daily notes in {localizedMonths[viewMonth]} yet.
              </p>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto">
                {monthNotes.map(([dateStr, note]) => {
                  const isActive = note.path === activePath;
                  const isSel = dateStr === selectedDate;
                  return (
                    <button
                      key={note.path}
                      type="button"
                      onClick={() => selectDateAndSync(dateStr)}
                      onDoubleClick={() => onSelectNote(note.path)}
                      className="flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors hover:border-[var(--accent)]"
                      style={{
                        background:
                          isActive || isSel ? 'var(--accent-surface)' : 'var(--bg-elevated)',
                        borderColor: isSel ? 'var(--accent)' : 'var(--border-subtle)',
                        color: isActive || isSel ? 'var(--accent-fg)' : 'var(--text-primary)',
                      }}
                    >
                      <FileText
                        size={13}
                        className="shrink-0"
                        style={{
                          color: isActive || isSel ? 'var(--accent-fg)' : 'var(--accent)',
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{dateStr}</div>
                        {note.folder && (
                          <div className="truncate text-[10px] opacity-65">{note.folder}/</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
