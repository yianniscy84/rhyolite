import { useTranslation } from 'react-i18next';
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import {
  THEME_PALETTES,
  THEME_SURFACES,
  resolveTheme,
  type RhyoliteSettings,
  type ThemePreference,
} from '../../utils/settings';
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
  const currentAccent = isDark ? activePalette.darkSwatch : activePalette.lightSwatch;

  const themeOptions: Array<{ value: ThemePreference; label: string; Icon: typeof Moon }> = [
    { value: 'dark', label: t('settings.appearance.themeDark'), Icon: Moon },
    { value: 'light', label: t('settings.appearance.themeLight'), Icon: Sun },
    { value: 'system', label: t('settings.appearance.themeSystem'), Icon: Monitor },
  ];

  return (
    <div className="min-w-0 space-y-4">
      <SettingsSection title={t('settings.appearance.theme')} Icon={Palette}>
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

        <div className="pt-1 text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          {t('settings.appearance.surface')}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                className="group flex flex-col gap-2 rounded-lg border p-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: active ? currentAccent : 'var(--border)',
                  boxShadow: active ? `0 0 0 1px ${currentAccent}` : undefined,
                }}
              >
                <div
                  className="flex h-16 w-full gap-1.5 overflow-hidden rounded-lg border p-1.5"
                  style={{ background: colors.base, borderColor: colors.border }}
                >
                  <div
                    className="h-full w-4 shrink-0 rounded-md"
                    style={{ background: colors.sidebar, border: `1px solid ${colors.border}` }}
                  />
                  <div
                    className="flex flex-1 flex-col justify-between rounded-md p-1.5"
                    style={{ background: colors.sidebar, border: `1px solid ${colors.border}` }}
                  >
                    <div className="space-y-1">
                      <div className="h-1.5 w-3/4 rounded-full" style={{ background: colors.line }} />
                      <div
                        className="h-1 w-1/2 rounded-full opacity-70"
                        style={{ background: colors.muted }}
                      />
                    </div>
                    <div className="h-2 w-7 rounded-full" style={{ background: currentAccent }} />
                  </div>
                </div>
                <div className="flex items-center justify-between px-0.5">
                  <span
                    className="text-xs font-medium"
                    style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                  >
                    {surfaceLabel}
                  </span>
                  {active && <Check size={13} style={{ color: currentAccent }} />}
                </div>
              </button>
            );
          })}
        </div>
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
        </div>
      </SettingsSection>
    </div>
  );
}
