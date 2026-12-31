import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, EyeOff, RefreshCw, Undo2, X } from 'lucide-react';
import { api } from '../../api';
import type { TrashItem } from '../../types';
import {
  DEFAULT_SETTINGS,
  normalizeIgnoredFolders,
  type RhyoliteSettings,
} from '../../utils/settings';
import { Button } from '../ui/button';
import { Field, SwitchRow } from '../ui/field';
import { Input } from '../ui/input';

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
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleNotice, setSampleNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [ignoreDraft, setIgnoreDraft] = useState('');

  const handleCreateSample = async () => {
    setSampleBusy(true);
    setSampleNotice(null);
    try {
      const res = await api.createSampleVault();
      setSampleNotice({ text: `Created sample vault "${res.active}".` });
      onReindex();
    } catch {
      setSampleNotice({ text: 'Failed to create sample vault.', isError: true });
    } finally {
      setSampleBusy(false);
    }
  };

  const handleAddIgnoredFolder = () => {
    const candidate = normalizeIgnoredFolders([ignoreDraft]);
    if (candidate.length === 0) return;
    const next = normalizeIgnoredFolders([...settings.ignoredFolders, ...candidate]);
    setIgnoreDraft('');
    if (next.length !== settings.ignoredFolders.length) {
      onUpdate({ ignoredFolders: next });
    }
  };

  const handleRemoveIgnoredFolder = (target: string) => {
    const targetLow = target.toLowerCase();
    onUpdate({
      ignoredFolders: settings.ignoredFolders.filter((entry) => entry.toLowerCase() !== targetLow),
    });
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
        />
      </Field>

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
        className="space-y-2.5 rounded-lg border p-3.5"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
            <EyeOff size={13} style={{ color: 'var(--text-muted)' }} />
            <span>{t('settings.vault.ignoredFolders')}</span>
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t('settings.vault.ignoredFoldersHint')}
          </div>
        </div>

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            handleAddIgnoredFolder();
          }}
        >
          <Input
            id="settings-ignored-folders"
            type="text"
            value={ignoreDraft}
            disabled={readOnly}
            onChange={(e) => setIgnoreDraft(e.target.value)}
            placeholder={t('settings.vault.ignoredFoldersPlaceholder')}
            aria-label={t('settings.vault.ignoredFolders')}
            style={{ background: 'var(--bg-sidebar)' }}
          />
          <Button type="submit" disabled={readOnly || !ignoreDraft.trim()}>
            {t('settings.vault.ignoredFoldersAdd')}
          </Button>
        </form>

        {settings.ignoredFolders.length === 0 ? (
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t('settings.vault.ignoredFoldersEmpty')}
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {settings.ignoredFolders.map((folder) => (
              <span
                key={folder}
                className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px]"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-secondary)',
                }}
              >
                <span>{folder}</span>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => handleRemoveIgnoredFolder(folder)}
                    aria-label={`Remove ignored folder ${folder}`}
                    className="rounded p-0.5 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--danger)]"
                  >
                    <X size={11} />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </div>

      <div
        className="flex items-center justify-between rounded-lg border p-3.5"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div>
          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('settings.vault.vaultIndex')}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t('settings.vault.notesIndexed', { count: noteCount })}
            {authUser ? ` · ${t('settings.vault.signedInAs', { username: authUser })}` : ''}
            {readOnly ? ` · ${t('settings.vault.readOnlyTag')}` : ''}
          </div>
        </div>
        <Button onClick={onReindex}>
          <RefreshCw size={12} className={reindexing ? 'animate-spin' : ''} />
          {t('settings.vault.reindex')}
        </Button>
      </div>

      <div
        className="flex items-center justify-between gap-3 rounded-lg border p-3.5"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
            <BookOpen size={13} style={{ color: 'var(--text-muted)' }} />
            <span>{t('settings.vault.sampleVault')}</span>
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t('settings.vault.sampleVaultHint')}
          </div>
          {sampleNotice && (
            <div
              className="mt-1 text-[11px]"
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

      <div
        className="space-y-2.5 rounded-lg border p-3.5"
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
