import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Archive,
  FolderCog,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  PenLine,
  RotateCcw,
  Shield,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../i18n';
import type { AuthRole, AuthStatus } from '../types';
import {
  APP_VERSION,
  THEME_PALETTES,
  resolveTheme,
  type RhyoliteSettings,
  type ThemePreference,
} from '../utils/settings';
import { BackupTab } from './settings/BackupTab';
import { MaintenanceTab } from './settings/MaintenanceTab';
import { SecurityTab } from './settings/SecurityTab';
import { VaultTab } from './settings/VaultTab';
import { Button } from './ui/button';
import { Field, SwitchRow } from './ui/field';
import { Input } from './ui/input';
import { Select } from './ui/select';

type SettingsTab = 'appearance' | 'editor' | 'vault' | 'backup' | 'maintenance' | 'security' | 'shortcuts';

interface SettingsModalProps {
  open: boolean;
  settings: RhyoliteSettings;
  noteCount: number;
  authUser: string | null;
  authRole: AuthRole | null;
  authEnabled: boolean;
  allowRegistration: boolean;
  readOnly: boolean;
  reindexing: boolean;
  onClose: () => void;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
  onReset: () => void;
  onReindex: () => void;
  onAuthChange: (status: AuthStatus) => void;
  onOpenNote?: (path: string) => void;
}

const SHORTCUTS: Array<{ keys: string; descKey: string }> = [
  { keys: 'Ctrl+K', descKey: 'shortcuts.quickSwitcher' },
  { keys: 'Ctrl+S', descKey: 'shortcuts.saveNote' },
  { keys: 'Ctrl+B', descKey: 'shortcuts.bold' },
  { keys: 'Ctrl+I', descKey: 'shortcuts.italic' },
  { keys: 'Ctrl+,', descKey: 'shortcuts.settings' },
  { keys: 'Ctrl+\\', descKey: 'shortcuts.focusMode' },
  { keys: 'Esc', descKey: 'shortcuts.closeModal' },
];

