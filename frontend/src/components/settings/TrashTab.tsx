import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, Undo2 } from 'lucide-react';
import { api } from '../../api';
import type { TrashItem } from '../../types';
import { Button } from '../ui/button';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface TrashTabProps {
  readOnly: boolean;
  onReindex: () => void;
  onCountChange?: (count: number) => void;
}

export function TrashTab({ readOnly, onReindex, onCountChange }: TrashTabProps) {
  const { t } = useTranslation();
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [trashBusy, setTrashBusy] = useState(false);
  const [trashNotice, setTrashNotice] = useState<string | null>(null);
  const [retentionDays, setRetentionDays] = useState(30);
  const [retentionPreview, setRetentionPreview] = useState<{ count: number; size: number } | null>(
    null,
  );

  const validDays = Number.isInteger(retentionDays) && retentionDays >= 1;

  const handleRetentionPreview = async () => {
    if (!validDays) return;
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      const res = await api.purgeTrash(retentionDays, true);
      setRetentionPreview({ count: res.count, size: res.size });
      if (res.count === 0) {
        setTrashNotice(t('settings.vault.trashRetentionNone', { days: retentionDays }));
      }
    } catch {
      setRetentionPreview(null);
      setTrashNotice(t('settings.vault.trashRetentionFailed'));
    } finally {
      setTrashBusy(false);
    }
  };

  const handleRetentionConfirm = async () => {
    if (!validDays) return;
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      const res = await api.purgeTrash(retentionDays, false);
      setRetentionPreview(null);
      const list = await api.listTrash();
      setTrashItems(list.items);
      onCountChange?.(list.items.length);
      setTrashNotice(t('settings.vault.trashRetentionDone', { count: res.count }));
    } catch {
      setTrashNotice(t('settings.vault.trashRetentionFailed'));
    } finally {
      setTrashBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    api
      .listTrash()
      .then((res) => {
        if (!active) return;
        setTrashItems(res.items);
        onCountChange?.(res.items.length);
      })
      .catch(() => {
        if (!active) return;
        setTrashItems([]);
        onCountChange?.(0);
      });
    return () => {
      active = false;
    };
  }, [onCountChange]);

  const handleRestoreTrash = async (name: string) => {
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      const res = await api.restoreTrash(name);
      const next = trashItems.filter((it) => it.name !== name);
      setTrashItems(next);
      onCountChange?.(next.length);
      setTrashNotice(t('settings.vault.trashRestored', { path: res.restored }));
      onReindex();
    } catch {
      setTrashNotice(t('settings.vault.trashRestoreFailed'));
    } finally {
      setTrashBusy(false);
    }
  };

  const handleEmptyTrash = async () => {
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      await api.emptyTrash();
      setTrashItems([]);
      onCountChange?.(0);
      setTrashNotice(t('settings.vault.trashEmptied'));
    } catch {
      setTrashNotice(t('settings.vault.trashEmptyFailed'));
    } finally {
      setTrashBusy(false);
    }
  };

  return (
    <div
      className="space-y-3 rounded-lg border p-4"
      style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div
            className="flex items-center gap-1.5 font-medium"
            style={{ color: 'var(--text-primary)' }}
          >
            <Trash2 size={14} style={{ color: 'var(--text-muted)' }} />
            <span>
              {t('settings.vault.trash')} ({trashItems.length})
            </span>
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t('settings.vault.trashHint', { folder: '.trash' })}
          </div>
        </div>
        {!readOnly && trashItems.length > 0 && (
          <Button
            variant="danger"
            size="sm"
            className="shrink-0"
            disabled={trashBusy}
            onClick={() => void handleEmptyTrash()}
          >
            {t('settings.vault.emptyTrash')}
          </Button>
        )}
      </div>

      {!readOnly && trashItems.length > 0 && (
        <div className="space-y-2 rounded border p-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <label htmlFor="trash-retention-days" style={{ color: 'var(--text-secondary)' }}>
              {t('settings.vault.trashRetentionLabel')}
            </label>
            <input
              id="trash-retention-days"
              type="number"
              min={1}
              max={36500}
              value={Number.isNaN(retentionDays) ? '' : retentionDays}
              onChange={(e) => {
                setRetentionDays(e.target.valueAsNumber);
                setRetentionPreview(null);
              }}
              className="w-20 rounded border px-2 py-1"
              style={{
                background: 'var(--bg-surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
            <span style={{ color: 'var(--text-muted)' }}>{t('settings.vault.trashRetentionDays')}</span>
            <Button
              variant="secondary"
              size="sm"
              disabled={trashBusy || !validDays}
              onClick={() => void handleRetentionPreview()}
            >
              {t('settings.vault.trashRetentionPreview')}
            </Button>
          </div>
          {retentionPreview && retentionPreview.count > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span style={{ color: 'var(--text-secondary)' }}>
                {t('settings.vault.trashRetentionFound', {
                  count: retentionPreview.count,
                  days: retentionDays,
                  size: formatBytes(retentionPreview.size),
                })}
              </span>
              <Button
                variant="danger"
                size="sm"
                disabled={trashBusy}
                onClick={() => void handleRetentionConfirm()}
              >
                {t('settings.vault.trashRetentionConfirm')}
              </Button>
            </div>
          )}
        </div>
      )}

      {trashNotice && (
        <div className="text-[11px]" style={{ color: 'var(--accent)' }}>
          {trashNotice}
        </div>
      )}

      {trashItems.length === 0 ? (
        <div className="py-4 text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {t('settings.vault.trashEmpty')}
        </div>
      ) : (
        <div
          className="max-h-[55vh] divide-y divide-[var(--border-subtle)] overflow-y-auto"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {trashItems.map((item) => (
            <div key={item.name} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0 truncate" style={{ color: 'var(--text-secondary)' }}>
                {item.display_path}
              </span>
              {!readOnly && (
                <button
                  type="button"
                  aria-label={t('settings.vault.trashRestoreAria', { path: item.display_path })}
                  disabled={trashBusy}
                  onClick={() => void handleRestoreTrash(item.name)}
                  className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  style={{ color: 'var(--accent)' }}
                >
                  <Undo2 size={11} /> {t('common.restore')}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
