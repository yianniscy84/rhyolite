import { useTranslation } from 'react-i18next';
import type { ViewMode } from '../types';
import { formatClockTime } from '../utils/time';

interface StatusBarProps {
  words: number;
  chars: number;
  mins: number;
  lastSavedAt: number | null;
  viewMode: ViewMode;
  cursorPos: { line: number; col: number };
}

export function StatusBar({
  words,
  chars,
  mins,
  lastSavedAt,
  viewMode,
  cursorPos,
}: StatusBarProps) {
  const { t } = useTranslation();

  return (
    <footer
      className="flex h-7 shrink-0 items-center justify-between border-t px-4 text-[11px]"
      style={{
        background: 'var(--bg-sidebar)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-muted)',
      }}
    >
      <div className="flex items-center gap-3">
        <span>{t('app.words', { count: words })}</span>
        <span className="hidden sm:inline">{t('app.chars', { count: chars })}</span>
        {mins > 0 && (
          <span className="hidden sm:inline">{t('app.minRead', { count: mins })}</span>
        )}
        {lastSavedAt !== null && (
          <span className="hidden sm:inline">
            {t('statusBar.savedAt', { time: formatClockTime(lastSavedAt) })}
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        {viewMode !== 'preview' && (
          <span>{t('app.lineColumn', { line: cursorPos.line, col: cursorPos.col })}</span>
        )}
        <span className="hidden md:inline">{t('app.focusHint')}</span>
      </div>
    </footer>
  );
}
