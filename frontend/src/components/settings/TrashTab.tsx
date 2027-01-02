import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Folder, Paperclip, Search, Trash2, Undo2, X } from 'lucide-react';
import { api } from '../../api';
import type { TrashItem } from '../../types';
import { formatBytes } from '../../utils/format';
import { Button } from '../ui/button';
import { SettingsNotice } from './SettingsNotice';
import { SettingsSection } from './SettingsSection';

interface TrashTabProps {
  readOnly: boolean;
  onReindex: () => void;
  onCountChange?: (count: number) => void;
}

type TypeFilter = 'all' | 'notes' | 'attachments';

function isNoteItem(item: TrashItem): boolean {
  return item.type === 'file' && item.display_path.toLowerCase().endsWith('.md');
}

function formatDeletedDate(ts: number): string {
  if (!ts) return '';
  try {
    return new Date(ts * 1000).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export function TrashTab({ readOnly, onReindex, onCountChange }: TrashTabProps) {
  const { t } = useTranslation();
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [trashBusy, setTrashBusy] = useState(false);
  const [trashNotice, setTrashNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [retentionDays, setRetentionDays] = useState(30);
  const [retentionPreview, setRetentionPreview] = useState<{ count: number; size: number } | null>(
    null,
  );
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const validDays = Number.isInteger(retentionDays) && retentionDays >= 1;

  const totalBytes = useMemo(
    () => trashItems.reduce((sum, item) => sum + (item.size || 0), 0),
    [trashItems],
  );
  const notesCount = useMemo(() => trashItems.filter(isNoteItem).length, [trashItems]);
  const attachmentsCount = useMemo(
    () => trashItems.filter((it) => it.type === 'file' && !isNoteItem(it)).length,
    [trashItems],
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trashItems.filter((item) => {
      if (typeFilter === 'notes' && !isNoteItem(item)) return false;
      if (typeFilter === 'attachments' && (item.type !== 'file' || isNoteItem(item))) return false;
      if (q && !item.display_path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [trashItems, search, typeFilter]);

  const selectedNames = useMemo(
    () => filteredItems.filter((it) => selected[it.name]).map((it) => it.name),
    [filteredItems, selected],
  );
  const allFilteredSelected =
    filteredItems.length > 0 && selectedNames.length === filteredItems.length;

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

  const handleRetentionPreview = async () => {
    if (!validDays) return;
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      const res = await api.purgeTrash(retentionDays, true);
      setRetentionPreview({ count: res.count, size: res.size });
      if (res.count === 0) {
        setTrashNotice({ text: t('settings.vault.trashRetentionNone', { days: retentionDays }) });
      }
    } catch {
      setRetentionPreview(null);
      setTrashNotice({ text: t('settings.vault.trashRetentionFailed'), isError: true });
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
      setSelected({});
      onCountChange?.(list.items.length);
      setTrashNotice({ text: t('settings.vault.trashRetentionDone', { count: res.count }) });
    } catch {
      setTrashNotice({ text: t('settings.vault.trashRetentionFailed'), isError: true });
    } finally {
      setTrashBusy(false);
    }
  };

  const handleRestoreTrash = async (name: string) => {
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      const res = await api.restoreTrash(name);
      const next = trashItems.filter((it) => it.name !== name);
      setTrashItems(next);
      setSelected((prev) => {
        const copy = { ...prev };
        delete copy[name];
        return copy;
      });
      onCountChange?.(next.length);
      setTrashNotice({ text: t('settings.vault.trashRestored', { path: res.restored }) });
      onReindex();
    } catch {
      setTrashNotice({ text: t('settings.vault.trashRestoreFailed'), isError: true });
    } finally {
      setTrashBusy(false);
    }
  };

  const handleDeleteTrash = async (name: string) => {
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      await api.deleteTrashItem(name);
      const next = trashItems.filter((it) => it.name !== name);
      setTrashItems(next);
      setSelected((prev) => {
        const copy = { ...prev };
        delete copy[name];
        return copy;
      });
      onCountChange?.(next.length);
    } catch {
      setTrashNotice({ text: t('settings.vault.trashEmptyFailed'), isError: true });
    } finally {
      setTrashBusy(false);
    }
  };

  const handleBulkRestore = async () => {
    if (selectedNames.length === 0) return;
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      let restoredCount = 0;
      const doneSet = new Set<string>();
      for (const name of selectedNames) {
        await api.restoreTrash(name);
        doneSet.add(name);
        restoredCount += 1;
      }
      const next = trashItems.filter((it) => !doneSet.has(it.name));
      setTrashItems(next);
      setSelected({});
      onCountChange?.(next.length);
      setTrashNotice({ text: `Restored ${restoredCount} item(s).` });
      onReindex();
    } catch {
      setTrashNotice({ text: t('settings.vault.trashRestoreFailed'), isError: true });
    } finally {
      setTrashBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedNames.length === 0) return;
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      const doneSet = new Set<string>();
      for (const name of selectedNames) {
        await api.deleteTrashItem(name);
        doneSet.add(name);
      }
      const next = trashItems.filter((it) => !doneSet.has(it.name));
      setTrashItems(next);
      setSelected({});
      onCountChange?.(next.length);
      setTrashNotice({ text: `Deleted ${doneSet.size} item(s).` });
    } catch {
      setTrashNotice({ text: t('settings.vault.trashEmptyFailed'), isError: true });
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
      setSelected({});
      onCountChange?.(0);
      setTrashNotice({ text: t('settings.vault.trashEmptied') });
    } catch {
      setTrashNotice({ text: t('settings.vault.trashEmptyFailed'), isError: true });
    } finally {
      setTrashBusy(false);
    }
  };

  const badgeText =
    trashItems.length > 0
      ? `${trashItems.length} · ${formatBytes(totalBytes)}`
      : '0';

  return (
    <div className="space-y-4">
      <SettingsSection
        title={t('settings.vault.trash')}
        badge={badgeText}
        description={t('settings.vault.trashHint', { folder: '.trash' })}
        Icon={Trash2}
        action={
          !readOnly && trashItems.length > 0 ? (
            <Button
              variant="danger"
              size="sm"
              disabled={trashBusy}
              onClick={() => void handleEmptyTrash()}
            >
              {t('settings.vault.emptyTrash')}
            </Button>
          ) : undefined
        }
      >
        {!readOnly && trashItems.length > 0 && (
          <div
            className="space-y-2 rounded-lg border p-2.5"
            style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
          >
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
                className="w-16 shrink-0 rounded-md border px-2 py-1 text-center text-xs outline-none focus:border-[var(--accent)]"
                style={{
                  background: 'var(--bg-base)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
              <span style={{ color: 'var(--text-muted)' }}>
                {t('settings.vault.trashRetentionDays')}
              </span>
              <Button
                variant="secondary"
                size="sm"
                className="ml-auto"
                disabled={trashBusy || !validDays}
                onClick={() => void handleRetentionPreview()}
              >
                {t('settings.vault.trashRetentionPreview')}
              </Button>
            </div>
            {retentionPreview && retentionPreview.count > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t pt-2 text-[11px]" style={{ borderColor: 'var(--border-subtle)' }}>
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
                  className="ml-auto"
                  disabled={trashBusy}
                  onClick={() => void handleRetentionConfirm()}
                >
                  {t('settings.vault.trashRetentionConfirm')}
                </Button>
              </div>
            )}
          </div>
        )}

        {trashItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex min-w-[180px] flex-1 items-center gap-1.5 rounded-md border px-2 py-1 focus-within:border-[var(--accent)]"
              style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
            >
              <Search size={12} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('settings.vault.trashFilterPlaceholder')}
                className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={t('common.close')}
                  className="rounded p-0.5 hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={11} />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1 text-[11px]">
              {(
                [
                  { id: 'all', label: t('settings.vault.trashFilterAll'), count: trashItems.length },
                  { id: 'notes', label: t('settings.vault.trashFilterNotes'), count: notesCount },
                  { id: 'attachments', label: t('settings.vault.trashFilterAttachments'), count: attachmentsCount },
                ] as const
              ).map((pill) => {
                const active = typeFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setTypeFilter(pill.id)}
                    className="rounded-full border px-2 py-0.5 font-medium transition-colors"
                    style={{
                      background: active ? 'var(--accent-surface)' : 'var(--bg-sidebar)',
                      borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                      color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                    }}
                  >
                    {pill.label} ({pill.count})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!readOnly && selectedNames.length > 0 && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-[11px]"
            style={{ background: 'var(--accent-surface)', borderColor: 'var(--accent)' }}
          >
            <span style={{ color: 'var(--accent-fg)' }}>
              {selectedNames.length} selected
            </span>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="secondary" disabled={trashBusy} onClick={() => void handleBulkRestore()}>
                {t('settings.vault.trashRestoreSelected')}
              </Button>
              <Button size="sm" variant="danger" disabled={trashBusy} onClick={() => void handleBulkDelete()}>
                {t('settings.vault.trashDeleteSelected')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected({})}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        )}

        {trashNotice && (
          <SettingsNotice variant={trashNotice.isError ? 'error' : 'info'}>
            {trashNotice.text}
          </SettingsNotice>
        )}

        {trashItems.length === 0 ? (
          <div className="py-4 text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t('settings.vault.trashEmpty')}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-4 text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t('settings.vault.trashNoMatches')}
          </div>
        ) : (
          <div className="space-y-1">
            {!readOnly && (
              <label className="flex cursor-pointer items-center gap-2 px-1 pb-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={(e) => {
                    const next: Record<string, boolean> = { ...selected };
                    for (const item of filteredItems) next[item.name] = e.target.checked;
                    setSelected(next);
                  }}
                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                />
                <span>{t('settings.vault.trashSelectAll', { count: filteredItems.length })}</span>
              </label>
            )}
            <div
              className="max-h-[48vh] divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-sidebar)' }}
            >
              {filteredItems.map((item) => {
                const Icon =
                  item.type === 'folder' ? Folder : isNoteItem(item) ? FileText : Paperclip;
                const dateLabel = formatDeletedDate(item.deleted_at);
                return (
                  <div key={item.name} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      {!readOnly && (
                        <input
                          type="checkbox"
                          checked={Boolean(selected[item.name])}
                          onChange={(e) =>
                            setSelected((prev) => ({ ...prev, [item.name]: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                        />
                      )}
                      <Icon size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {item.display_path}
                        </div>
                        <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {formatBytes(item.size)}
                          {dateLabel ? ` · ${dateLabel}` : ''}
                        </div>
                      </div>
                    </div>
                    {!readOnly && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={t('settings.vault.trashRestoreAria', { path: item.display_path })}
                          disabled={trashBusy}
                          onClick={() => void handleRestoreTrash(item.name)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                          style={{ color: 'var(--accent)' }}
                        >
                          <Undo2 size={11} /> {t('common.restore')}
                        </button>
                        <button
                          type="button"
                          aria-label={t('settings.vault.trashDeleteSelected')}
                          title={t('settings.vault.trashDeleteSelected')}
                          disabled={trashBusy}
                          onClick={() => void handleDeleteTrash(item.name)}
                          className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </SettingsSection>
    </div>
  );
}
