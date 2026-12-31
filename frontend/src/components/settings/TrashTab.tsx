import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, Undo2 } from 'lucide-react';
import { api } from '../../api';
import type { TrashItem } from '../../types';
import { Button } from '../ui/button';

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
      setTrashNotice(`Restored ${res.restored}`);
      onReindex();
    } catch {
      setTrashNotice('Failed to restore item.');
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
      setTrashNotice('Trash emptied.');
    } catch {
      setTrashNotice('Failed to empty trash.');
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
            Deleted notes and folders are kept in <code>.trash/</code> so you can restore them.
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
                  aria-label={`Restore ${item.display_path}`}
                  disabled={trashBusy}
                  onClick={() => void handleRestoreTrash(item.name)}
                  className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  style={{ color: 'var(--accent)' }}
                >
                  <Undo2 size={11} /> Restore
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