export function SettingsModal({
  open,
  settings,
  noteCount,
  authUser,
  authRole,
  authEnabled,
  allowRegistration,
  readOnly,
  reindexing,
  onClose,
  onUpdate,
  onReset,
  onReindex,
  onAuthChange,
  onOpenNote,
}: SettingsModalProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<SettingsTab>('appearance');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const tabs: Array<{ id: SettingsTab; label: string; Icon: typeof Palette }> = [
    { id: 'appearance', label: t('settings.tabs.appearance'), Icon: Palette },
    { id: 'editor', label: t('settings.tabs.editor'), Icon: PenLine },
    { id: 'vault', label: t('settings.tabs.vault'), Icon: FolderCog },
    { id: 'backup', label: t('settings.tabs.backup'), Icon: Archive },
    { id: 'maintenance', label: t('settings.tabs.maintenance'), Icon: Wrench },
    { id: 'security', label: t('settings.tabs.security'), Icon: Shield },
    { id: 'shortcuts', label: t('settings.tabs.shortcuts'), Icon: Keyboard },
  ];

  const themeOptions: Array<{ value: ThemePreference; label: string; Icon: typeof Sun }> = [
    { value: 'dark', label: t('settings.appearance.themeDark'), Icon: Moon },
    { value: 'light', label: t('settings.appearance.themeLight'), Icon: Sun },
    { value: 'system', label: t('settings.appearance.themeSystem'), Icon: Monitor },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('settings.title')}
        className="flex h-[min(84vh,640px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-2xl"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h2 className="text-sm font-semibold tracking-tight">{t('settings.title')}</h2>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {readOnly ? t('settings.readOnlyHint') : t('settings.syncedHint')}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('settings.close')}
            onClick={onClose}
            className="rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav
            className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 sm:w-44 sm:flex-col sm:border-b-0 sm:border-r sm:p-3"
            style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
          >
            {tabs.map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className="flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors"
                  style={{
                    background: active ? 'var(--accent-surface)' : undefined,
                    color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                  }}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <div className="space-y-5 text-xs">
            {tab === 'appearance' && (
              <fieldset disabled={readOnly} className="min-w-0 space-y-6 disabled:opacity-60">
                <Field
                  htmlFor="settings-display-name"
                  label={t('settings.appearance.displayName')}
                  hint={t('settings.appearance.displayNameHint')}
                >
                  <Input
                    id="settings-display-name"
                    type="text"
                    maxLength={48}
                    value={settings.displayName}
                    onChange={(e) => onUpdate({ displayName: e.target.value })}
                    placeholder={authUser ?? 'Local Vault'}
                  />
                </Field>

                <Field
                  htmlFor="settings-language"
                  label={t('settings.appearance.language')}
                  hint={t('settings.appearance.languageHint')}
                >
                  <Select
                    id="settings-language"
                    value={settings.language}
                    onChange={(e) => onUpdate({ language: e.target.value })}
                  >
                    <option value="system">{t('settings.appearance.languageSystem')}</option>
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </Select>
                </Field>

                <div>
                  <div className="mb-2 font-medium" style={{ color: 'var(--text-primary)' }}>
                    {t('settings.appearance.theme')}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {themeOptions.map(({ value, label, Icon }) => {
                      const active = settings.theme === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => onUpdate({ theme: value })}
                          className="flex items-center justify-center gap-2 rounded-lg border py-2.5 text-xs font-medium transition-colors"
                          style={{
                            background: active ? 'var(--accent-surface)' : 'var(--bg-base)',
                            borderColor: active ? 'var(--accent)' : 'var(--border)',
                            color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                          }}
                        >
                          <Icon size={14} />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 font-medium" style={{ color: 'var(--text-primary)' }}>
                    {t('settings.appearance.palette')}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {THEME_PALETTES.map((p) => {
                      const active = settings.palette === p.id;
                      const swatch = resolveTheme(settings.theme) === 'dark' ? p.darkSwatch : p.lightSwatch;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onUpdate({ palette: p.id })}
                          className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors"
                          style={{
                            background: active ? 'var(--accent-surface)' : 'var(--bg-base)',
                            borderColor: active ? 'var(--accent)' : 'var(--border)',
                            color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                          }}
                        >
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                            style={{ background: swatch }}
                          />
                          <span>{p.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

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
                            background: active ? 'var(--accent-surface)' : 'var(--bg-base)',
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
                            background: active ? 'var(--accent-surface)' : 'var(--bg-base)',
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
              </fieldset>
            )}

            {tab === 'editor' && (
              <fieldset disabled={readOnly} className="min-w-0 space-y-5 disabled:opacity-60">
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
                  >
                    <option value="edit">{t('header.edit')}</option>
                    <option value="split">{t('header.split')}</option>
                    <option value="preview">{t('header.preview')}</option>
                  </Select>
                </div>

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

                <SwitchRow
                  label={t('settings.editor.spellcheck')}
                  description={t('settings.editor.spellcheckHint')}
                  checked={settings.spellcheck}
                  disabled={readOnly}
                  onCheckedChange={(checked) => onUpdate({ spellcheck: checked })}
                />
              </fieldset>
            )}

            {tab === 'vault' && (
              <VaultTab
                settings={settings}
                noteCount={noteCount}
                authUser={authUser}
                readOnly={readOnly}
                reindexing={reindexing}
                onUpdate={onUpdate}
                onReindex={onReindex}
              />
            )}

            {tab === 'backup' && <BackupTab readOnly={readOnly} onReindex={onReindex} />}

            {tab === 'maintenance' && (
              <MaintenanceTab
                readOnly={readOnly}
                onReindex={onReindex}
                onOpenBackup={() => setTab('backup')}
                onOpenNote={
                  onOpenNote
                    ? (path) => {
                        onClose();
                        onOpenNote(path);
                      }
                    : undefined
                }
              />
            )}

            {tab === 'security' && (
              <SecurityTab
                authUser={authUser}
                authRole={authRole}
                authEnabled={authEnabled}
                allowRegistration={allowRegistration}
                readOnly={readOnly}
                onAuthChange={onAuthChange}
              />
            )}

            {tab === 'shortcuts' && (
              <div className="space-y-2">
                {SHORTCUTS.map((s) => (
                  <div
                    key={s.keys}
                    className="flex items-center justify-between rounded-lg border px-3 py-2.5"
                    style={{
                      background: 'var(--bg-base)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{t(s.descKey)}</span>
                    <kbd
                      className="rounded-md border px-2 py-0.5 text-[11px] font-medium"
                      style={{
                        background: 'var(--bg-sidebar)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {s.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex shrink-0 items-center justify-between border-t px-5 py-3"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-base)' }}
        >
          <div className="flex items-center gap-3">
            <Button variant="ghost" disabled={readOnly} onClick={onReset}>
              <RotateCcw size={12} /> {t('common.resetDefaults')}
            </Button>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Rhyolite v{APP_VERSION}
            </span>
          </div>
          <Button variant="primary" onClick={onClose}>
            {t('common.done')}
          </Button>
        </div>
      </div>
    </div>
  );
}
