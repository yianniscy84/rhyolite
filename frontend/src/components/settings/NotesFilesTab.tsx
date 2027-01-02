import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar, FileText, FolderOpen, Paperclip } from 'lucide-react';
import type { TemplateItem } from '../../types';
import {
  DEFAULT_SETTINGS,
  type DailyDateFormat,
  type RhyoliteSettings,
} from '../../utils/settings';
import { Field, SwitchRow } from '../ui/field';
import { Input } from '../ui/input';
import { Select } from '../ui/select';
import { SettingsSection } from './SettingsSection';
import { VaultFolderPickerModal } from './VaultFolderPickerModal';

type FolderTarget = 'dailyFolder' | 'templatesFolder' | 'attachmentsFolder' | 'quickCaptureTarget';

interface NotesFilesTabProps {
  settings: RhyoliteSettings;
  templates: TemplateItem[];
  readOnly: boolean;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
}

export function NotesFilesTab({
  settings,
  templates,
  readOnly,
  onUpdate,
}: NotesFilesTabProps) {
  const { t } = useTranslation();
  const [pickerTarget, setPickerTarget] = useState<FolderTarget | null>(null);

  const pickerTitle =
    pickerTarget === 'dailyFolder'
      ? t('settings.vault.dailyFolder')
      : pickerTarget === 'templatesFolder'
        ? t('settings.vault.templatesFolder')
        : pickerTarget === 'attachmentsFolder'
          ? t('settings.vault.attachmentsFolder')
          : pickerTarget === 'quickCaptureTarget'
            ? t('settings.vault.quickCaptureTarget')
            : '';

  const renderBrowseButton = (target: FolderTarget, label: string) => (
    <button
      type="button"
      disabled={readOnly}
      onClick={() => setPickerTarget(target)}
      title={t('settings.vault.browseFolder')}
      aria-label={`${t('settings.vault.browseFolder')}: ${label}`}
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
      style={{
        background: 'var(--bg-sidebar)',
        borderColor: 'var(--border)',
        color: 'var(--text-secondary)',
      }}
    >
      <FolderOpen size={13} />
      <span className="hidden sm:inline">{t('settings.vault.browseFolder')}</span>
    </button>
  );

  return (
    <div className="space-y-4">
      <SettingsSection title={t('settings.sections.dailyNotes')} Icon={Calendar}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field htmlFor="settings-daily-folder" label={t('settings.vault.dailyFolder')}>
            <div className="flex items-center gap-2">
              <Input
                id="settings-daily-folder"
                type="text"
                disabled={readOnly}
                value={settings.dailyFolder}
                onChange={(e) => onUpdate({ dailyFolder: e.target.value })}
                placeholder={DEFAULT_SETTINGS.dailyFolder}
                style={{ background: 'var(--bg-sidebar)' }}
              />
              {renderBrowseButton('dailyFolder', t('settings.vault.dailyFolder'))}
            </div>
          </Field>

          <Field htmlFor="settings-daily-date-format" label={t('settings.vault.dailyDateFormat')}>
            <Select
              id="settings-daily-date-format"
              disabled={readOnly}
              value={settings.dailyDateFormat}
              onChange={(e) => onUpdate({ dailyDateFormat: e.target.value as DailyDateFormat })}
              style={{ background: 'var(--bg-sidebar)' }}
            >
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              <option value="YYYY/MM/YYYY-MM-DD">YYYY/MM/YYYY-MM-DD</option>
            </Select>
          </Field>
        </div>

        <Field htmlFor="settings-daily-template" label={t('settings.vault.dailyTemplate')}>
          <Select
            id="settings-daily-template"
            disabled={readOnly}
            value={settings.dailyTemplate}
            onChange={(e) => onUpdate({ dailyTemplate: e.target.value })}
            style={{ background: 'var(--bg-sidebar)' }}
          >
            <option value="">{t('settings.vault.dailyTemplateNone')}</option>
            {templates.map((tpl) => (
              <option key={tpl.path} value={tpl.path}>
                {tpl.title}
              </option>
            ))}
          </Select>
        </Field>
      </SettingsSection>

      <SettingsSection title={t('settings.sections.templates')} Icon={FileText}>
        <Field htmlFor="settings-templates-folder" label={t('settings.vault.templatesFolder')}>
          <div className="flex items-center gap-2">
            <Input
              id="settings-templates-folder"
              type="text"
              disabled={readOnly}
              value={settings.templatesFolder}
              onChange={(e) => onUpdate({ templatesFolder: e.target.value })}
              placeholder={DEFAULT_SETTINGS.templatesFolder}
              style={{ background: 'var(--bg-sidebar)' }}
            />
            {renderBrowseButton('templatesFolder', t('settings.vault.templatesFolder'))}
          </div>
        </Field>
      </SettingsSection>

      <SettingsSection title={t('settings.sections.attachments')} Icon={Paperclip}>
        <Field htmlFor="settings-attachments-folder" label={t('settings.vault.attachmentsFolder')}>
          <div className="flex items-center gap-2">
            <Input
              id="settings-attachments-folder"
              type="text"
              disabled={readOnly}
              value={settings.attachmentsFolder}
              onChange={(e) => onUpdate({ attachmentsFolder: e.target.value })}
              placeholder={DEFAULT_SETTINGS.attachmentsFolder}
              style={{ background: 'var(--bg-sidebar)' }}
            />
            {renderBrowseButton('attachmentsFolder', t('settings.vault.attachmentsFolder'))}
          </div>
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
        <SwitchRow
          label={t('settings.vault.compressPastedImages')}
          description={t('settings.vault.compressPastedImagesHint')}
          checked={settings.compressPastedImages}
          disabled={readOnly}
          onCheckedChange={(checked) => onUpdate({ compressPastedImages: checked })}
        />
        <Field htmlFor="settings-quick-capture-target" label={t('settings.vault.quickCaptureTarget')}>
          <div className="flex items-center gap-2">
            <Input
              id="settings-quick-capture-target"
              type="text"
              disabled={readOnly}
              value={settings.quickCaptureTarget}
              onChange={(e) => onUpdate({ quickCaptureTarget: e.target.value })}
              placeholder={t('settings.vault.quickCaptureTargetPlaceholder')}
              style={{ background: 'var(--bg-sidebar)' }}
            />
            {renderBrowseButton('quickCaptureTarget', t('settings.vault.quickCaptureTarget'))}
          </div>
        </Field>
      </SettingsSection>

      <VaultFolderPickerModal
        open={pickerTarget !== null}
        title={pickerTitle}
        allowRoot={pickerTarget === 'quickCaptureTarget'}
        currentPath={
          pickerTarget === 'quickCaptureTarget'
            ? settings.quickCaptureTarget.includes('/')
              ? settings.quickCaptureTarget.slice(0, settings.quickCaptureTarget.lastIndexOf('/'))
              : ''
            : pickerTarget
              ? settings[pickerTarget]
              : ''
        }
        onClose={() => setPickerTarget(null)}
        onSelect={(folder) => {
          if (!pickerTarget) return;
          if (pickerTarget === 'quickCaptureTarget') {
            const existing = settings.quickCaptureTarget.trim();
            const filename = existing.includes('/')
              ? existing.slice(existing.lastIndexOf('/') + 1)
              : existing || 'Inbox.md';
            onUpdate({ quickCaptureTarget: folder ? `${folder}/${filename}` : filename });
            return;
          }
          onUpdate({ [pickerTarget]: folder });
        }}
      />
    </div>
  );
}
