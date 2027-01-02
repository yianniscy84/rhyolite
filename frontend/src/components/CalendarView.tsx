import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  FileText,
  Flame,
  Hash,
  Search,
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

function countTasks(rawContent: string): { done: number; total: number } {
  const withoutFm = rawContent.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
  let done = 0;
  let total = 0;
  for (const match of withoutFm.matchAll(/^\s*[-*+]\s+\[([ xX])\]/gm)) {
    total += 1;
    if (match[1].toLowerCase() === 'x') done += 1;
  }
  return { done, total };
}

function cleanPreviewLine(line: string): string {
  return line
    .replace(/!\[\[[^\]]*\]\]/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/^\s*[-*+]\s+\[([ xX])\]\s*/, (_, mark: string) =>
      mark.toLowerCase() === 'x' ? '☑ ' : '☐ ',
    )
    .replace(/^\s*[-*+]\s+/, '• ')
    .replace(/[*_`~]/g, '')
    .trim();
}

function makeExcerpt(rawContent: string): string {
  const withoutFm = rawContent.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
  const lines = withoutFm
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('```') && !l.startsWith('~~~'))
    .map(cleanPreviewLine)
    .filter(Boolean);
  if (lines.length === 0) return '';
  const preview = lines.slice(0, 5).join('\n');
  return preview.length > 260 ? `${preview.slice(0, 257)}...` : preview;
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
    const raw = t('calendarView.months', { returnObjects: true });
    if (Array.isArray(raw) && raw.length === 12) return raw as string[];
    const fmt = new Intl.DateTimeFormat(locale, { month: 'long' });
    return Array.from({ length: 12 }, (_, idx) => fmt.format(new Date(2024, idx, 1)));
  }, [locale, t]);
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
  const [previewTasks, setPreviewTasks] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [previewLoading, setPreviewLoading] = useState(false);
  const [updatedOpen, setUpdatedOpen] = useState(true);
  const [updatedQuery, setUpdatedQuery] = useState('');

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
  const selectedModifiedNotes = useMemo(
    () => modifiedMap.get(selectedDate) ?? [],
    [modifiedMap, selectedDate],
  );
  const filteredModifiedNotes = useMemo(() => {
    const q = updatedQuery.trim().toLowerCase();
    if (!q) return selectedModifiedNotes;
    return selectedModifiedNotes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        (n.folder ?? '').toLowerCase().includes(q),
    );
  }, [selectedModifiedNotes, updatedQuery]);

  // Collapse bulk-modified days (>10 notes) by default when switching dates
  useEffect(() => {
    setUpdatedOpen(selectedModifiedNotes.length <= 10);
    setUpdatedQuery('');
  }, [selectedDate, selectedModifiedNotes.length]);

  // Lazy-load preview excerpt and task progress for selected day's daily note
  useEffect(() => {
    if (!selectedDailyNote) {
      setPreviewExcerpt(null);
      setPreviewTasks({ done: 0, total: 0 });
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
          setPreviewTasks(countTasks(detail.content));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreviewExcerpt(null);
          setPreviewTasks({ done: 0, total: 0 });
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
      className="flex h-full flex-col overflow-hidden"
      style={{ background: 'var(--bg-base)' }}
      onKeyDown={handleGridKeyDown}
    >
      {/* Top Notion/Google Calendar-style toolbar */}
      <header
        className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-5 py-3"
        style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
              style={{ background: 'var(--accent-surface)', color: 'var(--accent)' }}
            >
              <CalendarDays size={16} />
            </div>
            <div className="flex items-center gap-1">
              <select
                aria-label={t('calendarAria.selectMonth')}
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="cursor-pointer rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-base font-semibold tracking-tight outline-none transition-colors hover:bg-[var(--bg-hover)] focus:border-[var(--accent)]"
                style={{ color: 'var(--text-primary)' }}
              >
                {localizedMonths.map((name, idx) => (
                  <option key={name} value={idx} style={{ background: 'var(--bg-sidebar)' }}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                aria-label={t('calendarAria.selectYear')}
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="cursor-pointer rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-base font-semibold tabular-nums tracking-tight outline-none transition-colors hover:bg-[var(--bg-hover)] focus:border-[var(--accent)]"
                style={{ color: 'var(--text-muted)' }}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y} style={{ background: 'var(--bg-sidebar)' }}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            className="inline-flex items-center overflow-hidden rounded-lg border"
            style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
          >
            <button
              type="button"
              onClick={prevMonth}
              title={t('calendarAria.prevMonth')}
              aria-label={t('calendarAria.prevMonth')}
              className="px-2 py-1 transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="border-x px-2.5 py-1 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {t('calendar.today')}
            </button>
            <button
              type="button"
              onClick={nextMonth}
              title={t('calendarAria.nextMonth')}
              aria-label={t('calendarAria.nextMonth')}
              className="px-2 py-1 transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Compact stats strip */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 tabular-nums"
            style={{
              background: 'var(--bg-base)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Flame size={11} style={{ color: streak > 0 ? 'var(--accent)' : 'var(--text-muted)' }} />
            <strong>{streak}</strong> {t('calendarView.dayStreak')}
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 tabular-nums"
            style={{
              background: 'var(--bg-base)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <strong>{monthNotes.length}</strong>{' '}
            {monthNotes.length === 1
              ? t('calendarView.dailyNoteThisMonth')
              : t('calendarView.dailyNotesThisMonth')}
          </span>
          <span
            className="hidden items-center gap-1 rounded-full border px-2.5 py-0.5 tabular-nums md:inline-flex"
            style={{
              background: 'var(--bg-base)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <strong>{dailyMap.size}</strong> {t('calendarView.totalIn')}{' '}
            <code>{dailyFolder || 'Daily'}/</code>
          </span>
        </div>
      </header>

      {/* Main body: spacious month grid + sleek day drawer */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto xl:flex-row xl:overflow-hidden">
        {/* Spacious full-width month grid */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col xl:overflow-y-auto">
          {/* Weekday header bar */}
          <div
            className="grid shrink-0 grid-cols-[36px_repeat(7,minmax(0,1fr))] border-b text-center text-[10px] font-semibold uppercase tracking-wider"
            style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <div className="flex items-center justify-center py-2 opacity-60">
              {t('calendarView.weekHeader')}
            </div>
            {localizedWeekdays.map((wd) => (
              <div
                key={wd}
                className="border-l py-2"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Grid rows */}
          <div
            className="flex-1 divide-y divide-[var(--border-subtle)] border-b"
            style={{ borderColor: 'var(--border-subtle)' }}
            tabIndex={0}
            aria-label={t('calendarAria.grid')}
          >
            {weeks.map((week) => (
              <div
                key={week.days[0].dateStr}
                className="grid min-h-[88px] grid-cols-[36px_repeat(7,minmax(0,1fr))] xl:min-h-[104px]"
              >
                <div
                  className="flex items-start justify-center pt-2 text-[10px] font-medium tabular-nums"
                  style={{ color: 'var(--text-muted)', opacity: 0.55 }}
                >
                  W{String(week.weekNum).padStart(2, '0')}
                </div>
                {week.days.map((cell) => {
                  const note = dailyMap.get(cell.dateStr);
                  const modifiedList = modifiedMap.get(cell.dateStr) ?? [];
                  const modifiedCount = modifiedList.length;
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
                      className="group relative flex flex-col items-stretch gap-1 border-l p-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        background:
                          isSelected || isActive
                            ? 'color-mix(in srgb, var(--accent) 9%, var(--bg-base))'
                            : cell.isWeekend
                              ? 'color-mix(in srgb, var(--bg-sidebar) 55%, var(--bg-base))'
                              : 'var(--bg-base)',
                        boxShadow: isSelected
                          ? 'inset 0 0 0 1.5px var(--accent)'
                          : undefined,
                        opacity: cell.inMonth ? 1 : 0.42,
                      }}
                    >
                      {/* Top row: day number (solid accent circle on today) */}
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[11px] tabular-nums ${
                            isToday
                              ? 'font-semibold text-white'
                              : isSelected || note
                                ? 'font-semibold'
                                : 'font-normal'
                          }`}
                          style={{
                            background: isToday ? 'var(--accent)' : undefined,
                            color: isToday
                              ? 'var(--accent-on, #fff)'
                              : isSelected
                                ? 'var(--accent)'
                                : 'var(--text-primary)',
                          }}
                        >
                          {cell.day}
                        </span>
                        {modifiedCount >= 2 && (
                          <span
                            className="rounded px-1 text-[9px] font-medium tabular-nums"
                            style={{
                              background: 'var(--bg-elevated)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {modifiedCount > 99 ? '99+' : `+${modifiedCount}`}
                          </span>
                        )}
                      </div>

                      {/* Inline event/note pills inside the day cell */}
                      <div className="flex min-w-0 flex-col gap-1 pt-0.5">
                        {note && (
                          <div
                            className="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                            style={{
                              background: 'var(--accent-surface)',
                              color: 'var(--accent-fg)',
                            }}
                          >
                            <FileText size={10} className="shrink-0" />
                            <span className="truncate">{t('calendarView.legendDaily')}</span>
                          </div>
                        )}
                        {modifiedCount === 1 && (
                          <div
                            className="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px]"
                            style={{
                              background: 'var(--bg-elevated)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            <span className="truncate">{modifiedList[0].title}</span>
                          </div>
                        )}
                        {modifiedCount >= 2 && (
                          <div
                            className="hidden min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] sm:flex"
                            style={{
                              background: 'var(--bg-elevated)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            <span className="truncate">{modifiedList[0].title}</span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Minimal keyboard hint bar */}
          <div
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2 text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm" style={{ background: 'var(--accent)' }} />
                {t('calendarView.legendDaily')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-sm"
                  style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}
                />
                {t('calendarView.legendOther')}
              </span>
            </div>
            <span className="hidden sm:inline">{t('calendarView.keyboardHint')}</span>
          </div>
        </div>

        {/* Right panel: Selected day preview + entries this month */}
        <div
          className="flex w-full shrink-0 flex-col gap-4 border-t p-4 xl:w-80 xl:overflow-y-auto xl:border-l xl:border-t-0"
          style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
        >
          <div
            className="rounded-2xl border p-4"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
            }}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              {selectedDate === todayStr ? (
                <div
                  className="text-[10px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t('calendar.today')}
                </div>
              ) : (
                <button
                  type="button"
                  title={t('calendarView.jumpToToday')}
                  onClick={() => selectDateAndSync(todayStr)}
                  className="text-[10px] font-semibold uppercase tracking-wider transition-colors hover:text-[var(--accent)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {selectedDate} · {t('calendar.today')}
                </button>
              )}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title={t('calendarAria.prevDay')}
                  aria-label={t('calendarAria.prevDay')}
                  onClick={() => selectDateAndSync(addDays(selectedDate, -1))}
                  className="rounded-md border p-1 transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                >
                  <ChevronLeft size={12} />
                </button>
                <button
                  type="button"
                  title={t('calendarAria.nextDay')}
                  aria-label={t('calendarAria.nextDay')}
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
                {(selectedDailyNote.tags.length > 0 || previewTasks.total > 0) && (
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
                    {previewTasks.total > 0 && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums"
                        style={{
                          background: 'var(--bg-base)',
                          borderColor: 'var(--border-subtle)',
                          color:
                            previewTasks.done === previewTasks.total
                              ? 'var(--success)'
                              : 'var(--text-secondary)',
                        }}
                      >
                        <CheckSquare size={9} />
                        {t('calendarView.tasksDone', previewTasks)}
                      </span>
                    )}
                  </div>
                )}

                <p
                  className="whitespace-pre-line rounded-xl border p-3 text-xs leading-relaxed"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {previewLoading
                    ? t('calendarView.loadingPreview')
                    : previewExcerpt === null
                      ? t('calendarView.noPreview')
                      : previewExcerpt || t('calendarView.emptyNote')}
                </p>

                <button
                  type="button"
                  onClick={() => onSelectNote(selectedDailyNote.path)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
                  style={{ background: 'var(--accent)' }}
                >
                  <FileText size={13} />
                  {t('calendarView.openDailyNote')}
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t('calendarView.noDailyNote')}
                </p>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => onOpenDate(selectedDate)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
                    style={{ background: 'var(--accent)' }}
                  >
                    <FilePlus2 size={13} />
                    {t('calendarView.createDailyNote')}
                  </button>
                )}
              </div>
            )}

            {selectedModifiedNotes.length > 0 && (
              <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  aria-expanded={updatedOpen}
                  onClick={() => setUpdatedOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider transition-colors hover:text-[var(--text-primary)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span className="inline-flex items-center gap-1">
                    {updatedOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    {t('calendarView.updatedOnDay', { count: selectedModifiedNotes.length })}
                  </span>
                </button>
                {updatedOpen && (
                  <div className="mt-2 space-y-1.5">
                    {selectedModifiedNotes.length > 8 && (
                      <div className="relative">
                        <Search
                          size={11}
                          className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2"
                          style={{ color: 'var(--text-muted)' }}
                        />
                        <input
                          type="search"
                          value={updatedQuery}
                          onChange={(e) => setUpdatedQuery(e.target.value)}
                          placeholder={t('calendarView.filterUpdated')}
                          aria-label={t('calendarView.filterUpdated')}
                          className="w-full rounded-md border py-1 pl-6 pr-2 text-[11px] outline-none focus:border-[var(--accent)]"
                          style={{
                            background: 'var(--bg-base)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>
                    )}
                    {filteredModifiedNotes.length === 0 ? (
                      <p className="px-2 py-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {t('calendarView.noUpdatedMatches')}
                      </p>
                    ) : (
                      <div className="max-h-44 space-y-0.5 overflow-y-auto">
                        {filteredModifiedNotes.map((n) => (
                          <button
                            key={n.path}
                            type="button"
                            onClick={() => onSelectNote(n.path)}
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <FileText
                              size={12}
                              className="shrink-0"
                              style={{ color: 'var(--text-muted)' }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate">{n.title}</div>
                              {n.folder && (
                                <div className="truncate text-[10px] opacity-60">{n.folder}/</div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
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
                {t('calendarView.entriesIn', { month: localizedMonths[viewMonth] })}
              </h3>
            </div>

            {monthNotes.length === 0 ? (
              <p className="py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                {t('calendarView.noEntriesIn', { month: localizedMonths[viewMonth] })}
              </p>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto">
                {monthNotes.map(([dateStr, note]) => {
                  const isActive = note.path === activePath;
                  const isSel = dateStr === selectedDate;
                  const entryDate = parseDateStr(dateStr);
                  const shortWeekday = entryDate.toLocaleDateString(locale || undefined, {
                    weekday: 'short',
                    day: 'numeric',
                  });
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
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium tabular-nums">{dateStr}</span>
                          <span className="shrink-0 text-[10px] opacity-70">{shortWeekday}</span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {note.folder && (
                            <span className="truncate text-[10px] opacity-60">{note.folder}/</span>
                          )}
                          {note.tags.slice(0, 2).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full px-1.5 py-0 text-[9px] font-medium opacity-80"
                              style={{ background: 'var(--bg-base)', color: 'var(--text-secondary)' }}
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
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
