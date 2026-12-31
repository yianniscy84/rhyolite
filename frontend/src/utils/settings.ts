import type { ViewMode } from '../types';

export const APP_VERSION = '0.3.9';

export type ThemePreference = 'dark' | 'light' | 'system';
export type ThemePalette = 'indigo' | 'emerald' | 'sky' | 'violet' | 'rose' | 'amber';

export interface PaletteOption {
  id: ThemePalette;
  label: string;
  lightSwatch: string;
  darkSwatch: string;
}

export const THEME_PALETTES: PaletteOption[] = [
  { id: 'indigo', label: 'Indigo', lightSwatch: '#6366F1', darkSwatch: '#818CF8' },
  { id: 'emerald', label: 'Emerald', lightSwatch: '#059669', darkSwatch: '#34D399' },
  { id: 'sky', label: 'Sky', lightSwatch: '#0284C7', darkSwatch: '#38BDF8' },
  { id: 'violet', label: 'Violet', lightSwatch: '#7C3AED', darkSwatch: '#A78BFA' },
  { id: 'rose', label: 'Rose', lightSwatch: '#E11D48', darkSwatch: '#FB7185' },
  { id: 'amber', label: 'Amber', lightSwatch: '#D97706', darkSwatch: '#FBBF24' },
];

const VALID_PALETTES = new Set<ThemePalette>(THEME_PALETTES.map((p) => p.id));

export interface RhyoliteSettings {
  theme: ThemePreference;
  palette: ThemePalette;
  language: string;
  displayName: string;
  editorFontSize: number;
  contentMaxWidth: string;
  defaultViewMode: ViewMode;
  livePreview: boolean;
  autoSaveMs: number;
  spellcheck: boolean;
  dailyFolder: string;
  attachmentsFolder: string;
  hideAttachmentsFolder: boolean;
  ignoredFolders: string[];
  vaultNickname: string;
  leftWidth: number;
  rightWidth: number;
}

export const SETTINGS_CACHE_KEY = 'rhyolite_settings';

export const DEFAULT_SETTINGS: RhyoliteSettings = {
  theme: 'dark',
  palette: 'indigo',
  language: 'system',
  displayName: '',
  editorFontSize: 14.5,
  contentMaxWidth: '780px',
  defaultViewMode: 'split',
  livePreview: true,
  autoSaveMs: 650,
  spellcheck: false,
  dailyFolder: 'Daily',
  attachmentsFolder: 'Attachments',
  hideAttachmentsFolder: false,
  ignoredFolders: [],
  vaultNickname: '',
  leftWidth: 240,
  rightWidth: 288,
};

export function normalizeIgnoredFolders(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!cleaned || cleaned.length > 200) continue;
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length === 0 || parts.some((p) => p === '.' || p === '..')) continue;
    const normalized = parts.join('/');
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
    if (result.length >= 100) break;
  }
  return result;
}

export function mergeSettings(raw: Partial<Record<string, unknown>> | null | undefined): RhyoliteSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const theme =
    raw.theme === 'light' || raw.theme === 'dark' || raw.theme === 'system'
      ? raw.theme
      : DEFAULT_SETTINGS.theme;
  const palette: ThemePalette =
    typeof raw.palette === 'string' && VALID_PALETTES.has(raw.palette as ThemePalette)
      ? (raw.palette as ThemePalette)
      : DEFAULT_SETTINGS.palette;
  const viewMode =
    raw.defaultViewMode === 'edit' ||
    raw.defaultViewMode === 'split' ||
    raw.defaultViewMode === 'preview'
      ? raw.defaultViewMode
      : DEFAULT_SETTINGS.defaultViewMode;
  const language =
    typeof raw.language === 'string' && raw.language.trim()
      ? raw.language.trim().toLowerCase().slice(0, 12)
      : DEFAULT_SETTINGS.language;
  const displayName =
    typeof raw.displayName === 'string' ? raw.displayName.slice(0, 48) : DEFAULT_SETTINGS.displayName;
  const fontSize =
    typeof raw.editorFontSize === 'number' && raw.editorFontSize >= 12 && raw.editorFontSize <= 22
      ? raw.editorFontSize
      : DEFAULT_SETTINGS.editorFontSize;
  const maxWidth =
    typeof raw.contentMaxWidth === 'string' && raw.contentMaxWidth.trim()
      ? raw.contentMaxWidth
      : DEFAULT_SETTINGS.contentMaxWidth;
  const autoSaveMs =
    typeof raw.autoSaveMs === 'number' && raw.autoSaveMs >= 0 && raw.autoSaveMs <= 10000
      ? raw.autoSaveMs
      : DEFAULT_SETTINGS.autoSaveMs;
  const dailyFolder =
    typeof raw.dailyFolder === 'string' && raw.dailyFolder.trim()
      ? raw.dailyFolder.trim().replace(/^\/+|\/+$/g, '')
      : DEFAULT_SETTINGS.dailyFolder;
  const attachmentsFolder =
    typeof raw.attachmentsFolder === 'string' && raw.attachmentsFolder.trim()
      ? raw.attachmentsFolder.trim().replace(/^\/+|\/+$/g, '')
      : DEFAULT_SETTINGS.attachmentsFolder;

  const leftWidth =
    typeof raw.leftWidth === 'number' && raw.leftWidth >= 190 && raw.leftWidth <= 420
      ? raw.leftWidth
      : DEFAULT_SETTINGS.leftWidth;
  const rightWidth =
    typeof raw.rightWidth === 'number' && raw.rightWidth >= 220 && raw.rightWidth <= 460
      ? raw.rightWidth
      : DEFAULT_SETTINGS.rightWidth;

  return {
    theme,
    palette,
    language,
    displayName,
    editorFontSize: fontSize,
    contentMaxWidth: maxWidth,
    defaultViewMode: viewMode,
    livePreview: typeof raw.livePreview === 'boolean' ? raw.livePreview : DEFAULT_SETTINGS.livePreview,
    autoSaveMs,
    spellcheck: typeof raw.spellcheck === 'boolean' ? raw.spellcheck : DEFAULT_SETTINGS.spellcheck,
    dailyFolder,
    attachmentsFolder,
    hideAttachmentsFolder:
      typeof raw.hideAttachmentsFolder === 'boolean'
        ? raw.hideAttachmentsFolder
        : DEFAULT_SETTINGS.hideAttachmentsFolder,
    ignoredFolders: normalizeIgnoredFolders(raw.ignoredFolders),
    vaultNickname:
      typeof raw.vaultNickname === 'string'
        ? raw.vaultNickname.slice(0, 48)
        : DEFAULT_SETTINGS.vaultNickname,
    leftWidth,
    rightWidth,
  };
}

export function loadCachedSettings(): RhyoliteSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) {
      const legacyTheme = localStorage.getItem('rhyolite_theme');
      const legacyView = localStorage.getItem('rhyolite_view_mode');
      return mergeSettings({
        theme: legacyTheme === 'light' ? 'light' : 'dark',
        defaultViewMode:
          legacyView === 'edit' || legacyView === 'split' || legacyView === 'preview'
            ? legacyView
            : 'split',
      });
    }
    return mergeSettings(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function cacheSettings(settings: RhyoliteSettings): void {
  try {
    localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function resolveTheme(pref: ThemePreference): 'dark' | 'light' {
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function nextThemePref(current: ThemePreference): ThemePreference {
  if (current === 'dark') return 'light';
  if (current === 'light') return 'system';
  return 'dark';
}
