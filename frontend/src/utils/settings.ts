import type { ViewMode } from '../types';

import {
  DEFAULT_CUSTOM_ACCENT_COLOR,
  DEFAULT_CUSTOM_SURFACE_COLOR,
  normalizeHex,
} from './themeColors';

export const APP_VERSION = '0.6.0';

export type ThemePreference = 'dark' | 'light' | 'system';
export type ThemeSurface =
  | 'default'
  | 'espresso'
  | 'forest'
  | 'nord'
  | 'slate'
  | 'midnight'
  | 'plum'
  | 'amoled'
  | 'custom';
export type ThemePalette =
  | 'indigo'
  | 'emerald'
  | 'sky'
  | 'violet'
  | 'rose'
  | 'amber'
  | 'terracotta'
  | 'custom';

export interface SurfaceOption {
  id: ThemeSurface;
  label: string;
  dark: { base: string; sidebar: string; border: string; line: string; muted: string };
  light: { base: string; sidebar: string; border: string; line: string; muted: string };
}

export const THEME_SURFACES: SurfaceOption[] = [
  {
    id: 'default',
    label: 'Default',
    dark: { base: '#0C0D12', sidebar: '#16171F', border: '#2A2D3A', line: '#F0F0F5', muted: '#8A8F9E' },
    light: { base: '#F8F9FB', sidebar: '#FFFFFF', border: '#E8ECF1', line: '#0F172A', muted: '#94A3B8' },
  },
  {
    id: 'espresso',
    label: 'Espresso',
    dark: { base: '#181310', sidebar: '#221B17', border: '#3D3028', line: '#F2E8DC', muted: '#9E8B78' },
    light: { base: '#F5EFE6', sidebar: '#FBF7F0', border: '#E0D3BF', line: '#2D221B', muted: '#846E5E' },
  },
  {
    id: 'forest',
    label: 'Forest',
    dark: { base: '#101714', sidebar: '#17211C', border: '#2C3D35', line: '#E7F2EC', muted: '#829B8E' },
    light: { base: '#F1F5F2', sidebar: '#F9FCFA', border: '#D2E0D5', line: '#17261E', muted: '#62786C' },
  },
  {
    id: 'nord',
    label: 'Nord',
    dark: { base: '#1E242E', sidebar: '#252C38', border: '#3B4659', line: '#ECEFF4', muted: '#8F9BB0' },
    light: { base: '#EDF2F7', sidebar: '#F7FAFC', border: '#CFD9E6', line: '#1E293B', muted: '#64748B' },
  },
  {
    id: 'slate',
    label: 'Slate',
    dark: { base: '#14171D', sidebar: '#1C2029', border: '#2E3442', line: '#E5E9F0', muted: '#8C95A6' },
    light: { base: '#F1F5F9', sidebar: '#F8FAFC', border: '#CBD5E1', line: '#0F172A', muted: '#64748B' },
  },
  {
    id: 'midnight',
    label: 'Midnight',
    dark: { base: '#0B1020', sidebar: '#121931', border: '#263256', line: '#E6ECFF', muted: '#8896C0' },
    light: { base: '#EEF2FA', sidebar: '#F7F9FE', border: '#CFD8EE', line: '#142042', muted: '#5D6E96' },
  },
  {
    id: 'plum',
    label: 'Plum',
    dark: { base: '#19121C', sidebar: '#231A27', border: '#3E2F44', line: '#F2EAF6', muted: '#A390AB' },
    light: { base: '#F6F1F8', sidebar: '#FBF8FC', border: '#DFD2E6', line: '#291A30', muted: '#7A6484' },
  },
  {
    id: 'amoled',
    label: 'AMOLED',
    dark: { base: '#000000', sidebar: '#0B0B0E', border: '#26262E', line: '#F4F4F5', muted: '#858590' },
    light: { base: '#FFFFFF', sidebar: '#FAFAFB', border: '#E5E7EB', line: '#09090B', muted: '#71717A' },
  },
];

