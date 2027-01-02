import { useTranslation } from 'react-i18next';
import { Save, SlidersHorizontal, Type } from 'lucide-react';
import type {
  EditorFontFamily,
  EditorLineHeight,
  RhyoliteSettings,
} from '../../utils/settings';
import { SwitchRow } from '../ui/field';
import { Select } from '../ui/select';
import { SettingsSection } from './SettingsSection';

interface EditorTabProps {
  settings: RhyoliteSettings;
  readOnly: boolean;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
}

export function EditorTab({ settings, readOnly, onUpdate }: EditorTabProps) {
  const { t } = useTranslation();

  return (
    <div className="min-w-0 space-y-4">
      <SettingsSection title={t('settings.sections.viewSaving')} Icon={Save}>
        <fieldset disabled={readOnly} className="min-w-0 space-y-3 disabled:opacity-60">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('settings.editor.autoSave')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('settings.editor.autoSaveHint')}
              </div>
            </div>
            <Select
              aria-label={t('settings.editor.autoSave')}
              className="w-auto"
              value={settings.autoSaveMs}
              onChange={(e) => onUpdate({ autoSaveMs: Number(e.target.value) })}
              style={{ background: 'var(--bg-sidebar)' }}
            >
              <option value={0}>{t('settings.editor.autoSaveManual')}</option>
              <option value={400}>{t('settings.editor.autoSaveFast')}</option>
              <option value={650}>{t('settings.editor.autoSaveNormal')}</option>
              <option value={1500}>{t('settings.editor.autoSaveSlow')}</option>
            </Select>
          </div>

          <SwitchRow
            label={t('settings.editor.livePreview')}
            description={t('settings.editor.livePreviewHint')}
            checked={settings.livePreview}
            disabled={readOnly}
            onCheckedChange={(checked) => onUpdate({ livePreview: checked })}
          />
        </fieldset>
      </SettingsSection>

      <fieldset disabled={readOnly} className="min-w-0 space-y-4 disabled:opacity-60">
        <SettingsSection title={t('settings.sections.typography')} Icon={Type}>
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('settings.editor.fontFamily')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('settings.editor.fontFamilyHint')}
              </div>
            </div>
            <Select
              aria-label={t('settings.editor.fontFamily')}
              className="w-auto"
              value={settings.editorFontFamily}
              onChange={(e) =>
                onUpdate({ editorFontFamily: e.target.value as EditorFontFamily })
              }
              style={{ background: 'var(--bg-sidebar)' }}
            >
              <option value="sans">{t('settings.editor.fontSans')}</option>
              <option value="serif">{t('settings.editor.fontSerif')}</option>
              <option value="mono">{t('settings.editor.fontMono')}</option>
            </Select>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('settings.editor.lineHeight')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('settings.editor.lineHeightHint')}
              </div>
            </div>
            <Select
              aria-label={t('settings.editor.lineHeight')}
              className="w-auto"
              value={settings.lineHeight}
              onChange={(e) => onUpdate({ lineHeight: e.target.value as EditorLineHeight })}
              style={{ background: 'var(--bg-sidebar)' }}
            >
              <option value="compact">{t('settings.editor.lineCompact')}</option>
              <option value="normal">{t('settings.editor.lineNormal')}</option>
              <option value="relaxed">{t('settings.editor.lineRelaxed')}</option>
            </Select>
          </div>
        </SettingsSection>

        <SettingsSection title={t('settings.sections.formattingInput')} Icon={SlidersHorizontal}>
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('settings.editor.tabSize')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('settings.editor.tabSizeHint')}
              </div>
            </div>
            <Select
              aria-label={t('settings.editor.tabSize')}
              className="w-auto"
              value={settings.tabSize}
              onChange={(e) => onUpdate({ tabSize: Number(e.target.value) === 4 ? 4 : 2 })}
              style={{ background: 'var(--bg-sidebar)' }}
            >
              <option value={2}>{t('settings.editor.spaces', { count: 2 })}</option>
              <option value={4}>{t('settings.editor.spaces', { count: 4 })}</option>
            </Select>
          </div>

          <SwitchRow
            label={t('settings.editor.tableAutoFormat')}
            description={t('settings.editor.tableAutoFormatHint')}
            checked={settings.tableAutoFormat}
            disabled={readOnly}
            onCheckedChange={(checked) => onUpdate({ tableAutoFormat: checked })}
          />

          <SwitchRow
            label={t('settings.editor.outlineReorder')}
            description={t('settings.editor.outlineReorderHint')}
            checked={settings.outlineReorderEnabled}
            disabled={readOnly}
            onCheckedChange={(checked) => onUpdate({ outlineReorderEnabled: checked })}
          />

          <SwitchRow
            label={t('settings.editor.typewriterMode')}
            description={t('settings.editor.typewriterModeHint')}
            checked={settings.typewriterMode}
            disabled={readOnly}
            onCheckedChange={(checked) => onUpdate({ typewriterMode: checked })}
          />

          <SwitchRow
            label={t('settings.editor.lineNumbers')}
            description={t('settings.editor.lineNumbersHint')}
            checked={settings.lineNumbers}
            disabled={readOnly}
            onCheckedChange={(checked) => onUpdate({ lineNumbers: checked })}
          />

          <SwitchRow
            label={t('settings.editor.spellcheck')}
            description={t('settings.editor.spellcheckHint')}
            checked={settings.spellcheck}
            disabled={readOnly}
            onCheckedChange={(checked) => onUpdate({ spellcheck: checked })}
          />
        </SettingsSection>
      </fieldset>
    </div>
  );
}
