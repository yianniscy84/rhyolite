import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Eye, FileText, Layers, Monitor, Moon, Palette, RotateCcw, Sun, SunMoon } from 'lucide-react';
import {
  THEME_PALETTES,
  THEME_SURFACES,
  resolveTheme,
  type RhyoliteSettings,
  type ThemePreference,
} from '../../utils/settings';
import {
  DEFAULT_CUSTOM_ACCENT_COLOR,
  DEFAULT_CUSTOM_SURFACE_COLOR,
  deriveAccentVars,
  deriveSurfaceVars,
  isValidHex,
} from '../../utils/themeColors';
import { SettingsSection } from './SettingsSection';

interface AppearanceTabProps {
  settings: RhyoliteSettings;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
}

export function AppearanceTab({ settings, onUpdate }: AppearanceTabProps) {
  const { t } = useTranslation();
  const isDark = resolveTheme(settings.theme) === 'dark';
  const activePalette =
    THEME_PALETTES.find((p) => p.id === settings.palette) ?? THEME_PALETTES[0];
  const currentAccent =
    settings.palette === 'custom'
      ? settings.customAccentColor
      : isDark
        ? activePalette.darkSwatch
        : activePalette.lightSwatch;

  const [surfaceHexInput, setSurfaceHexInput] = useState(settings.customSurfaceColor);
  const [accentHexInput, setAccentHexInput] = useState(settings.customAccentColor);

  useEffect(() => {
    setSurfaceHexInput(settings.customSurfaceColor);
  }, [settings.customSurfaceColor]);

  useEffect(() => {
    setAccentHexInput(settings.customAccentColor);
  }, [settings.customAccentColor]);

  const themeOptions: Array<{ value: ThemePreference; label: string; Icon: typeof Moon }> = [
    { value: 'dark', label: t('settings.appearance.themeDark'), Icon: Moon },
    { value: 'light', label: t('settings.appearance.themeLight'), Icon: Sun },
    { value: 'system', label: t('settings.appearance.themeSystem'), Icon: Monitor },
  ];

  const handleSurfaceHexChange = (value: string) => {
    setSurfaceHexInput(value);
    if (isValidHex(value)) {
      onUpdate({ surface: 'custom', customSurfaceColor: value.toUpperCase() });
    }
  };

  const handleAccentHexChange = (value: string) => {
    setAccentHexInput(value);
    if (isValidHex(value)) {
      onUpdate({ palette: 'custom', customAccentColor: value.toUpperCase() });
    }
  };

  const customSurfacePreview = deriveSurfaceVars(settings.customSurfaceColor);
  const activeSurfacePreview =
    settings.surface === 'custom'
      ? {
          base: customSurfacePreview['--bg-base'],
          sidebar: customSurfacePreview['--bg-sidebar'],
          border: customSurfacePreview['--border'],
          text: customSurfacePreview['--text-primary'],
          muted: customSurfacePreview['--text-muted'],
        }
      : (() => {
          const found =
            THEME_SURFACES.find((s) => s.id === settings.surface) ?? THEME_SURFACES[0];
          const colors = isDark ? found.dark : found.light;
          return {
            base: colors.base,
            sidebar: colors.sidebar,
            border: colors.border,
            text: colors.line,
            muted: colors.muted,
          };
        })();

  const activeAccentVars = deriveAccentVars(currentAccent, isDark);

  return (
    <div className="min-w-0 space-y-4">
      <SettingsSection title={t('settings.appearance.theme')} Icon={SunMoon}>
        <div
          className="inline-flex rounded-lg border p-1"
          style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          {themeOptions.map(({ value, label, Icon }) => {
            const active = settings.theme === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => onUpdate({ theme: value })}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
                style={{
                  background: active ? 'var(--bg-base)' : undefined,
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  boxShadow: active ? '0 1px 2px rgba(0,0,0,0.12)' : undefined,
                }}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </SettingsSection>

      <SettingsSection title={t('settings.appearance.surface')} Icon={Layers}>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {THEME_SURFACES.map((s) => {
            const active = settings.surface === s.id;
            const colors = isDark ? s.dark : s.light;
            const surfaceLabel = t(`settings.appearance.surfaces.${s.id}`, s.label);
            return (
              <button
                key={s.id}
                type="button"
                aria-label={surfaceLabel}
                aria-pressed={active}
                onClick={() => onUpdate({ surface: s.id })}
                className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: active ? currentAccent : 'var(--border)',
                  boxShadow: active ? `0 0 0 1px ${currentAccent}` : undefined,
                }}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="flex h-6 w-8 shrink-0 overflow-hidden rounded border"
                    style={{ borderColor: colors.border }}
                  >
                    <span className="h-full w-3" style={{ background: colors.sidebar }} />
                    <span className="h-full flex-1" style={{ background: colors.base }} />
                  </span>
                  <span
                    className="truncate text-xs font-medium"
                    style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                  >
                    {surfaceLabel}
                  </span>
                </span>
                {active && <Check size={13} className="shrink-0" style={{ color: currentAccent }} />}
              </button>
            );
          })}

          <button
            type="button"
            aria-label={t('settings.appearance.surfaces.custom')}
            aria-pressed={settings.surface === 'custom'}
            onClick={() => onUpdate({ surface: 'custom' })}
            className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: settings.surface === 'custom' ? currentAccent : 'var(--border)',
              boxShadow: settings.surface === 'custom' ? `0 0 0 1px ${currentAccent}` : undefined,
            }}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="flex h-6 w-8 shrink-0 overflow-hidden rounded border"
                style={{ borderColor: customSurfacePreview['--border'] }}
              >
                <span
                  className="h-full w-3"
                  style={{ background: customSurfacePreview['--bg-sidebar'] }}
                />
                <span
                  className="h-full flex-1"
                  style={{ background: customSurfacePreview['--bg-base'] }}
                />
              </span>
              <span
                className="truncate text-xs font-medium"
                style={{
                  color:
                    settings.surface === 'custom'
                      ? 'var(--text-primary)'
                      : 'var(--text-secondary)',
                }}
              >
                {t('settings.appearance.surfaces.custom')}
              </span>
            </span>
            {settings.surface === 'custom' && (
              <Check size={13} className="shrink-0" style={{ color: currentAccent }} />
            )}
          </button>
        </div>

        {settings.surface === 'custom' && (
          <div
            className="mt-3 flex flex-wrap items-center gap-2.5 rounded-lg border p-2.5"
            style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <input
              type="color"
              aria-label={t('settings.appearance.customSurfaceHint')}
              value={settings.customSurfaceColor}
              onChange={(e) => handleSurfaceHexChange(e.target.value)}
              className="h-8 w-10 cursor-pointer rounded border bg-transparent p-0.5"
              style={{ borderColor: 'var(--border)' }}
            />
            <input
              type="text"
              value={surfaceHexInput}
              onChange={(e) => handleSurfaceHexChange(e.target.value)}
              maxLength={7}
              spellCheck={false}
              className="w-24 rounded-md border px-2 py-1 font-mono text-xs"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('settings.appearance.customSurfaceHint')}
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdate({ customSurfaceColor: DEFAULT_CUSTOM_SURFACE_COLOR, surface: 'default' })
              }
              className="ml-auto inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
            >
              <RotateCcw size={11} />
              <span>{t('settings.appearance.resetColor')}</span>
            </button>
          </div>
        )}
      </SettingsSection>

      <SettingsSection title={t('settings.appearance.accentColor')} Icon={Palette}>
        <div className="flex flex-wrap gap-2">
          {THEME_PALETTES.map((p) => {
            const active = settings.palette === p.id;
            const accent = isDark ? p.darkSwatch : p.lightSwatch;
            const paletteLabel = t(`settings.appearance.palettes.${p.id}`, p.label);
            return (
              <button
                key={p.id}
                type="button"
                aria-label={paletteLabel}
                aria-pressed={active}
                onClick={() => onUpdate({ palette: p.id })}
                className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all"
                style={{
                  background: active ? 'var(--bg-elevated)' : 'var(--bg-sidebar)',
                  borderColor: active ? accent : 'var(--border)',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <span className="h-3 w-3 rounded-full" style={{ background: accent }} />
                <span>{paletteLabel}</span>
                {active && <Check size={12} style={{ color: accent }} />}
              </button>
            );
          })}

          <button
            type="button"
            aria-label={t('settings.appearance.palettes.custom')}
            aria-pressed={settings.palette === 'custom'}
            onClick={() => onUpdate({ palette: 'custom' })}
            className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all"
            style={{
              background: settings.palette === 'custom' ? 'var(--bg-elevated)' : 'var(--bg-sidebar)',
              borderColor:
                settings.palette === 'custom' ? settings.customAccentColor : 'var(--border)',
              color:
                settings.palette === 'custom' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <span
              className="h-3 w-3 rounded-full border border-white/20"
              style={{ background: settings.customAccentColor }}
            />
            <span>{t('settings.appearance.palettes.custom')}</span>
            {settings.palette === 'custom' && (
              <Check size={12} style={{ color: settings.customAccentColor }} />
            )}
          </button>
        </div>

        {settings.palette === 'custom' && (
          <div
            className="mt-3 flex flex-wrap items-center gap-2.5 rounded-lg border p-2.5"
            style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <input
              type="color"
              aria-label={t('settings.appearance.customAccentHint')}
              value={settings.customAccentColor}
              onChange={(e) => handleAccentHexChange(e.target.value)}
              className="h-8 w-10 cursor-pointer rounded border bg-transparent p-0.5"
              style={{ borderColor: 'var(--border)' }}
            />
            <input
              type="text"
              value={accentHexInput}
              onChange={(e) => handleAccentHexChange(e.target.value)}
              maxLength={7}
              spellCheck={false}
              className="w-24 rounded-md border px-2 py-1 font-mono text-xs"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('settings.appearance.customAccentHint')}
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdate({ customAccentColor: DEFAULT_CUSTOM_ACCENT_COLOR, palette: 'indigo' })
              }
              className="ml-auto inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
            >
              <RotateCcw size={11} />
              <span>{t('settings.appearance.resetColor')}</span>
            </button>
          </div>
        )}
      </SettingsSection>

      <SettingsSection title={t('settings.appearance.preview')} Icon={Eye}>
        <div
          className="flex min-h-[124px] overflow-hidden rounded-xl border"
          style={{
            background: activeSurfacePreview.base,
            borderColor: activeSurfacePreview.border,
          }}
        >
          <div
            className="flex w-36 shrink-0 flex-col gap-1 border-r p-2.5"
            style={{
              background: activeSurfacePreview.sidebar,
              borderColor: activeSurfacePreview.border,
            }}
          >
            <div
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium"
              style={{
                background: activeAccentVars['--bg-active'],
                color: currentAccent,
              }}
            >
              <FileText size={11} />
              <span className="truncate">{t('settings.appearance.previewNoteTitle')}</span>
            </div>
            <div
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px]"
              style={{ color: activeSurfacePreview.muted }}
            >
              <FileText size={11} />
              <span className="truncate">Ideas</span>
            </div>
            <div
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px]"
              style={{ color: activeSurfacePreview.muted }}
            >
              <FileText size={11} />
              <span className="truncate">Tasks</span>
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
            <div className="space-y-1.5">
              <div
                className="text-sm font-semibold"
                style={{ color: activeSurfacePreview.text }}
              >
                {t('settings.appearance.previewNoteTitle')}
              </div>
              <p
                className="text-xs leading-relaxed"
                style={{ color: activeSurfacePreview.muted }}
              >
                {t('settings.appearance.previewNoteBody')}{' '}
                <span className="font-medium underline" style={{ color: currentAccent }}>
                  [[Workspace]]
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium"
                style={{
                  background: activeAccentVars['--bg-active'],
                  color: currentAccent,
                }}
              >
                #theme
              </span>
              <span
                className="ml-auto inline-flex items-center rounded-md px-2.5 py-1 text-[11px] font-semibold text-white"
                style={{ background: currentAccent }}
              >
                {t('settings.appearance.previewButton')}
              </span>
            </div>
          </div>
        </div>
      </SettingsSection>
    </div>
  );
}
