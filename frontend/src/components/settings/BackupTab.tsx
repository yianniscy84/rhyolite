import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Download, Upload } from 'lucide-react';
import { api } from '../../api';
import type { ImportZipResult } from '../../types';
import { Button } from '../ui/button';
import { SwitchRow } from '../ui/field';
import { Input } from '../ui/input';
import { Select } from '../ui/select';

interface BackupTabProps {
  readOnly: boolean;
  onReindex: () => void;
}

export function BackupTab({ readOnly, onReindex }: BackupTabProps) {
  const { t } = useTranslation();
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
      setImportError(err instanceof Error ? err.message : t('settings.vault.importFailed'));
    } finally {
      setImportBusy(false);
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-4">
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div>
          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('settings.vault.exportZip')}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t('settings.vault.backupHint')}
          </div>
        </div>
        <a
          href="/api/vaults/export"
          download
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          <Download size={12} />
          {t('settings.vault.exportZip')}
        </a>
      </div>

      {!readOnly && (
        <div
          className="space-y-3 rounded-lg border p-3.5"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('settings.vault.importZip')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('settings.vault.importHint')}
              </div>
            </div>
            <input
              ref={importInputRef}
              type="file"
              accept=".zip,application/zip"
              aria-label={t('settings.vault.importZipAria')}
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
          </div>

          <div className="grid grid-cols-1 gap-2.5 border-t pt-3 sm:grid-cols-2" style={{ borderColor: 'var(--border-subtle)' }}>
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
                aria-label={t('settings.vault.newVaultNameAria')}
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
                borderColor: 'var(--warning)',
                background: 'color-mix(in srgb, var(--warning) 10%, transparent)',
                color: 'var(--text-primary)',
              }}
            >
              <AlertTriangle size={13} className="mt-0.5 shrink-0" style={{ color: 'var(--warning)' }} />
              <span>{t('settings.vault.overwriteWarning')}</span>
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
                {t(
                  importResult.created_vault
                    ? 'settings.vault.importResultNew'
                    : 'settings.vault.importResultActive',
                  {
                    vault: importResult.vault,
                    imported: importResult.imported,
                    overwritten: importResult.overwritten,
                    skipped: importResult.skipped,
                    rejectedPart:
                      importResult.rejected > 0
                        ? t('settings.vault.importResultRejected', { count: importResult.rejected })
                        : '',
                  },
                )}
              </div>
              {importResult.warnings.map((w) => (
                <div key={w} style={{ color: 'var(--warning)' }}>
                  {w}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
