import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HardDrive, RefreshCw } from 'lucide-react';
import { api } from '../../api';
import type { SpaceCategoryItem, SpaceUsageReport } from '../../types';
import { formatBytes } from '../../utils/format';
import { Button } from '../ui/button';
import { SettingsSection } from './SettingsSection';

const CATEGORY_COLORS: Record<SpaceCategoryItem['id'], string> = {
  notes: 'var(--accent)',
  attachments: '#3b82f6',
  trash: 'var(--danger)',
  metadata: '#a855f7',
  other: 'var(--text-muted)',
};

interface SpaceUsageSectionProps {
  onOpenNote?: (path: string) => void;
  onError: (msg: string | null) => void;
}

export function SpaceUsageSection({ onOpenNote, onError }: SpaceUsageSectionProps) {
  const { t } = useTranslation();
  const [spaceReport, setSpaceReport] = useState<SpaceUsageReport | null>(null);
  const [analyzeBusy, setAnalyzeBusy] = useState(false);

  const handleAnalyze = async () => {
    setAnalyzeBusy(true);
    onError(null);
    try {
      const res = await api.analyzeVaultSpace();
      setSpaceReport(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : t('settings.maintenance.actionError'));
    } finally {
      setAnalyzeBusy(false);
    }
  };

  const renderNoteLink = (path: string) => {
    if (!onOpenNote) {
      return <span className="truncate font-mono text-[11px]">{path}</span>;
    }
    return (
      <button
        type="button"
        onClick={() => onOpenNote(path)}
        className="truncate text-left font-mono text-[11px] underline-offset-2 hover:underline"
        style={{ color: 'var(--accent)' }}
      >
        {path}
      </button>
    );
  };

  return (
    <SettingsSection
      title={t('settings.maintenance.analyzeTitle')}
      description={t('settings.maintenance.analyzeDesc')}
      Icon={HardDrive}
      action={
        <Button
          className="shrink-0"
          disabled={analyzeBusy}
          onClick={() => void handleAnalyze()}
        >
          {analyzeBusy && <RefreshCw size={12} className="animate-spin" />}
          {analyzeBusy
            ? t('settings.maintenance.analyzing')
            : t('settings.maintenance.analyzeButton')}
        </Button>
      }
    >
      {spaceReport && (
        <div
          className="space-y-3 border-t pt-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div
            className="flex h-2.5 w-full overflow-hidden rounded-full"
            style={{ background: 'var(--bg-sidebar)' }}
          >
            {spaceReport.categories.map((cat) => {
              const pct =
                spaceReport.total_bytes > 0
                  ? (cat.bytes / spaceReport.total_bytes) * 100
                  : 0;
              if (pct <= 0) return null;
              return (
                <div
                  key={cat.id}
                  title={`${t(`settings.maintenance.categories.${cat.id}`)}: ${formatBytes(cat.bytes)}`}
                  style={{
                    width: `${Math.max(pct, 1)}%`,
                    background: CATEGORY_COLORS[cat.id],
                  }}
                />
              );
            })}
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
            {spaceReport.categories.map((cat) => (
              <div key={cat.id} className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: CATEGORY_COLORS[cat.id] }}
                />
                <span style={{ color: 'var(--text-secondary)' }}>
                  {t(`settings.maintenance.categories.${cat.id}`)}:
                </span>
                <span style={{ color: 'var(--text-primary)' }}>
                  {formatBytes(cat.bytes)} ({cat.count})
                </span>
              </div>
            ))}
          </div>

          {spaceReport.largest_notes.length > 0 && (
            <div className="space-y-1">
              <div
                className="text-[11px] font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('settings.maintenance.largestNotes')}
              </div>
              <div
                className="divide-y divide-[var(--border-subtle)] rounded-md border"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {spaceReport.largest_notes.slice(0, 5).map((item) => (
                  <div
                    key={item.path}
                    className="flex items-center justify-between gap-3 px-2.5 py-1.5"
                  >
                    {renderNoteLink(item.path)}
                    <span
                      className="shrink-0 font-mono text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {formatBytes(item.bytes)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {spaceReport.largest_attachments.length > 0 && (
            <div className="space-y-1">
              <div
                className="text-[11px] font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('settings.maintenance.largestAttachments')}
              </div>
              <div
                className="divide-y divide-[var(--border-subtle)] rounded-md border"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {spaceReport.largest_attachments.slice(0, 5).map((item) => (
                  <div
                    key={item.path}
                    className="flex items-center justify-between gap-3 px-2.5 py-1.5"
                  >
                    <span
                      className="truncate font-mono text-[11px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {item.path}
                    </span>
                    <span
                      className="shrink-0 font-mono text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {formatBytes(item.bytes)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </SettingsSection>
  );
}
