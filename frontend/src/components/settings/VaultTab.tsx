import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  Check,
  Copy,
  Database,
  EyeOff,
  FolderCog,
  FolderOpen,
  FolderSymlink,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
} from 'lucide-react';
import { api } from '../../api';
import type { VaultItem, VaultMaintenanceInfo } from '../../types';
import { formatBytes, formatDate, formatDateTime } from '../../utils/format';
import type { RhyoliteSettings } from '../../utils/settings';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Input } from '../ui/input';
import { Select } from '../ui/select';
import { SettingsSection } from './SettingsSection';

interface VaultTabProps {
  settings: RhyoliteSettings;
  activeVault: string;
  vaults: VaultItem[];
  multiVault: boolean;
  readOnly: boolean;
  reindexing: boolean;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
  onReindex: () => void;
  onOpenBackup: () => void;
  onSelectVault: (name: string) => void;
  onCreateVault: () => void;
  onRenameVault: (name: string) => void;
  onCloseVault: (name: string) => void;
  onOpenVaultFolder: () => void;
  onDeleteVault: (name: string) => void;
}

export function VaultTab({
  settings,
  activeVault,
  vaults,
  multiVault,
  readOnly,
  reindexing,
  onUpdate,
  onReindex,
  onOpenBackup,
  onSelectVault,
  onCreateVault,
  onRenameVault,
  onCloseVault,
  onOpenVaultFolder,
  onDeleteVault,
}: VaultTabProps) {
  const { t, i18n } = useTranslation();
  const [info, setInfo] = useState<VaultMaintenanceInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleNotice, setSampleNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const activeItem = vaults.find((v) => v.active || v.name === activeVault);
  const isExternal = Boolean(activeItem?.external);
  const displayTitle = settings.vaultNickname.trim() || activeItem?.nickname?.trim() || activeVault || 'Vault';
  const showFolderSubtitle = Boolean(activeVault && displayTitle !== activeVault);
  const canManage = multiVault && !readOnly;

  useEffect(() => {
    let active = true;
    setInfoError(null);
    api
      .vaultMaintenanceInfo()
      .then((res) => {
        if (active) setInfo(res);
      })
      .catch(() => {
        if (active) setInfoError(t('settings.maintenance.loadError'));
      });
    return () => {
      active = false;
    };
  }, [activeVault, reindexing, t]);

  const handleCopyPath = async () => {
    if (!info?.location) return;
    try {
      await navigator.clipboard.writeText(info.location);
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCreateSample = async () => {
    setSampleBusy(true);
    setSampleNotice(null);
    try {
      const res = await api.createSampleVault();
      setSampleNotice({ text: t('settings.vault.sampleCreated', { name: res.active }) });
      onReindex();
    } catch {
      setSampleNotice({ text: t('settings.vault.sampleCreateFailed'), isError: true });
    } finally {
      setSampleBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Active Vault Header Card */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border"
            style={{
              background: 'var(--accent-surface)',
              borderColor: 'var(--border)',
              color: 'var(--accent-fg)',
            }}
          >
            {isExternal ? <FolderSymlink size={18} /> : <Database size={18} />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="truncate text-sm font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {displayTitle}
              </span>
              <span
                className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-secondary)',
                }}
              >
                {isExternal
                  ? t('settings.vault.externalBadge')
                  : t('settings.vault.managedBadge')}
              </span>
              {readOnly && (
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    background: 'color-mix(in srgb, var(--warning) 14%, transparent)',
                    color: 'var(--warning)',
                  }}
                >
                  {t('settings.vault.readOnlyTag')}
                </span>
              )}
            </div>
            {showFolderSubtitle && (
              <div
                className="truncate font-mono text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                {activeVault}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {vaults.length > 1 && (
            <Select
              aria-label={t('settings.vault.switchVault')}
              surface="sidebar"
              className="w-auto min-w-[140px]"
              value={activeVault}
              onChange={(e) => {
                const next = e.target.value;
                if (next && next !== activeVault) {
                  onSelectVault(next);
                }
              }}
            >
              {vaults.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.nickname?.trim() || v.name}
                </option>
              ))}
            </Select>
          )}
          <Button onClick={onReindex} disabled={reindexing}>
            <RefreshCw size={12} className={reindexing ? 'animate-spin' : ''} />
            {t('settings.vault.reindex')}
          </Button>
        </div>
      </div>

      {/* Vault Info */}
      <SettingsSection title={t('settings.maintenance.infoTitle')} Icon={Info}>
        {infoError ? (
          <div className="text-[11px]" style={{ color: 'var(--danger)' }}>
            {infoError}
          </div>
        ) : (
          <div
            className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg border"
            style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="shrink-0" style={{ color: 'var(--text-secondary)' }}>
                {t('settings.maintenance.location')}
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="min-w-0 truncate font-mono text-[11px]"
                  style={{ color: 'var(--text-primary)' }}
                  title={info?.location}
                >
                  {info ? info.location : t('common.loading')}
                </span>
                {info?.location && (
                  <button
                    type="button"
                    aria-label={t('settings.vault.copyPath')}
                    onClick={() => void handleCopyPath()}
                    className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                    style={{ color: copiedPath ? 'var(--accent)' : 'var(--text-muted)' }}
                  >
                    {copiedPath ? <Check size={11} /> : <Copy size={11} />}
                    <span>
                      {copiedPath ? t('settings.vault.pathCopied') : t('settings.vault.copyPath')}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 px-3 py-2">
              <span style={{ color: 'var(--text-secondary)' }}>
                {t('settings.maintenance.content')}
              </span>
              <span style={{ color: 'var(--text-primary)' }}>
                {info
                  ? t('settings.vault.contentSummaryFolders', {
                      notes: info.note_count,
                      attachments: info.attachment_count,
                      folders: info.folder_count,
                    })
                  : t('common.loading')}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-3 py-2">
              <span style={{ color: 'var(--text-secondary)' }}>
                {t('settings.maintenance.oldestFile')}
              </span>
              <span style={{ color: 'var(--text-primary)' }}>
                {info ? formatDate(info.created_at, i18n.language) : t('common.loading')}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-3 py-2">
              <span style={{ color: 'var(--text-secondary)' }}>
                {t('settings.maintenance.size')}
              </span>
              <span className="text-right" style={{ color: 'var(--text-primary)' }}>
                {info ? (
                  <>
                    <span>{formatBytes(info.total_bytes)}</span>
                    {info.trash_bytes > 0 && (
                      <span className="ml-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        ({t('settings.maintenance.trashSizeHint', { size: formatBytes(info.trash_bytes) })})
                      </span>
                    )}
                  </>
                ) : (
                  t('common.loading')
                )}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-3 py-2">
              <span style={{ color: 'var(--text-secondary)' }}>
                {t('settings.vault.lastIndexed')}
              </span>
              <span style={{ color: 'var(--text-primary)' }}>
                {info ? formatDateTime(info.last_indexed, i18n.language) : t('common.loading')}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-3 py-2">
              <span style={{ color: 'var(--text-secondary)' }}>
                {t('settings.maintenance.backup')}
              </span>
              <button
                type="button"
                onClick={onOpenBackup}
                className="text-xs font-medium underline-offset-2 hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                {t('settings.maintenance.backupLink')}
              </button>
            </div>
          </div>
        )}
      </SettingsSection>

      {/* Identity */}
      <SettingsSection title={t('settings.sections.identity')} Icon={Tag}>
        <Field
          htmlFor="settings-vault-nickname"
          label={t('settings.vault.nickname')}
          hint={t('settings.vault.nicknameHint')}
        >
          <Input
            id="settings-vault-nickname"
            type="text"
            value={settings.vaultNickname}
            disabled={readOnly}
            maxLength={48}
            onChange={(e) => onUpdate({ vaultNickname: e.target.value })}
            placeholder={t('settings.vault.nicknamePlaceholder')}
            style={{ background: 'var(--bg-sidebar)' }}
          />
        </Field>
      </SettingsSection>

      {/* Multi-vault management actions */}
      {canManage && (
        <SettingsSection
          title={t('settings.vault.actionsTitle')}
          description={t('settings.vault.actionsHint')}
          Icon={FolderCog}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => onRenameVault(activeVault)}>
              <Pencil size={12} />
              {t('settings.vault.renameVault')}
            </Button>
            {vaults.length > 1 && (
              <Button onClick={() => onCloseVault(activeVault)}>
                <EyeOff size={12} />
                {t('settings.vault.closeVault')}
              </Button>
            )}
            {vaults.length > 1 && !isExternal && (
              <Button variant="danger" onClick={() => onDeleteVault(activeVault)}>
                <Trash2 size={12} />
                {t('settings.vault.deleteVault')}
              </Button>
            )}
          </div>

          <div
            className="flex flex-wrap items-center gap-2 border-t pt-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Button onClick={onCreateVault}>
              <Plus size={12} />
              {t('settings.vault.newVault')}
            </Button>
            <Button onClick={onOpenVaultFolder}>
              <FolderOpen size={12} />
              {t('settings.vault.openFolder')}
            </Button>
          </div>
        </SettingsSection>
      )}

      {/* Sample vault */}
      {!readOnly && (
        <SettingsSection
          title={t('settings.vault.sampleVault')}
          description={t('settings.vault.sampleVaultHint')}
          Icon={BookOpen}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              {sampleNotice && (
                <div
                  className="text-[11px]"
                  style={{ color: sampleNotice.isError ? 'var(--danger)' : 'var(--accent)' }}
                >
                  {sampleNotice.text}
                </div>
              )}
            </div>
            <Button
              disabled={sampleBusy}
              className="shrink-0"
              onClick={() => void handleCreateSample()}
            >
              {sampleBusy ? t('settings.vault.creatingSample') : t('settings.vault.createSample')}
            </Button>
          </div>
        </SettingsSection>
      )}
    </div>
  );
}
