import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Download, RefreshCw, Undo2, Upload } from 'lucide-react';
import { api } from '../../api';
import type { ImportZipResult, TrashItem } from '../../types';
import { DEFAULT_SETTINGS, type RhyoliteSettings } from '../../utils/settings';
import { Button } from '../ui/button';
import { Field, SwitchRow } from '../ui/field';
import { Input } from '../ui/input';
import { Select } from '../ui/select';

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
  const { t } = useTranslation();
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [trashBusy, setTrashBusy] = useState(false);
  const [trashNotice, setTrashNotice] = useState<string | null>(null);
  const [importTarget, setImportTarget] = useState<'active' | 'new'>('active');
  const [importVaultName, setImportVaultName] = useState('');
  const [importConflict, setImportConflict] = useState<'overwrite' | 'skip' | 'rename'>('overwrite');
  const [importStripRoot, setImportStripRoot] = useState(true);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ImportZipResult | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportFile = async (file: File) => {
    setImportBusy(true);
    setImportError(null);
    setImportResult(null);
    try {
      const res = await api.importVaultZip(file, {
        target: importTarget,
        vaultName: importTarget === 'new' ? importVaultName.trim() : undefined,
        conflict: importConflict,
        stripRoot: importStripRoot,
      });
      setImportResult(res);
      if (importTarget === 'new') {
        setImportVaultName('');
      }
      onReindex();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImportBusy(false);
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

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
      <Field htmlFor="settings-daily-folder" label={t('settings.vault.dailyFolder')}>
        <Input
          id="settings-daily-folder"
          type="text"
          value={settings.dailyFolder}
          onChange={(e) => onUpdate({ dailyFolder: e.target.value })}
          placeholder={DEFAULT_SETTINGS.dailyFolder}
        />
      </Field>

      <div className="space-y-2.5">
        <Field htmlFor="settings-attachments-folder" label={t('settings.vault.attachmentsFolder')}>
          <Input
            id="settings-attachments-folder"
            type="text"
            value={settings.attachmentsFolder}
            onChange={(e) => onUpdate({ attachmentsFolder: e.target.value })}
            placeholder={DEFAULT_SETTINGS.attachmentsFolder}
          />
        </Field>
        <SwitchRow
          label={t('settings.vault.hideAttachmentsFolder')}
          description={
            <>
              Hide <code>{settings.attachmentsFolder || DEFAULT_SETTINGS.attachmentsFolder}/</code> from the Files sidebar
            </>
          }
          checked={settings.hideAttachmentsFolder}
          onCheckedChange={(checked) => onUpdate({ hideAttachmentsFolder: checked })}
        />
      </div>

      <div
        className="flex items-center justify-between rounded-lg border p-3"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div>
          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('settings.vault.vaultIndex')}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {noteCount} notes indexed
            {authUser ? ` · Signed in as ${authUser}` : ''}
            {readOnly ? ' · Read-only' : ''}
          </div>
        </div>
        <Button onClick={onReindex}>
          <RefreshCw size={12} className={reindexing ? 'animate-spin' : ''} />
          {t('settings.vault.reindex')}
        </Button>
      </div>

      <div
        className="space-y-3 rounded-lg border p-3"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {t('settings.vault.backupAndImport')}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('settings.vault.backupHint')}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api/vaults/export"
              download
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <Download size={12} />
              {t('settings.vault.exportZip')}
            </a>
            {!readOnly && (
              <>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  aria-label="Import zip archive"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) void handleImportFile(selected);
                  }}
                />
                <Button
                  variant="primary"
                  disabled={importBusy}
                  onClick={() => importInputRef.current?.click()}
                >
                  <Upload size={12} />
                  {importBusy ? t('settings.vault.importing') : t('settings.vault.importZip')}
                </Button>
              </>
            )}
          </div>
        </div>

        {!readOnly && (
          <div className="space-y-2.5 border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="block text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {t('settings.vault.importDestination')}
                </span>
                <Select
                  surface="sidebar"
                  aria-label={t('settings.vault.importDestination')}
                  value={importTarget}
                  onChange={(e) => setImportTarget(e.target.value as 'active' | 'new')}
                >
                  <option value="active">{t('settings.vault.destinationActive')}</option>
                  <option value="new">{t('settings.vault.destinationNew')}</option>
                </Select>
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {t('settings.vault.fileConflicts')}
                </span>
                <Select
                  surface="sidebar"
                  aria-label={t('settings.vault.fileConflicts')}
                  value={importConflict}
                  onChange={(e) => setImportConflict(e.target.value as 'overwrite' | 'skip' | 'rename')}
                >
                  <option value="overwrite">{t('settings.vault.conflictOverwrite')}</option>
                  <option value="skip">{t('settings.vault.conflictSkip')}</option>
                  <option value="rename">{t('settings.vault.conflictRename')}</option>
                </Select>
              </label>
            </div>

            {importTarget === 'new' && (
              <label className="block space-y-1">
                <span className="block text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {t('settings.vault.newVaultName')}
                </span>
                <Input
                  surface="sidebar"
                  type="text"
                  aria-label="New vault name"
                  value={importVaultName}
                  onChange={(e) => setImportVaultName(e.target.value)}
                  placeholder={t('settings.vault.newVaultPlaceholder')}
                  className="py-1.5"
                />
              </label>
            )}

            <SwitchRow
              label={t('settings.vault.stripRoot')}
              checked={importStripRoot}
              onCheckedChange={setImportStripRoot}
            />

            {importTarget === 'active' && importConflict === 'overwrite' && (
              <div
                className="flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px]"
                style={{
                  borderColor: 'var(--warning, #d97706)',
                  background: 'color-mix(in srgb, var(--warning, #d97706) 10%, transparent)',
                  color: 'var(--text-primary)',
                }}
              >
                <AlertTriangle size={13} className="mt-0.5 shrink-0" style={{ color: 'var(--warning, #d97706)' }} />
                <span>
                  {t('settings.vault.overwriteWarning')}
                </span>
              </div>
            )}

            {importError && (
              <div className="text-[11px]" style={{ color: 'var(--danger)' }}>
                {importError}
              </div>
            )}

            {importResult && (
              <div
                className="space-y-1 rounded-lg border px-2.5 py-2 text-[11px]"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-sidebar)', color: 'var(--text-secondary)' }}
              >
                <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {importResult.created_vault
                    ? `Imported into new vault "${importResult.vault}": `
                    : `Imported into "${importResult.vault}": `}
                  {importResult.imported} added, {importResult.overwritten} overwritten, {importResult.skipped} skipped
                  {importResult.rejected > 0 ? `, ${importResult.rejected} ignored` : ''}.
                </div>
                {importResult.warnings.map((w) => (
                  <div key={w} style={{ color: 'var(--warning, #d97706)' }}>
                    {w}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div
        className="space-y-2.5 rounded-lg border p-3"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {t('settings.vault.trash')} ({trashItems.length})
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
          <div className="py-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t('settings.vault.trashEmpty')}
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