const VALID_SURFACES = new Set<ThemeSurface>([
  ...THEME_SURFACES.map((s) => s.id),
  'custom',
]);
export type EditorFontFamily = 'sans' | 'serif' | 'mono';
export type EditorLineHeight = 'compact' | 'normal' | 'relaxed';
export type DailyDateFormat = 'YYYY-MM-DD' | 'YYYY/MM/YYYY-MM-DD';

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
  { id: 'terracotta', label: 'Terracotta', lightSwatch: '#C2613A', darkSwatch: '#E08A63' },
];

const VALID_PALETTES = new Set<ThemePalette>([
  ...THEME_PALETTES.map((p) => p.id),
  'custom',
]);

export interface RhyoliteSettings {
  // Device-local (stored in localStorage only)
  theme: ThemePreference;
  surface: ThemeSurface;
  palette: ThemePalette;
  customSurfaceColor: string;
  customAccentColor: string;
  language: string;
  editorFontSize: number;
  contentMaxWidth: string;
  defaultViewMode: ViewMode;
  leftWidth: number;
  rightWidth: number;
  showStatusBar: boolean;

  // Vault-synced (stored in .rhyolite/settings.json)
  displayName: string;
  livePreview: boolean;
  autoSaveMs: number;
  spellcheck: boolean;
  editorFontFamily: EditorFontFamily;
  lineHeight: EditorLineHeight;
  lineNumbers: boolean;
  tabSize: 2 | 4;
  tableAutoFormat: boolean;
  outlineReorderEnabled: boolean;
  dailyFolder: string;
  dailyDateFormat: DailyDateFormat;
  dailyTemplate: string;
  templatesFolder: string;
  attachmentsFolder: string;
  hideAttachmentsFolder: boolean;
  folderNotesEnabled: boolean;
  folderNotesHideInTree: boolean;
  folderNotesAutoCreate: boolean;
  ignoredFolders: string[];
  vaultNickname: string;
  savedSearches: SavedSearchItem[];
  quickCaptureTarget: string;
  typewriterMode: boolean;
  compressPastedImages: boolean;
}

export interface SavedSearchItem {
  id: string;
  name: string;
  query: string;
  caseSensitive?: boolean;
  wholeWord?: boolean;
}

export const DEVICE_SETTING_KEYS: ReadonlyArray<keyof RhyoliteSettings> = [
  'theme',
  'surface',
  'palette',
  'customSurfaceColor',
  'customAccentColor',
  'language',
  'editorFontSize',
  'contentMaxWidth',
  'defaultViewMode',
  'leftWidth',
  'rightWidth',
  'showStatusBar',
];

export const VAULT_SETTING_KEYS: ReadonlyArray<keyof RhyoliteSettings> = [
  'displayName',
  'livePreview',
  'autoSaveMs',
  'spellcheck',
  'editorFontFamily',
  'lineHeight',
  'lineNumbers',
  'tabSize',
  'tableAutoFormat',
  'outlineReorderEnabled',
  'dailyFolder',
  'dailyDateFormat',
  'dailyTemplate',
  'templatesFolder',
  'attachmentsFolder',
  'hideAttachmentsFolder',
  'folderNotesEnabled',
  'folderNotesHideInTree',
  'folderNotesAutoCreate',
  'ignoredFolders',
  'vaultNickname',
  'savedSearches',
  'quickCaptureTarget',
  'typewriterMode',
  'compressPastedImages',
];

export const SETTINGS_CACHE_KEY = 'rhyolite_settings';

export const DEFAULT_SETTINGS: RhyoliteSettings = {
  theme: 'dark',
  surface: 'default',
  palette: 'indigo',
  customSurfaceColor: DEFAULT_CUSTOM_SURFACE_COLOR,
  customAccentColor: DEFAULT_CUSTOM_ACCENT_COLOR,
  language: 'system',
  editorFontSize: 14.5,
  contentMaxWidth: '780px',
  defaultViewMode: 'split',
  leftWidth: 240,
  rightWidth: 288,
  showStatusBar: true,
  displayName: '',
  livePreview: true,
  autoSaveMs: 650,
  spellcheck: false,
  editorFontFamily: 'sans',
  lineHeight: 'normal',
  lineNumbers: false,
  tabSize: 2,
  tableAutoFormat: true,
  outlineReorderEnabled: false,
  dailyFolder: 'Daily',
  dailyDateFormat: 'YYYY-MM-DD',
  dailyTemplate: '',
  templatesFolder: 'Templates',
  attachmentsFolder: 'Attachments',
  hideAttachmentsFolder: false,
  folderNotesEnabled: false,
  folderNotesHideInTree: true,
  folderNotesAutoCreate: false,
  ignoredFolders: [],
  vaultNickname: '',
  savedSearches: [],
  quickCaptureTarget: '',
  typewriterMode: false,
  compressPastedImages: false,
};

