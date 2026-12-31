import { useEffect, useState } from 'react';
import { Download, RefreshCw, Undo2 } from 'lucide-react';
import { api } from '../../api';
import type { TrashItem } from '../../types';
import { DEFAULT_SETTINGS, type RhyoliteSettings } from '../../utils/settings';

interface VaultTabProps {
  settings: RhyoliteSettings;
  noteCount: number;
  authUser: string | null;
  readOnly: boolean;
  reindexing: boolean;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
  onReindex: () => void;
}

export function VaultTab({
  settings,
  noteCount,
  authUser,
  readOnly,
  reindexing,
  onUpdate,
  onReindex,
}: VaultTabProps) {
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [trashBusy, setTrashBusy] = useState(false);
  const [trashNotice, setTrashNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .listTrash()
      .then((res) => {
        if (active) setTrashItems(res.items);
      })
      .catch(() => {
        if (active) setTrashItems([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRestoreTrash = async (name: string) => {
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      const res = await api.restoreTrash(name);
      setTrashItems((items) => items.filter((it) => it.name !== name));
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
      setTrashNotice('Trash emptied.');
    } catch {
      setTrashNotice('Failed to empty trash.');
    } finally {
      setTrashBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <label
          htmlFor="settings-daily-folder"
          className="mb-1.5 block font-medium"
          style={{ color: 'var(--text-primary)' }}
        >
          Daily notes folder
        </label>
        <input
          id="settings-daily-folder"
          type="text"
          value={settings.dailyFolder}
          onChange={(e) => onUpdate({ dailyFolder: e.target.value })}
          placeholder={DEFAULT_SETTINGS.dailyFolder}
          className="w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
          style={{
            background: 'var(--bg-base)',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        />
      </div>

      <div>
        <label
          htmlFor="settings-attachments-folder"
          className="mb-1.5 block font-medium"
          style={{ color: 'var(--text-primary)' }}
        >
          Attachments folder
        </label>
        <input
          id="settings-attachments-folder"
          type="text"
          value={settings.attachmentsFolder}
          onChange={(e) => onUpdate({ attachmentsFolder: e.target.value })}
          placeholder={DEFAULT_SETTINGS.attachmentsFolder}
          className="w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
          style={{
            background: 'var(--bg-base)',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        />
        <label className="mt-2.5 flex cursor-pointer items-center justify-between gap-4">
          <div>
            <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
              Hide attachments folder
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Hide <code>{settings.attachmentsFolder || DEFAULT_SETTINGS.attachmentsFolder}/</code> from the Files sidebar
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.hideAttachmentsFolder}
            onChange={(e) => onUpdate({ hideAttachmentsFolder: e.target.checked })}
            className="h-4 w-4 rounded accent-[var(--accent)]"
          />
        </label>
      </div>

      <div
        className="flex items-center justify-between rounded-lg border p-3"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div>
          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
            Vault index
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {noteCount} notes indexed
            {authUser ? ` · Signed in as ${authUser}` : ''}
            {readOnly ? ' · Read-only' : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={onReindex}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          <RefreshCw size={12} className={reindexing ? 'animate-spin' : ''} />
          Reindex
        </button>
      </div>

      <div
        className="flex items-center justify-between rounded-lg border p-3"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div>
          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
            Export backup
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Download all notes and attachments in this vault as a `.zip` file.
          </div>
        </div>
        <a
          href="/api/vaults/export"
          download
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          <Download size={12} />
          Export .zip
        </a>
      </div>

      <div
        className="space-y-2.5 rounded-lg border p-3"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
              Trash ({trashItems.length})
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Deleted notes and folders are kept in <code>.trash/</code> so you can restore them.
            </div>
          </div>
          {!readOnly && trashItems.length > 0 && (
            <button
              type="button"
              disabled={trashBusy}
              onClick={() => void handleEmptyTrash()}
              className="shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{ borderColor: 'var(--border)', color: 'var(--danger)' }}
            >
              Empty trash
            </button>
          )}
        </div>
        {trashNotice && (
          <div className="text-[11px]" style={{ color: 'var(--accent)' }}>
            {trashNotice}
          </div>
        )}
        {trashItems.length === 0 ? (
          <div className="py-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Trash is empty.
          </div>
        ) : (
          <div className="max-h-40 divide-y overflow-y-auto" style={{ borderColor: 'var(--border-subtle)' }}>
            {trashItems.map((item) => (
              <div key={item.name} className="flex items-center justify-between gap-2 py-1.5">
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
    </div>
  );
}
