import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EyeOff, FolderOpen, FolderTree, X } from 'lucide-react';
import { normalizeIgnoredFolders, type RhyoliteSettings } from '../../utils/settings';
import { Button } from '../ui/button';
import { SwitchRow } from '../ui/field';
import { Input } from '../ui/input';
import { SettingsSection } from './SettingsSection';
import { VaultFolderPickerModal } from './VaultFolderPickerModal';

interface FileTreeTabProps {
  settings: RhyoliteSettings;
  readOnly: boolean;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
}

export function FileTreeTab({ settings, readOnly, onUpdate }: FileTreeTabProps) {
  const { t } = useTranslation();
  const [ignoreDraft, setIgnoreDraft] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  const addIgnoredPath = (rawPath: string) => {
    const candidate = normalizeIgnoredFolders([rawPath]);
    if (candidate.length === 0) return;
    const next = normalizeIgnoredFolders([...settings.ignoredFolders, ...candidate]);
    if (next.length !== settings.ignoredFolders.length) {
      onUpdate({ ignoredFolders: next });
    }
  };

  const handleAddIgnoredFolder = () => {
    addIgnoredPath(ignoreDraft);
    setIgnoreDraft('');
  };

  const handleRemoveIgnoredFolder = (target: string) => {
    const targetLow = target.toLowerCase();
    onUpdate({
      ignoredFolders: settings.ignoredFolders.filter((entry) => entry.toLowerCase() !== targetLow),
    });
  };

  return (
    <div className="space-y-4">
      <SettingsSection
        title={t('settings.vault.folderNotes')}
        description={t('settings.vault.folderNotesHint')}
        Icon={FolderTree}
      >
        <SwitchRow
          label={t('settings.vault.folderNotesEnabled')}
          description={t('settings.vault.folderNotesEnabledHint')}
          checked={settings.folderNotesEnabled}
          disabled={readOnly}
          onCheckedChange={(checked) => onUpdate({ folderNotesEnabled: checked })}
        />
        <SwitchRow
          label={t('settings.vault.folderNotesHideInTree')}
          description={t('settings.vault.folderNotesHideInTreeHint')}
          checked={settings.folderNotesHideInTree}
          disabled={readOnly || !settings.folderNotesEnabled}
          onCheckedChange={(checked) => onUpdate({ folderNotesHideInTree: checked })}
        />
        <SwitchRow
          label={t('settings.vault.folderNotesAutoCreate')}
          description={t('settings.vault.folderNotesAutoCreateHint')}
          checked={settings.folderNotesAutoCreate}
          disabled={readOnly || !settings.folderNotesEnabled}
          onCheckedChange={(checked) => onUpdate({ folderNotesAutoCreate: checked })}
        />
      </SettingsSection>

      <SettingsSection
        title={t('settings.vault.ignoredFolders')}
        description={t('settings.vault.ignoredFoldersHint')}
        Icon={EyeOff}
      >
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
          <Button
            type="button"
            disabled={readOnly}
            onClick={() => setPickerOpen(true)}
            title={t('settings.vault.browseFolder')}
            aria-label={`${t('settings.vault.browseFolder')}: ${t('settings.vault.ignoredFolders')}`}
          >
            <FolderOpen size={13} />
            <span className="hidden sm:inline">{t('settings.vault.browseFolder')}</span>
          </Button>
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
                    aria-label={t('settings.vault.removeIgnoredFolder', { folder })}
                    className="rounded p-0.5 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--danger)]"
                  >
                    <X size={11} />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </SettingsSection>

      <VaultFolderPickerModal
        open={pickerOpen}
        title={t('settings.vault.ignoredFolders')}
        currentPath=""
        onClose={() => setPickerOpen(false)}
        onSelect={addIgnoredPath}
      />
    </div>
  );
}