export function splitSettings(settings: RhyoliteSettings): {
  device: Partial<RhyoliteSettings>;
  vault: Record<string, unknown>;
} {
  const device: Record<string, unknown> = {};
  const vault: Record<string, unknown> = {};
  for (const key of DEVICE_SETTING_KEYS) {
    device[key] = settings[key];
  }
  for (const key of VAULT_SETTING_KEYS) {
    vault[key] = settings[key];
  }
  return { device: device as Partial<RhyoliteSettings>, vault };
}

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
  const surface: ThemeSurface =
    typeof raw.surface === 'string' && VALID_SURFACES.has(raw.surface as ThemeSurface)
      ? (raw.surface as ThemeSurface)
      : DEFAULT_SETTINGS.surface;
  const palette: ThemePalette =
    typeof raw.palette === 'string' && VALID_PALETTES.has(raw.palette as ThemePalette)
      ? (raw.palette as ThemePalette)
      : DEFAULT_SETTINGS.palette;
  const customSurfaceColor = normalizeHex(
    raw.customSurfaceColor,
    DEFAULT_SETTINGS.customSurfaceColor,
  );
  const customAccentColor = normalizeHex(
    raw.customAccentColor,
    DEFAULT_SETTINGS.customAccentColor,
  );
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
  const editorFontFamily: EditorFontFamily =
    raw.editorFontFamily === 'sans' || raw.editorFontFamily === 'serif' || raw.editorFontFamily === 'mono'
      ? raw.editorFontFamily
      : DEFAULT_SETTINGS.editorFontFamily;
  const lineHeight: EditorLineHeight =
    raw.lineHeight === 'compact' || raw.lineHeight === 'normal' || raw.lineHeight === 'relaxed'
      ? raw.lineHeight
      : DEFAULT_SETTINGS.lineHeight;
  const tabSize: 2 | 4 = raw.tabSize === 4 ? 4 : 2;
  const dailyFolder =
    typeof raw.dailyFolder === 'string' && raw.dailyFolder.trim()
      ? raw.dailyFolder.trim().replace(/^\/+|\/+$/g, '')
      : DEFAULT_SETTINGS.dailyFolder;
  const dailyDateFormat: DailyDateFormat =
    raw.dailyDateFormat === 'YYYY/MM/YYYY-MM-DD' ? 'YYYY/MM/YYYY-MM-DD' : 'YYYY-MM-DD';
  const dailyTemplate =
    typeof raw.dailyTemplate === 'string' ? raw.dailyTemplate.trim().slice(0, 120) : DEFAULT_SETTINGS.dailyTemplate;
  const templatesFolder =
    typeof raw.templatesFolder === 'string' && raw.templatesFolder.trim()
      ? raw.templatesFolder.trim().replace(/^\/+|\/+$/g, '')
      : DEFAULT_SETTINGS.templatesFolder;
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
    surface,
    palette,
    customSurfaceColor,
    customAccentColor,
    language,
    editorFontSize: fontSize,
    contentMaxWidth: maxWidth,
    defaultViewMode: viewMode,
    leftWidth,
    rightWidth,
    showStatusBar:
      typeof raw.showStatusBar === 'boolean' ? raw.showStatusBar : DEFAULT_SETTINGS.showStatusBar,
    displayName,
    livePreview: typeof raw.livePreview === 'boolean' ? raw.livePreview : DEFAULT_SETTINGS.livePreview,
    autoSaveMs,
    spellcheck: typeof raw.spellcheck === 'boolean' ? raw.spellcheck : DEFAULT_SETTINGS.spellcheck,
    editorFontFamily,
    lineHeight,
    lineNumbers: typeof raw.lineNumbers === 'boolean' ? raw.lineNumbers : DEFAULT_SETTINGS.lineNumbers,
    tabSize,
    tableAutoFormat:
      typeof raw.tableAutoFormat === 'boolean'
        ? raw.tableAutoFormat
        : DEFAULT_SETTINGS.tableAutoFormat,
    outlineReorderEnabled:
      typeof raw.outlineReorderEnabled === 'boolean'
        ? raw.outlineReorderEnabled
        : DEFAULT_SETTINGS.outlineReorderEnabled,
    dailyFolder,
    dailyDateFormat,
    dailyTemplate,
    templatesFolder,
    attachmentsFolder,
    hideAttachmentsFolder:
      typeof raw.hideAttachmentsFolder === 'boolean'
        ? raw.hideAttachmentsFolder
        : DEFAULT_SETTINGS.hideAttachmentsFolder,
    folderNotesEnabled:
      typeof raw.folderNotesEnabled === 'boolean'
        ? raw.folderNotesEnabled
        : DEFAULT_SETTINGS.folderNotesEnabled,
    folderNotesHideInTree:
      typeof raw.folderNotesHideInTree === 'boolean'
        ? raw.folderNotesHideInTree
        : DEFAULT_SETTINGS.folderNotesHideInTree,
    folderNotesAutoCreate:
      typeof raw.folderNotesAutoCreate === 'boolean'
        ? raw.folderNotesAutoCreate
        : DEFAULT_SETTINGS.folderNotesAutoCreate,
    ignoredFolders: normalizeIgnoredFolders(raw.ignoredFolders),
    vaultNickname:
      typeof raw.vaultNickname === 'string'
        ? raw.vaultNickname.slice(0, 48)
        : DEFAULT_SETTINGS.vaultNickname,
    savedSearches: normalizeSavedSearches(raw.savedSearches),
    quickCaptureTarget:
      typeof raw.quickCaptureTarget === 'string'
        ? raw.quickCaptureTarget.trim().replace(/\\/g, '/').replace(/^\/+/, '').slice(0, 200)
        : DEFAULT_SETTINGS.quickCaptureTarget,
    typewriterMode:
      typeof raw.typewriterMode === 'boolean' ? raw.typewriterMode : DEFAULT_SETTINGS.typewriterMode,
    compressPastedImages:
      typeof raw.compressPastedImages === 'boolean'
        ? raw.compressPastedImages
        : DEFAULT_SETTINGS.compressPastedImages,
  };
}

