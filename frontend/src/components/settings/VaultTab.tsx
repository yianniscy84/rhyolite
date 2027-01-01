import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, EyeOff, X } from 'lucide-react';
import { api } from '../../api';
import type { TemplateItem } from '../../types';
import {
  DEFAULT_SETTINGS,
  normalizeIgnoredFolders,
  type DailyDateFormat,
  type RhyoliteSettings,
} from '../../utils/settings';
import { Button } from '../ui/button';
import { Field, SwitchRow } from '../ui/field';
import { Input } from '../ui/input';
import { Select } from '../ui/select';

interface VaultTabProps {
  settings: RhyoliteSettings;
  templates: TemplateItem[];
  readOnly: boolean;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
  onReindex: () => void;
}

export function VaultTab({
  settings,
  templates,
  readOnly,
  onUpdate,
  onReindex,
}: VaultTabProps) {
  const { t } = useTranslation();
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleNotice, setSampleNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [ignoreDraft, setIgnoreDraft] = useState('');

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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field htmlFor="settings-daily-folder" label={t('settings.vault.dailyFolder')}>
          <Input
            id="settings-daily-folder"
            type="text"
            disabled={readOnly}
            value={settings.dailyFolder}
            onChange={(e) => onUpdate({ dailyFolder: e.target.value })}
            placeholder={DEFAULT_SETTINGS.dailyFolder}
          />
        </Field>

        <Field htmlFor="settings-daily-date-format" label={t('settings.vault.dailyDateFormat')}>
          <Select
            id="settings-daily-date-format"
            disabled={readOnly}
            value={settings.dailyDateFormat}
            onChange={(e) => onUpdate({ dailyDateFormat: e.target.value as DailyDateFormat })}
          >
            <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            <option value="YYYY/MM/YYYY-MM-DD">YYYY/MM/YYYY-MM-DD</option>
          </Select>
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field htmlFor="settings-templates-folder" label={t('settings.vault.templatesFolder')}>
          <Input
            id="settings-templates-folder"
            type="text"
            disabled={readOnly}
            value={settings.templatesFolder}
            onChange={(e) => onUpdate({ templatesFolder: e.target.value })}
            placeholder={DEFAULT_SETTINGS.templatesFolder}
          />
        </Field>

        <Field htmlFor="settings-daily-template" label={t('settings.vault.dailyTemplate')}>
          <Select
            id="settings-daily-template"
            disabled={readOnly}
            value={settings.dailyTemplate}
            onChange={(e) => onUpdate({ dailyTemplate: e.target.value })}
          >
            <option value="">{t('settings.vault.dailyTemplateNone')}</option>
            {templates.map((tpl) => (
              <option key={tpl.path} value={tpl.path}>
                {tpl.title}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="space-y-2.5">
        <Field htmlFor="settings-attachments-folder" label={t('settings.vault.attachmentsFolder')}>
          <Input
            id="settings-attachments-folder"
            type="text"
            disabled={readOnly}
            value={settings.attachmentsFolder}
            onChange={(e) => onUpdate({ attachmentsFolder: e.target.value })}
            placeholder={DEFAULT_SETTINGS.attachmentsFolder}
          />
        </Field>
        <SwitchRow
          label={t('settings.vault.hideAttachmentsFolder')}
          description={t('settings.vault.hideAttachmentsFolderHint', {
            folder: settings.attachmentsFolder || DEFAULT_SETTINGS.attachmentsFolder,
          })}
          checked={settings.hideAttachmentsFolder}
          disabled={readOnly}
          onCheckedChange={(checked) => onUpdate({ hideAttachmentsFolder: checked })}
        />
      </div>

      <div
        className="space-y-2.5 rounded-lg border p-3.5"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div className="space-y-1">
          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('settings.vault.folderNotes')}
          </div>
          <p style={{ color: 'var(--text-muted)' }}>{t('settings.vault.folderNotesHint')}</p>
        </div>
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
    </div>
  );
}
