import { useTranslation } from 'react-i18next';
import { Globe, LayoutTemplate } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../../i18n';
import type { RhyoliteSettings } from '../../utils/settings';
import { Field, SwitchRow } from '../ui/field';
import { Select } from '../ui/select';
import { SettingsSection } from './SettingsSection';

interface LayoutTabProps {
  settings: RhyoliteSettings;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
}

export function LayoutTab({ settings, onUpdate }: LayoutTabProps) {
  const { t } = useTranslation();

  return (
    <div className="min-w-0 space-y-4">
      <SettingsSection title={t('settings.sections.language')} Icon={Globe}>
        <Field
          htmlFor="settings-language"
          label={t('settings.appearance.language')}
          hint={t('settings.appearance.languageHint')}
        >
          <Select
            id="settings-language"
            value={settings.language}
            onChange={(e) => onUpdate({ language: e.target.value })}
            style={{ background: 'var(--bg-sidebar)' }}
          >
            <option value="system">{t('settings.appearance.languageSystem')}</option>
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </Select>
        </Field>
      </SettingsSection>

      <SettingsSection title={t('settings.sections.layoutReading')} Icon={LayoutTemplate}>
        <div>
          <div className="mb-2 font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('settings.editor.fontSize')}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[
              [13.5, t('settings.appearance.fontSizeCompact')],
              [14.5, t('settings.appearance.fontSizeDefault')],
              [16, t('settings.appearance.fontSizeLarge')],
              [17.5, t('settings.appearance.fontSizeXL')],
            ].map(([size, label]) => {
              const active = settings.editorFontSize === size;
              return (
                <button
                  key={String(size)}
                  type="button"
                  onClick={() => onUpdate({ editorFontSize: Number(size) })}
                  className="rounded-lg border py-2 text-center transition-colors"
                  style={{
                    background: active ? 'var(--accent-surface)' : 'var(--bg-sidebar)',
                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                    color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                  }}
                >
                  <div className="font-medium">{label}</div>
                  <div className="text-[10px] opacity-70">{size}px</div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-2 font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('settings.appearance.columnWidth')}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              ['780px', t('settings.appearance.widthReadable')],
              ['1020px', t('settings.appearance.widthWide')],
              ['100%', t('settings.appearance.widthFull')],
            ].map(([w, label]) => {
              const active = settings.contentMaxWidth === w;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => onUpdate({ contentMaxWidth: w })}
                  className="rounded-lg border py-2 text-xs font-medium transition-colors"
                  style={{
                    background: active ? 'var(--accent-surface)' : 'var(--bg-sidebar)',
                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                    color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {t('settings.editor.defaultViewMode')}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('settings.editor.defaultViewModeHint')}
            </div>
          </div>
          <Select
            aria-label={t('settings.editor.defaultViewMode')}
            className="w-auto"
            value={settings.defaultViewMode}
            onChange={(e) =>
              onUpdate({
                defaultViewMode: e.target.value as RhyoliteSettings['defaultViewMode'],
              })
            }
            style={{ background: 'var(--bg-sidebar)' }}
          >
            <option value="edit">{t('header.edit')}</option>
            <option value="split">{t('header.split')}</option>
            <option value="preview">{t('header.preview')}</option>
          </Select>
        </div>

        <SwitchRow
          label={t('settings.appearance.showStatusBar')}
          description={t('settings.appearance.showStatusBarHint')}
          checked={settings.showStatusBar}
          onCheckedChange={(checked) => onUpdate({ showStatusBar: checked })}
        />
      </SettingsSection>
    </div>
  );
}