export function normalizeSavedSearches(raw: unknown): SavedSearchItem[] {
  if (!Array.isArray(raw)) return [];
  const result: SavedSearchItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 64) : '';
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
    const query = typeof obj.query === 'string' ? obj.query.trim().slice(0, 300) : '';
    if (!id || !name || !query || seen.has(id)) continue;
    seen.add(id);
    result.push({
      id,
      name,
      query,
      ...(obj.caseSensitive === true ? { caseSensitive: true } : {}),
      ...(obj.wholeWord === true ? { wholeWord: true } : {}),
    });
    if (result.length >= 50) break;
  }
  return result;
}

/** Merge incoming vault-synced settings while keeping device-local keys untouched. */
export function mergeVaultSettings(
  current: RhyoliteSettings,
  remote: Partial<Record<string, unknown>> | null | undefined,
): RhyoliteSettings {
  if (!remote || typeof remote !== 'object') return current;
  const vaultOnly: Partial<Record<string, unknown>> = {};
  for (const key of VAULT_SETTING_KEYS) {
    if (key in remote) vaultOnly[key] = remote[key];
  }
  const merged = mergeSettings(vaultOnly);
  const next: RhyoliteSettings = { ...current };
  for (const key of VAULT_SETTING_KEYS) {
    (next as unknown as Record<string, unknown>)[key] = merged[key];
  }
  return next;
}

export function loadCachedSettings(): RhyoliteSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return mergeSettings(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function cacheSettings(settings: RhyoliteSettings): void {
  try {
    const { device } = splitSettings(settings);
    localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(device));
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
