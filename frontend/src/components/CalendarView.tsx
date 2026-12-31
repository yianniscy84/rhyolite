import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, FilePlus2, FileText } from 'lucide-react';
import type { NoteSummary } from '../types';

interface CalendarViewProps {
  notes: NoteSummary[];
  dailyFolder: string;
  activePath: string | null;
  readOnly: boolean;
  onOpenDate: (dateStr: string) => void;
  onSelectNote: (path: string) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function toDateStr(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function CalendarView({
  notes,
  dailyFolder,
  activePath,
  readOnly,
  onOpenDate,
  onSelectNote,
}: CalendarViewProps) {
  const today = useMemo(() => new Date(), []);
  const todayStr = toDateStr(today.getFullYear(), today.getMonth(), today.getDate());

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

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

  // Build 6-week (or 5-week) Monday-first calendar grid
  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // Mon = 0 ... Sun = 6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

    const list: Array<{
      dateStr: string;
      day: number;
      inMonth: boolean;
    }> = [];

    for (let i = 0; i < totalCells; i += 1) {
      const d = new Date(viewYear, viewMonth, i - startOffset + 1);
      list.push({
        dateStr: toDateStr(d.getFullYear(), d.getMonth(), d.getDate()),
        day: d.getDate(),
        inMonth: d.getMonth() === viewMonth,
      });
    }
    return list;
  }, [viewMonth, viewYear]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
  const monthNotes = useMemo(() => {
    return Array.from(dailyMap.entries())
      .filter(([dateStr]) => dateStr.startsWith(monthPrefix))
      .sort(([a], [b]) => b.localeCompare(a));
  }, [dailyMap, monthPrefix]);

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
  };

  return (
    <div
      className="flex h-full flex-col overflow-y-auto p-6 md:p-8"
      style={{ background: 'var(--bg-base)' }}
    >
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 lg:flex-row">
        {/* Main month grid */}
        <div
          className="flex-1 rounded-2xl border p-5"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          {/* Header */}
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-8 w-8 items-center justify-center rounded-lg"
                style={{ background: 'var(--accent-surface)', color: 'var(--accent)' }}
              >
                <CalendarDays size={16} />
              </div>
              <div>
                <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {MONTHS[viewMonth]} {viewYear}
                </h2>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {monthNotes.length} {monthNotes.length === 1 ? 'daily note' : 'daily notes'} in{' '}
                  <code>{dailyFolder || 'Daily'}/</code>
                </p>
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
                Today
              </button>
              <button
                type="button"
                onClick={prevMonth}
                title="Previous month"
                className="rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={nextMonth}
                title="Next month"
                className="rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {/* Weekday headers */}
          <div
            className="mb-2 grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          {/* Day cells */}
          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((cell) => {
              const note = dailyMap.get(cell.dateStr);
              const isToday = cell.dateStr === todayStr;
              const isActive = note ? note.path === activePath : false;
              const disabledCreate = !note && readOnly;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  disabled={disabledCreate}
                  onClick={() => onOpenDate(cell.dateStr)}
                  title={
                    note
                      ? `Open ${note.path}`
                      : readOnly
                        ? `${cell.dateStr} (read-only)`
                        : `Create daily note for ${cell.dateStr}`
                  }
                  className="group relative flex h-14 flex-col items-center justify-center gap-1 rounded-xl border text-xs transition-all hover:border-[var(--accent)] disabled:cursor-default disabled:opacity-50 disabled:hover:border-[var(--border-subtle)]"
                  style={{
                    background: isActive
                      ? 'var(--accent-surface)'
                      : note
                        ? 'var(--bg-elevated)'
                        : 'var(--bg-base)',
                    borderColor: isToday ? 'var(--accent)' : 'var(--border-subtle)',
                    opacity: cell.inMonth ? 1 : 0.4,
                    color: isActive
                      ? 'var(--accent-fg)'
                      : isToday
                        ? 'var(--accent)'
                        : 'var(--text-primary)',
                  }}
                >
                  <span className={isToday || note ? 'font-semibold' : 'font-normal'}>
                    {cell.day}
                  </span>
                  {note ? (
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ background: 'var(--accent)' }}
                    />
                  ) : !readOnly ? (
                    <FilePlus2
                      size={11}
                      className="opacity-0 transition-opacity group-hover:opacity-50"
                      style={{ color: 'var(--text-muted)' }}
                    />
                  ) : (
                    <span className="h-1.5" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Side list for selected month */}
        <div
          className="w-full rounded-2xl border p-4 lg:w-64"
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
              Entries this month
            </h3>
            {!readOnly && (
              <button
                type="button"
                onClick={() => onOpenDate(todayStr)}
                className="text-[11px] font-medium hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                Open today
              </button>
            )}
          </div>

          {monthNotes.length === 0 ? (
            <p className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              No daily notes in {MONTHS[viewMonth]} yet.
              {!readOnly && ' Click any day to create one.'}
            </p>
          ) : (
            <div className="space-y-1.5">
              {monthNotes.map(([dateStr, note]) => {
                const isActive = note.path === activePath;
                return (
                  <button
                    key={note.path}
                    type="button"
                    onClick={() => onSelectNote(note.path)}
                    className="flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors hover:border-[var(--accent)]"
                    style={{
                      background: isActive ? 'var(--accent-surface)' : 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: isActive ? 'var(--accent-fg)' : 'var(--text-primary)',
                    }}
                  >
                    <FileText
                      size={13}
                      className="shrink-0"
                      style={{ color: isActive ? 'var(--accent-fg)' : 'var(--accent)' }}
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
  );
}
