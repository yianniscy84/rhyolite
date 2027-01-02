import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Columns2,
  Eye,
  FolderOpen,
  Hash,
  Copy,
  LogOut,
  Monitor,
  Moon,
  MoreHorizontal,
  Network,
  PanelLeft,
  PanelRight,
  PenLine,
  Pin,
  PinOff,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import { ConflictError, api, setUnauthorizedHandler } from './api';
import { AppModal, type ModalState } from './components/AppModal';
const CalendarView = lazy(() =>
  import('./components/CalendarView').then((m) => ({ default: m.CalendarView })),
);
import { FileTree } from './components/FileTree';
const GraphView = lazy(() =>
  import('./components/GraphView').then((m) => ({ default: m.GraphView })),
);
import { ImageLightbox } from './components/ImageLightbox';
import { DiagramLightbox, type DiagramLightboxData } from './components/DiagramLightbox';
import { LoginPage } from './components/LoginPage';
import { MarkdownEditor } from './components/MarkdownEditor';
import { MarkdownPreview } from './components/MarkdownPreview';
import { QuickSwitcher, type PaletteAction } from './components/QuickSwitcher';
import { RightInspector } from './components/RightInspector';
import { LocalGraphPanel } from './components/LocalGraphPanel';
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
import { SearchPanel, TagsPanel, TasksPanel } from './components/SidebarPanels';
import { SidebarCreateTiles } from './components/SidebarCreateTiles';
import { ShortcutHelpModal } from './components/ShortcutHelpModal';
import { MoveToModal } from './components/MoveToModal';
import { TemplatePickerModal } from './components/TemplatePickerModal';
import { maybeCompressImage } from './utils/imageCompress';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { TagRenameModal } from './components/TagRenameModal';
import { GlobalReplaceModal } from './components/GlobalReplaceModal';
import { OpenFolderModal } from './components/OpenFolderModal';
import { TreeContextMenu, type ContextMenuItem } from './components/TreeContextMenu';
import { VaultSwitcher } from './components/VaultSwitcher';
import { useTranslation } from 'react-i18next';
import { formatClockTime } from './utils/time';
import { renameDefaultName, resolveRenamePath } from './utils/renamePath';
import { clearRecentNotes, loadRecentNotes, recordRecentNote } from './utils/recentNotes';
import {
  TAB_DRAG_TYPE,
  closeOtherTabs,
  closeTabsToRight,
  pushClosedTab,
  pushClosedTabs,
  reorderTabs,
} from './utils/tabOrder';
import { importKind } from './utils/externalImport';
import {
  findMarkdownTables,
  formatMarkdownTables,
  isColumnSorted,
  replaceTableInContent,
  sortTable,
  type SortDirection,
} from './utils/markdownTable';
import { parseFrontmatter, setFrontmatterProperty } from './utils/frontmatter';
import { lintAndFormatMarkdown } from './utils/markdownFormat';
import { reorderOutlineSection } from './utils/outline';
import {
  CALENDAR_TAB_ID,
  GRAPH_TAB_ID,
  isCalendarTab,
  isGraphTab,
  isSpecialTab,
} from './utils/specialTabs';
import { useFocusTrap } from './hooks/useFocusTrap';
import { setAppLanguage } from './i18n';
import { IconToggle } from './components/ui/icon-toggle';
import type {
  NoteDetail,
  NoteSummary,
  SearchResult,
  SidebarTab,
  TagItem,
  TaskItem,
  TemplateItem,
  TreeNode,
  VaultItem,
  ViewMode,
} from './types';
import { toggleTaskCheckbox } from './utils/markdown';
import { folderNotePath } from './utils/folderNotes';
import {
  APP_VERSION,
  DEFAULT_SETTINGS,
  DEVICE_SETTING_KEYS,
  VAULT_SETTING_KEYS,
  cacheSettings,
  loadCachedSettings,
  mergeVaultSettings,
  nextThemePref,
  normalizeIgnoredFolders,
  resolveTheme,
  splitSettings,
  type RhyoliteSettings,
} from './utils/settings';
import { applyCustomThemeVars } from './utils/themeColors';

type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

const LS_LEFT_WIDTH = 'rhyolite_left_width';
const LS_RIGHT_WIDTH = 'rhyolite_right_width';
const LS_PINNED_NOTES = 'rhyolite_pinned_notes';

/** Drop paths already covered by a selected ancestor folder. */
function normalizeSources(paths: string[]): string[] {
  const set = new Set(paths);
  return paths.filter((p) => {
    let cur = p;
    while (cur.includes('/')) {
      cur = cur.slice(0, cur.lastIndexOf('/'));
      if (set.has(cur)) return false;
    }
    return true;
  });
}

function loadStoredList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function loadStoredWidth(key: string, fallback: number, min: number, max: number): number {
  try {
    const n = Number(localStorage.getItem(key));
    if (Number.isFinite(n) && n >= min && n <= max) return Math.round(n);
  } catch {
    // ignore
  }
  return fallback;
}

const LS_LAST_NOTE = 'rhyolite_last_note';

function lastNoteKey(vaultName: string): string {
  return vaultName ? `${LS_LAST_NOTE}:${vaultName}` : LS_LAST_NOTE;
}

export default function App() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<RhyoliteSettings>(loadCachedSettings);
  const [resolvedTheme, setResolvedTheme] = useState<'dark' | 'light'>(() =>
    resolveTheme(loadCachedSettings().theme),
  );
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadCachedSettings().defaultViewMode);
  const [showGraph, setShowGraph] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null);
  const [lightboxDiagram, setLightboxDiagram] = useState<DiagramLightboxData | null>(null);
  const [leftOpen, setLeftOpen] = useState(() => window.innerWidth > 900);
  const [rightOpen, setRightOpen] = useState(() => window.innerWidth > 1180);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('explorer');
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const [noteMenuOpen, setNoteMenuOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState<number>(() =>
    loadStoredWidth(LS_LEFT_WIDTH, DEFAULT_SETTINGS.leftWidth, 190, 420),
  );
  const [rightWidth, setRightWidth] = useState<number>(() =>
    loadStoredWidth(LS_RIGHT_WIDTH, DEFAULT_SETTINGS.rightWidth, 220, 460),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [openFolderModal, setOpenFolderModal] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authNeedsSetup, setAuthNeedsSetup] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authUser, setAuthUser] = useState<string | null>(null);
  const [authRole, setAuthRole] = useState<'admin' | 'member' | null>(null);
  const [authAllowRegistration, setAuthAllowRegistration] = useState(false);
  const [serverReadOnly, setServerReadOnly] = useState(false);
  const [activeVaultAccess, setActiveVaultAccess] = useState<'none' | 'read' | 'write'>('write');
  const readOnly = serverReadOnly || activeVaultAccess !== 'write';
  const [samplePromptOpen, setSamplePromptOpen] = useState(false);
  const [creatingSample, setCreatingSample] = useState(false);

  const [tree, setTree] = useState<TreeNode[]>([]);
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [vaults, setVaults] = useState<VaultItem[]>([]);
  const [activeVault, setActiveVault] = useState('');
  const [multiVault, setMultiVault] = useState(false);
  const [tags, setTags] = useState<TagItem[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [foldersCollapsed, setFoldersCollapsed] = useState(false);
  const [expandSignal, setExpandSignal] = useState<{ mode: 'expand' | 'collapse'; seq: number } | null>(null);
  const [revealFolder, setRevealFolder] = useState<{ path: string; seq: number } | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCaseSensitive, setSearchCaseSensitive] = useState(false);
  const [searchWholeWord, setSearchWholeWord] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [renameTagTarget, setRenameTagTarget] = useState<string | null>(null);
  const [globalReplaceOpen, setGlobalReplaceOpen] = useState(false);
  const [editorInsertRequest, setEditorInsertRequest] = useState<{ text: string; seq: number } | null>(null);
  const [tasksList, setTasksList] = useState<TaskItem[]>([]);
  const [showCompletedTasks, setShowCompletedTasks] = useState(false);
  const [taskFilter, setTaskFilter] = useState('');
  const [searchActiveIdx, setSearchActiveIdx] = useState(0);
  const [pinnedNotes, setPinnedNotes] = useState<string[]>(() => loadStoredList(LS_PINNED_NOTES));

  const togglePinNote = useCallback((path: string) => {
    setPinnedNotes((prev) => {
      const next = prev.includes(path) ? prev.filter((p) => p !== path) : [path, ...prev];
      try {
        localStorage.setItem(LS_PINNED_NOTES, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; path: string } | null>(null);
  const closedTabsRef = useRef<string[]>([]);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const editorScrollRef = useRef<HTMLElement | null>(null);
  const scrollSyncSourceRef = useRef<'editor' | 'preview' | null>(null);
  const scrollSyncTimerRef = useRef<number | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const [activeNote, setActiveNote] = useState<NoteDetail | null>(null);
  const [draft, setDraft] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [recentNotes, setRecentNotes] = useState<string[]>([]);
  const [conflict, setConflict] = useState<{
    path: string;
    currentMtime: number;
    currentContent: string;
  } | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [undoMove, setUndoMove] = useState<{ from: string; to: string } | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [movePicker, setMovePicker] = useState<{ sources: string[] } | null>(null);
  const [importRows, setImportRows] = useState<
    Array<{ id: number; name: string; status: 'uploading' | 'done' | 'skipped' | 'error' }> | null
  >(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [reindexing, setReindexing] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const settingsSaveTimerRef = useRef<number | null>(null);
  const previewSortRef = useRef<Map<string, SortDirection>>(new Map());
  const activeVaultRef = useRef('');
  const vaultVersionRef = useRef<string | null>(null);
  const refreshVaultRef = useRef<(() => Promise<NoteSummary[]>) | null>(null);
  const sampleDialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(samplePromptOpen, sampleDialogRef);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const noteMenuRef = useRef<HTMLDivElement | null>(null);
  const latestDraftRef = useRef('');
  const latestPathRef = useRef<string | null>(null);
  const latestMtimeRef = useRef<number | undefined>(undefined);
  const saveInFlightRef = useRef(false);
  // A queued save carries its own path/vault/mtime so it can never be
  // retargeted at whatever note or vault happens to be open when it fires.
  const pendingSaveRef = useRef<{
    path: string;
    content: string;
    force: boolean;
    mtime?: number;
    vault: string;
  } | null>(null);
  const flushSaveRef =
    useRef<
      (
        pathOverride?: string,
        contentOverride?: string,
        force?: boolean,
        mtimeOverride?: number,
        vaultOverride?: string,
      ) => Promise<void>
    | null>(null);
  const mtimesRef = useRef(new Map<string, number | undefined>());
  const mtimeKey = (vault: string, path: string) => `${vault}\u0000${path}`;

  latestDraftRef.current = draft;
  latestPathRef.current = activeNote?.path ?? null;
  latestMtimeRef.current = activeNote?.mtime;
  if (activeNote?.path) {
    mtimesRef.current.set(mtimeKey(activeVaultRef.current, activeNote.path), activeNote.mtime);
  }

  // Apply language preference and sync <html lang>
  useEffect(() => {
    setAppLanguage(settings.language);
    const resolved =
      settings.language === 'system'
        ? (typeof navigator !== 'undefined' ? navigator.language : 'en').split('-')[0] || 'en'
        : settings.language;
    document.documentElement.lang = resolved;
  }, [settings.language]);

  // Keep document.title descriptive for screen readers and tabs
  useEffect(() => {
    const dirtyMark = activeNote && (saveState === 'dirty' || saveState === 'saving') ? '● ' : '';
    document.title = activeNote?.title ? `${dirtyMark}${activeNote.title} | Rhyolite` : 'Rhyolite';
  }, [activeNote, saveState, activeNote?.title]);

  // Apply theme preference (dark / light / system) and CSS custom properties
  useEffect(() => {
    const apply = () => {
      const next = resolveTheme(settings.theme);
      setResolvedTheme(next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      document.documentElement.dataset.surface = settings.surface;
      document.documentElement.dataset.palette = settings.palette;
      applyCustomThemeVars(settings, next);
    };
    apply();
    cacheSettings(settings);
    document.documentElement.style.setProperty(
      '--editor-font-size',
      `${settings.editorFontSize}px`,
    );
    document.documentElement.style.setProperty(
      '--content-max-width',
      settings.contentMaxWidth,
    );
    const fontMap = {
      sans: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      serif: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
      mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
    };
    const lineHeightMap = {
      compact: '1.45',
      normal: '1.65',
      relaxed: '1.85',
    };
    document.documentElement.style.setProperty(
      '--editor-font-family',
      fontMap[settings.editorFontFamily] ?? fontMap.sans,
    );
    document.documentElement.style.setProperty(
      '--editor-line-height',
      lineHeightMap[settings.lineHeight] ?? lineHeightMap.normal,
    );

    if (settings.theme === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
    return undefined;
  }, [settings]);

  // Close upward user menu on click outside or Escape
  useEffect(() => {
    if (!userMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [userMenuOpen]);

  // Close note menu on click outside or Escape
  useEffect(() => {
    if (!noteMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (noteMenuRef.current && !noteMenuRef.current.contains(e.target as Node)) {
        setNoteMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNoteMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [noteMenuOpen]);

  const updateSettings = useCallback(
    (patch: Partial<RhyoliteSettings>) => {
      const ignoredChanged = 'ignoredFolders' in patch;
      const templatesChanged = 'templatesFolder' in patch;
      if ('vaultNickname' in patch) {
        const nextNickname = (patch.vaultNickname ?? '').trim().slice(0, 48);
        setVaults((prev) =>
          prev.map((v) => (v.active ? { ...v, nickname: nextNickname } : v)),
        );
      }
      if (patch.defaultViewMode && !readOnly) {
        setViewMode(patch.defaultViewMode);
      }
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        cacheSettings(next);
        if (!readOnly && authenticated) {
          if (settingsSaveTimerRef.current !== null) {
            window.clearTimeout(settingsSaveTimerRef.current);
          }
          const { vault } = splitSettings(next);
          settingsSaveTimerRef.current = window.setTimeout(() => {
            void api
              .saveSettings(vault)
              .then(() => {
                if (ignoredChanged || templatesChanged) {
                  void refreshVaultRef.current?.();
                }
              })
              .catch(() => {
                // Keep cached locally if vault write fails
              });
          }, ignoredChanged || templatesChanged ? 0 : 300);
        }
        return next;
      });
    },
    [authenticated, readOnly],
  );

  const handleIgnoreFolder = useCallback(
    (folderPath: string) => {
      const next = normalizeIgnoredFolders([...settings.ignoredFolders, folderPath]);
      if (next.length === settings.ignoredFolders.length) return;
      updateSettings({ ignoredFolders: next });
      const msg = t('notices.ignoredFolder', { folder: folderPath });
      setStatusNotice(msg);
      window.setTimeout(() => {
        setStatusNotice((prev) => (prev === msg ? null : prev));
      }, 3600);
    },
    [settings.ignoredFolders, t, updateSettings],
  );

  const resetSettings = useCallback(
    (scope?: 'device' | 'vault') => {
      if (scope === 'device') {
        const patch: Partial<RhyoliteSettings> = {};
        for (const key of DEVICE_SETTING_KEYS) {
          (patch as Record<string, unknown>)[key] = DEFAULT_SETTINGS[key];
        }
        updateSettings(patch);
        setViewMode(DEFAULT_SETTINGS.defaultViewMode);
        return;
      }
      if (scope === 'vault') {
        const patch: Partial<RhyoliteSettings> = {};
        for (const key of VAULT_SETTING_KEYS) {
          (patch as Record<string, unknown>)[key] = DEFAULT_SETTINGS[key];
        }
        updateSettings(patch);
        return;
      }
      updateSettings({ ...DEFAULT_SETTINGS });
      setViewMode(DEFAULT_SETTINGS.defaultViewMode);
    },
    [updateSettings],
  );

  const notify = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const refreshVault = useCallback(async (includeVaults = false) => {
    const [treeRes, notesRes, tagsRes, tplRes, vaultsRes, versionRes] = await Promise.all([
      api.tree(),
      api.notes(),
      api.tags(),
      api.templates().catch(() => ({ templates: [] as TemplateItem[] })),
      includeVaults ? api.vaults().catch(() => null) : Promise.resolve(null),
      api.vaultVersion().catch(() => null),
    ]);
    if (versionRes) vaultVersionRef.current = JSON.stringify(versionRes.version);
    setTree(treeRes.tree);
    setNotes(notesRes.notes);
    setTags(tagsRes.tags);
    setTemplates(tplRes.templates);
    if (vaultsRes) {
      activeVaultRef.current = vaultsRes.active;
      setVaults(vaultsRes.vaults);
      setActiveVault(vaultsRes.active);
      setActiveVaultAccess(vaultsRes.active_access ?? 'write');
      setMultiVault(vaultsRes.multi_vault);
    }
    return notesRes.notes;
  }, []);

  refreshVaultRef.current = refreshVault;

  const syncUrl = useCallback((vaultName: string, notePath: string | null, replace = false) => {
    const params = new URLSearchParams(window.location.search);
    if (vaultName) params.set('vault', vaultName);
    if (notePath) params.set('note', notePath);
    else params.delete('note');
    params.delete('view');
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    if (replace) window.history.replaceState(null, '', nextUrl);
    else window.history.pushState(null, '', nextUrl);
  }, []);

  const refreshTasks = useCallback(async (includeCompleted = showCompletedTasks) => {
    try {
      const res = await api.tasks(includeCompleted);
      setTasksList(res.tasks);
    } catch {
      // ignore
    }
  }, [showCompletedTasks]);

  // Notice files changed on disk outside the app (renamed/moved/edited in
  // Obsidian or the OS file manager) by polling the cheap index fingerprint.
  // The open note's in-editor content is intentionally not touched here.
  const vaultPollInFlightRef = useRef(false);

  useEffect(() => {
    vaultVersionRef.current = null;
  }, [activeVault]);

  useEffect(() => {
    if (!authenticated) return;
    let cancelled = false;
    const check = async () => {
      if (vaultPollInFlightRef.current || document.hidden) return;
      vaultPollInFlightRef.current = true;
      try {
        const { version } = await api.vaultVersion();
        if (cancelled) return;
        const sig = JSON.stringify(version);
        if (vaultVersionRef.current === null) {
          vaultVersionRef.current = sig;
          return;
        }
        if (sig !== vaultVersionRef.current) {
          vaultVersionRef.current = sig;
          await refreshVault();
          await refreshTasks();
        }
      } catch {
        // Transient poll failure: keep the last known signature and retry next tick.
      } finally {
        vaultPollInFlightRef.current = false;
      }
    };
    const id = window.setInterval(() => {
      void check();
    }, 3000);
    const onVisible = () => {
      if (!document.hidden) void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [authenticated, activeVault, refreshVault, refreshTasks]);

  useEffect(() => {
    setRecentNotes(loadRecentNotes(activeVault));
  }, [activeVault]);

  const rememberRecentNote = useCallback(
    (path: string) => {
      const vault = activeVaultRef.current || activeVault;
      recordRecentNote(vault, path);
      setRecentNotes(loadRecentNotes(vault));
    },
    [activeVault],
  );

  const openNote = useCallback(
    async (path: string, pushHistory = true) => {
      // Flush any scheduled autosave for the note being left, addressed to
      // that note's own path/vault/mtime, before switching context.
      const prevPath = latestPathRef.current;
      if (
        prevPath &&
        prevPath !== path &&
        (pendingSaveRef.current || saveTimerRef.current !== null)
      ) {
        const pending = pendingSaveRef.current;
        const prevContent =
          pending?.path === prevPath ? pending.content : latestDraftRef.current;
        await flushSaveRef.current?.(
          prevPath,
          prevContent,
          false,
          pending?.path === prevPath ? pending.mtime : undefined,
        );
      }
      try {
        setStatusError(null);
        setConflict(null);
        const detail = await api.getNote(path);
        latestMtimeRef.current = detail.mtime;
        latestPathRef.current = detail.path;
        setActiveNote(detail);
        setDraft(detail.content);
        setSaveState('saved');
        setLastSavedAt(detail.mtime ? detail.mtime * 1000 : null);
        setShowGraph(false);
        setShowCalendar(false);
        setSettingsOpen(false);
        setEditingTitle(false);
        setOpenTabs((prev) => (prev.includes(detail.path) ? prev : [...prev.slice(-7), detail.path]));
        const currentVault = activeVaultRef.current || activeVault;
        localStorage.setItem(lastNoteKey(currentVault), detail.path);
        rememberRecentNote(detail.path);
        if (pushHistory) {
          syncUrl(currentVault, detail.path);
        }
        if (window.innerWidth < 768) {
          setLeftOpen(false);
        }
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : t('errors.openNote'));
      }
    },
    [activeVault, syncUrl, rememberRecentNote],
  );

  const handleReopenClosedTab = useCallback(() => {
    const stack = closedTabsRef.current;
    if (stack.length === 0) return;
    const path = stack[stack.length - 1];
    closedTabsRef.current = stack.slice(0, -1);
    void openNote(path);
  }, [openNote]);

  const flushSave = useCallback(
    async (
      pathOverride?: string,
      contentOverride?: string,
      force = false,
      mtimeOverride?: number,
      vaultOverride?: string,
    ) => {
      const targetPath = pathOverride ?? latestPathRef.current;
      const rawContent = contentOverride ?? latestDraftRef.current;
      const content = settings.tableAutoFormat ? formatMarkdownTables(rawContent) : rawContent;
      if (!targetPath) return;
      const targetVault = vaultOverride ?? activeVaultRef.current;
      const capturedMtime = force
        ? undefined
        : (mtimeOverride ??
          mtimesRef.current.get(mtimeKey(targetVault, targetPath)) ??
          (targetPath === latestPathRef.current ? latestMtimeRef.current : undefined));

      // The API saves into the server's active vault only. Never retarget a
      // queued save at a different vault than the one it was captured in.
      if (activeVaultRef.current && targetVault && targetVault !== activeVaultRef.current) {
        pendingSaveRef.current = {
          path: targetPath,
          content,
          force,
          mtime: capturedMtime,
          vault: targetVault,
        };
        return;
      }

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (saveInFlightRef.current) {
        pendingSaveRef.current = {
          path: targetPath,
          content,
          force,
          mtime: capturedMtime,
          vault: targetVault,
        };
        return;
      }

      saveInFlightRef.current = true;
      setSaveState('saving');
      let nextPath = targetPath;
      let nextContent = content;
      let nextForce = force;
      let nextMtime = capturedMtime;
      let nextVault = targetVault;
      try {
        let anySaved = false;

        while (true) {
          const saved = await api.saveNote(
            nextPath,
            nextContent,
            nextForce ? undefined : nextMtime,
          );
          anySaved = true;
          mtimesRef.current.set(mtimeKey(nextVault, nextPath), saved.mtime);
          if (latestPathRef.current === nextPath) {
            latestMtimeRef.current = saved.mtime;
            setActiveNote((prev) =>
              prev && prev.path === nextPath
                ? { ...prev, mtime: saved.mtime, size: saved.size }
                : saved,
            );
            setConflict(null);
            setStatusError(null);
            setLastSavedAt(saved.mtime * 1000);
          }

          const queued = pendingSaveRef.current;
          pendingSaveRef.current = null;
          if (!queued) {
            if (
              latestPathRef.current === nextPath &&
              activeVaultRef.current === nextVault
            ) {
              const latest = settings.tableAutoFormat
                ? formatMarkdownTables(latestDraftRef.current)
                : latestDraftRef.current;
              if (latest === nextContent && latestDraftRef.current !== nextContent) {
                // Show the exact formatted content that was saved in the open
                // editor, without adding a history step or moving the cursor.
                latestDraftRef.current = nextContent;
                setDraft(nextContent);
                setSaveState('saved');
              } else {
                setSaveState(latest === nextContent ? 'saved' : 'dirty');
              }
            }
            break;
          }
          // A just-saved file's fresh mtime supersedes the queued snapshot's.
          nextMtime =
            queued.path === nextPath && queued.vault === nextVault
              ? saved.mtime
              : queued.mtime;
          nextPath = queued.path;
          nextContent = queued.content;
          nextForce = queued.force;
          nextVault = queued.vault;
        }

        if (anySaved) {
          await refreshVault();
          if (sidebarTab === 'tasks') void refreshTasks();
        }
      } catch (err) {
        // Preserve the newest unsaved content instead of discarding it: keep
        // whatever was queued during the failed attempt, or re-queue the
        // failed save itself, and retry shortly (conflicts need the user).
        const queued = pendingSaveRef.current;
        pendingSaveRef.current =
          queued ?? {
            path: nextPath,
            content: nextContent,
            force: nextForce,
            mtime: nextMtime,
            vault: nextVault,
          };
        if (err instanceof ConflictError) {
          setSaveState('error');
          setConflict({
            path: nextPath,
            currentMtime: err.currentMtime,
            currentContent: err.currentContent,
          });
          return;
        }
        setSaveState('error');
        setStatusError(err instanceof Error ? err.message : t('errors.saveNote'));
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
        }
        saveTimerRef.current = window.setTimeout(() => {
          const pending = pendingSaveRef.current;
          if (pending) {
            void flushSave(pending.path, pending.content, pending.force, pending.mtime, pending.vault);
          }
        }, 3000);
      } finally {
        saveInFlightRef.current = false;
      }
    },
    [refreshTasks, refreshVault, settings.tableAutoFormat, sidebarTab],
  );
  flushSaveRef.current = flushSave;

  // Check auth status on mount and register 401 handler
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthenticated(false);
      setActiveNote(null);
      setDraft('');
      setTree([]);
      setNotes([]);
      setTags([]);
    });

    let mounted = true;
    api
      .authStatus()
      .then((status) => {
        if (!mounted) return;
        setAuthEnabled(status.enabled);
        setAuthNeedsSetup(Boolean(status.needs_setup));
        setAuthenticated(status.authenticated);
        setAuthUser(status.username);
        setAuthRole(status.role ?? null);
        setAuthAllowRegistration(Boolean(status.allow_registration));
        setServerReadOnly(Boolean(status.read_only));
        if (status.read_only) {
          setViewMode('preview');
        }
        setAuthReady(true);
      })
      .catch(() => {
        if (!mounted) return;
        setAuthReady(true);
      });

    return () => {
      mounted = false;
      setUnauthorizedHandler(null);
    };
  }, []);

  // Initial vault & settings load (respecting deep URL ?vault=&note=)
  useEffect(() => {
    if (!authReady || !authenticated) return;
    let mounted = true;
    const params = new URLSearchParams(window.location.search);
    const urlVault = params.get('vault');
    const urlNote = params.get('note');
    const urlView = params.get('view');
    if (urlView === 'graph') {
      setShowGraph(true);
      setShowCalendar(false);
    } else if (urlView === 'calendar') {
      setShowCalendar(true);
      setShowGraph(false);
    }

    void (async () => {
      if (urlVault) {
        try {
          await api.selectVault(urlVault);
        } catch {
          // ignore invalid vault param
        }
        if (!mounted) return;
      }
      api
        .getSettings()
        .then((res) => {
          if (!mounted || !res.settings || Object.keys(res.settings).length === 0) return;
          setSettings((prev) => mergeVaultSettings(prev, res.settings));
        })
        .catch(() => {
          // Fallback to cached local settings
        });

      try {
        const list = await refreshVault(true);
        if (!mounted || list.length === 0) return;
        const resolvedVault = activeVaultRef.current || urlVault || '';
        const last = localStorage.getItem(lastNoteKey(resolvedVault));
        const match =
          (urlNote ? list.find((n) => n.path === urlNote) : undefined) ??
          (last ? list.find((n) => n.path === last) : undefined) ??
          list.find((n) => n.title.toLowerCase() === 'welcome') ??
          list[0];
        if (match) {
          await openNote(match.path, false);
        }
      } catch (err) {
        if (mounted) {
          setStatusError(err instanceof Error ? err.message : t('errors.loadVault'));
        }
      }
    })();

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, authenticated]);

  // Keep URL ?view=calendar|graph in sync when switching between Note, Calendar, and Graph
  const isPopStateRef = useRef(false);
  useEffect(() => {
    if (!authenticated) return;
    const params = new URLSearchParams(window.location.search);
    const desired = showGraph ? 'graph' : showCalendar ? 'calendar' : null;
    const current = params.get('view');
    if (current === desired) {
      isPopStateRef.current = false;
      return;
    }
    if (desired) {
      params.delete('note');
      params.set('view', desired);
    } else {
      params.delete('view');
    }
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (isPopStateRef.current) {
      isPopStateRef.current = false;
      return;
    }
    window.history.replaceState(null, '', nextUrl);
  }, [authenticated, showCalendar, showGraph]);

  // Browser Back/Forward support
  useEffect(() => {
    if (!authenticated) return;
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const viewParam = params.get('view');
      const noteParam = params.get('note');
      isPopStateRef.current = true;
      if (viewParam === 'graph') {
        setShowGraph(true);
        setShowCalendar(false);
      } else if (viewParam === 'calendar') {
        setShowCalendar(true);
        setShowGraph(false);
      } else {
        setShowGraph(false);
        setShowCalendar(false);
        if (noteParam && noteParam !== latestPathRef.current) {
          void openNote(noteParam, false);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [authenticated, openNote]);

  // Load tasks when Tasks tab is opened
  useEffect(() => {
    if (!authenticated || sidebarTab !== 'tasks') return;
    void refreshTasks(showCompletedTasks);
  }, [authenticated, sidebarTab, showCompletedTasks, refreshTasks]);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // clear client state regardless
    }
    setAuthenticated(false);
    setAuthUser(null);
    setActiveNote(null);
    setDraft('');
    setTree([]);
    setNotes([]);
    setTags([]);
    setShowGraph(false);
  }, []);

  // Global keyboard shortcuts (Ctrl+K, Ctrl+S, Ctrl+,)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.closest('.cm-editor') !== null);
      if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        setShortcutHelpOpen((prev) => !prev);
      } else if (!typing && e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setShortcutHelpOpen((prev) => !prev);
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'n') {
        if (readOnly) return;
        e.preventDefault();
        void handleCreateNote('');
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        void handleOpenDailyNote();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        openGraphTab();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
        if (readOnly) return;
        e.preventDefault();
        setGlobalReplaceOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setViewMode((prev) => (prev === 'preview' ? 'edit' : 'preview'));
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        if (readOnly) return;
        e.preventDefault();
        setQuickCaptureOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleReopenClosedTab();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        if (readOnly) return;
        const sources = selectedPaths.length > 0 ? selectedPaths : activeNote ? [activeNote.path] : [];
        if (sources.length > 0) setMovePicker({ sources });
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSwitcherOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushSave();
      } else if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setLeftOpen((prev) => {
          const next = !(prev || rightOpen);
          setRightOpen(next);
          return next;
        });
      } else if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setLeftOpen((prev) => {
          const next = !prev;
          setRightOpen(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flushSave, handleReopenClosedTab, rightOpen, readOnly, selectedPaths, activeNote]);

  // Debounced search
  useEffect(() => {
    if (sidebarTab !== 'search') return;
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      api
        .search(q, {
          caseSensitive: searchCaseSensitive,
          wholeWord: searchWholeWord,
        })
        .then((res) => setSearchResults(res.results))
        .catch(() => setSearchResults([]));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery, searchCaseSensitive, searchWholeWord, sidebarTab]);

  const handleDraftChange = useCallback(
    (next: string) => {
      setDraft(next);
      setSaveState('dirty');
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      if (settings.autoSaveMs > 0) {
        // Capture the destination identity now; by fire time the user may
        // have opened a different note or vault.
        const scheduledPath = latestPathRef.current ?? undefined;
        const scheduledVault = activeVaultRef.current;
        const scheduledMtime = latestMtimeRef.current;
        saveTimerRef.current = window.setTimeout(() => {
          void flushSave(scheduledPath, next, false, scheduledMtime, scheduledVault);
        }, settings.autoSaveMs);
      }
    },
    [flushSave, settings.autoSaveMs],
  );

  const handleSetProperty = useCallback(
    (key: string, value: unknown) => {
      if (readOnly) return;
      const current = latestDraftRef.current;
      const updated = setFrontmatterProperty(current, key, value);
      if (updated === current) return;
      setActiveNote((prev) =>
        prev && prev.path === latestPathRef.current
          ? { ...prev, frontmatter: parseFrontmatter(updated).data }
          : prev,
      );
      handleDraftChange(updated);
    },
    [handleDraftChange, readOnly],
  );

  const handleSortTable = useCallback(
    (tableIndex: number, colIndex: number) => {
      const content = latestDraftRef.current;
      const blocks = findMarkdownTables(content);
      const block = blocks[tableIndex];
      if (!block || colIndex < 0 || colIndex >= block.table.headers.length) return;
      const key = `${latestPathRef.current ?? ''}:${tableIndex}:${colIndex}`;
      const prev = previewSortRef.current.get(key);
      const currentAsc = isColumnSorted(block.table.rows, colIndex, 'asc');
      const direction: SortDirection = prev
        ? prev === 'asc'
          ? 'desc'
          : 'asc'
        : currentAsc
          ? 'desc'
          : 'asc';
      previewSortRef.current.set(key, direction);
      const sorted = sortTable(block.table, colIndex, direction);
      const updated = replaceTableInContent(
        content,
        block,
        sorted,
        settings.tableAutoFormat,
      );
      if (updated === content) return;
      setDraft(updated);
      void flushSave(undefined, updated);
    },
    [flushSave, settings.tableAutoFormat],
  );

  const handleToggleTask = useCallback(
    (taskIndex: number) => {
      const updated = toggleTaskCheckbox(latestDraftRef.current, taskIndex);
      if (updated === latestDraftRef.current) return;
      setDraft(updated);
      void flushSave(undefined, updated);
    },
    [flushSave],
  );

  const createNoteAt = useCallback(
    async (folder: string | undefined, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const rel = folder ? `${folder}/${trimmed}` : trimmed;
      const title = trimmed.split('/').pop()?.replace(/\.md$/i, '') ?? trimmed;
      try {
        const created = await api.createNote(rel, `# ${title}\n\n`);
        await refreshVault();
        setActiveNote(created);
        setDraft(created.content);
        setSaveState('saved');
        setLastSavedAt(created.mtime ? created.mtime * 1000 : null);
        setShowGraph(false);
        setShowCalendar(false);
        setOpenTabs((prev) => (prev.includes(created.path) ? prev : [...prev, created.path]));
        syncUrl(activeVaultRef.current || activeVault, created.path);
        localStorage.setItem(lastNoteKey(activeVaultRef.current || activeVault), created.path);
        rememberRecentNote(created.path);
        if (window.innerWidth < 768) {
          setLeftOpen(false);
        }
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : t('errors.createNote'));
      }
    },
    [activeVault, refreshVault, rememberRecentNote, syncUrl],
  );

  const handleCreateNote = useCallback(
    (folder?: string, suggestedName?: string) => {
      if (suggestedName) {
        void createNoteAt(folder, suggestedName);
        return;
      }
      setModal({
        kind: 'prompt',
        title: t('modals.newNoteTitle'),
        description: folder
          ? t('modals.insideFolder', { folder })
          : t('modals.atVaultRoot'),
        placeholder: t('modals.noteNamePlaceholder'),
        defaultValue: '',
        confirmLabel: t('modals.create'),
        onConfirm: (name) => void createNoteAt(folder, name),
      });
    },
    [createNoteAt, t],
  );

  const handleCreateFolder = useCallback(
    (parent?: string) => {
      setModal({
        kind: 'prompt',
        title: t('modals.newFolderTitle'),
        description: parent
          ? t('modals.insideFolder', { folder: parent })
          : t('modals.atVaultRoot'),
        placeholder: t('modals.folderNamePlaceholder'),
        defaultValue: '',
        confirmLabel: t('modals.create'),
        onConfirm: (name) => {
          const rel = parent ? `${parent}/${name}` : name;
          void api
            .createFolder(rel)
            .then(async () => {
              if (settings.folderNotesEnabled && settings.folderNotesAutoCreate) {
                await api.createNote(folderNotePath(rel), `# ${name}\n`).catch(() => undefined);
              }
            })
            .then(() => refreshVault())
            .catch((err) =>
              setStatusError(err instanceof Error ? err.message : t('errors.createFolder')),
            );
        },
      });
    },
    [refreshVault, settings.folderNotesEnabled, settings.folderNotesAutoCreate, t],
  );

  const handleCreateFolderNote = useCallback(
    (folder: string) => {
      const path = folderNotePath(folder);
      const name = folder.split('/').pop() ?? folder;
      void api
        .createNote(path, `# ${name}\n`)
        .catch(() => undefined)
        .then(() => refreshVault())
        .then(() => openNote(path))
        .catch((err) =>
          setStatusError(err instanceof Error ? err.message : t('errors.createNote')),
        );
    },
    [refreshVault, openNote, t],
  );

  const handleDuplicateNote = useCallback(
    async (node: TreeNode) => {
      if (readOnly || node.type !== 'note') return;
      try {
        const source = await api.getNote(node.path);
        const lastSlash = node.path.lastIndexOf('/');
        const folder = lastSlash >= 0 ? node.path.slice(0, lastSlash) : '';
        const fileName = lastSlash >= 0 ? node.path.slice(lastSlash + 1) : node.path;
        const stem = fileName.replace(/\.md$/i, '');
        const existing = new Set(notes.map((n) => n.path.toLowerCase()));
        let copyPath = '';
        for (let i = 1; i <= 50; i += 1) {
          const suffix = i === 1 ? ' copy' : ` copy ${i}`;
          const candidate = folder ? `${folder}/${stem}${suffix}.md` : `${stem}${suffix}.md`;
          if (!existing.has(candidate.toLowerCase())) {
            copyPath = candidate;
            break;
          }
        }
        if (!copyPath) {
          copyPath = folder ? `${folder}/${stem} ${Date.now()}.md` : `${stem} ${Date.now()}.md`;
        }
        await api.createNote(copyPath, source.content);
        await refreshVault();
        await openNote(copyPath);
        notify(t('notices.duplicatedNote', { path: copyPath }));
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : t('errors.duplicateNote'));
      }
    },
    [notes, notify, openNote, readOnly, refreshVault, t],
  );

  const handleRename = useCallback(
    (node: TreeNode) => {
      setModal({
        kind: 'prompt',
        title:
          node.type === 'note' ? t('modals.renameNoteTitle') : t('modals.renameFolderTitle'),
        placeholder:
          node.type === 'note'
            ? t('modals.newNotePathPlaceholder')
            : t('modals.newFolderPathPlaceholder'),
        defaultValue: renameDefaultName(node.path, node.type === 'note'),
        confirmLabel: t('modals.rename'),
        onConfirm: (nextRaw) => {
          const next = resolveRenamePath(node.path, nextRaw);
          if (!next) return;
          void (async () => {
            try {
              const res = await api.rename(node.path, next);
              await refreshVault();
              if (res.updated_links > 0) {
                notify(t('notices.renamedUpdatedLinks', { count: res.updated_links }));
              }
              if (activeNote?.path === node.path) {
                await openNote(res.new_path);
              } else if (
                node.type === 'folder' &&
                activeNote?.path.startsWith(`${node.path}/`)
              ) {
                const updatedPath = `${res.new_path}${activeNote.path.slice(node.path.length)}`;
                await openNote(updatedPath);
              }
            } catch (err) {
              setStatusError(err instanceof Error ? err.message : t('errors.renameItem'));
            }
          })();
        },
      });
    },
    [activeNote, notify, openNote, refreshVault],
  );

  const performMove = useCallback(
    async (sourcePath: string, newPath: string, conflict?: 'fail' | 'replace' | 'keep-both') => {
      const res = await api.rename(sourcePath, newPath, conflict);
      await refreshVault();
      if (activeNote?.path === sourcePath) {
        await openNote(res.new_path);
      } else if (activeNote?.path.startsWith(`${sourcePath}/`)) {
        const updatedPath = `${res.new_path}${activeNote.path.slice(sourcePath.length)}`;
        await openNote(updatedPath);
      }
      setUndoMove({ from: sourcePath, to: res.new_path });
      if (res.updated_links > 0) {
        notify(t('notices.movedUpdatedLinks', { count: res.updated_links }));
      } else {
        notify(t('notices.movedItem', { path: res.new_path }));
      }
      return res;
    },
    [activeNote, notify, openNote, refreshVault, t],
  );

  const moveWithRename = useCallback(
    (sourcePath: string, targetFolder: string, name: string, next: string) => {
      const withExt = /\.[A-Za-z0-9]+$/.test(next)
        ? next
        : name.toLowerCase().endsWith('.md')
          ? `${next}.md`
          : next;
      const newRel = targetFolder ? `${targetFolder}/${withExt}` : withExt;
      void performMove(sourcePath, newRel).catch((err) =>
        setStatusError(err instanceof Error ? err.message : t('errors.moveItem')),
      );
    },
    [performMove, t],
  );

  const handleMove = useCallback(
    async (sourcePath: string, targetFolder: string) => {
      const name = sourcePath.split('/').pop() ?? sourcePath;
      const newPath = targetFolder ? `${targetFolder}/${name}` : name;
      if (newPath === sourcePath) return;
      try {
        await performMove(sourcePath, newPath);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (!msg.toLowerCase().includes('already exists')) {
          setStatusError(msg || t('errors.moveItem'));
          return;
        }
        const baseName = name.replace(/\.md$/i, '');
        setModal({
          kind: 'pick',
          title: t('modals.moveCollisionTitle', { name }),
          description: t('modals.moveCollisionDesc', { path: newPath }),
          options: [
            {
              label: t('modals.collisionReplace'),
              detail: t('modals.collisionReplaceDetail'),
              value: 'replace',
            },
            {
              label: t('modals.collisionKeepBoth'),
              detail: t('modals.collisionKeepBothDetail'),
              value: 'keep-both',
            },
            {
              label: t('modals.collisionRename'),
              detail: t('modals.collisionRenameDetail'),
              value: 'rename',
            },
          ],
          onPick: (choice) => {
            if (choice === 'replace' || choice === 'keep-both') {
              void performMove(sourcePath, newPath, choice).catch((e) =>
                setStatusError(e instanceof Error ? e.message : t('errors.moveItem')),
              );
              return;
            }
            setModal({
              kind: 'prompt',
              title: t('modals.collisionRenameTitle'),
              placeholder: t('modals.collisionRenamePlaceholder'),
              defaultValue: baseName,
              confirmLabel: t('modals.rename'),
              onConfirm: (next) => moveWithRename(sourcePath, targetFolder, name, next),
            });
          },
        });
      }
    },
    [moveWithRename, performMove, t],
  );

  const handleImportFiles = useCallback(
    async (files: File[], targetFolder: string) => {
      if (readOnly || files.length === 0) return;
      const baseId = Date.now();
      setImportRows(
        files.map((file, idx) => ({ id: baseId + idx, name: file.name, status: 'uploading' as const })),
      );
      let imported = 0;
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const id = baseId + i;
        const kind = importKind(file.name);
        let status: 'done' | 'skipped' | 'error' = 'done';
        if (kind === 'unsupported') {
          status = 'skipped';
        } else {
          try {
            if (kind === 'note') {
              const content = await file.text();
              const rel = targetFolder ? `${targetFolder}/${file.name}` : file.name;
              await api.createNote(rel, content);
            } else {
              await api.uploadAttachment(file, targetFolder || settings.attachmentsFolder);
            }
            imported += 1;
          } catch {
            status = 'error';
          }
        }
        setImportRows((prev) =>
          prev ? prev.map((row) => (row.id === id ? { ...row, status } : row)) : prev,
        );
      }
      if (imported > 0) await refreshVault();
    },
    [readOnly, refreshVault, settings.attachmentsFolder],
  );

  const handleUndoMove = useCallback(async () => {
    if (!undoMove) return;
    try {
      const res = await api.rename(undoMove.to, undoMove.from);
      setUndoMove(null);
      await refreshVault();
      if (activeNote?.path === undoMove.to) {
        await openNote(res.new_path);
      } else if (activeNote?.path.startsWith(`${undoMove.to}/`)) {
        await openNote(`${res.new_path}${activeNote.path.slice(undoMove.to.length)}`);
      }
      notify(t('notices.moveUndone'));
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : t('errors.moveItem'));
    }
  }, [activeNote, notify, openNote, refreshVault, t, undoMove]);

  const handleOpenDailyNote = useCallback(async (targetDateStr?: string) => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const dateStr = targetDateStr ?? `${yyyy}-${mm}-${dd}`;
    const folder = settings.dailyFolder.trim().replace(/^\/+|\/+$/g, '') || 'Daily';
    const [dYear, dMonth] = dateStr.split('-');
    const relPath =
      settings.dailyDateFormat === 'YYYY/MM/YYYY-MM-DD' && dYear && dMonth
        ? `${folder}/${dYear}/${dMonth}/${dateStr}.md`
        : `${folder}/${dateStr}.md`;
    const exists = notes.some((n) => n.path.toLowerCase() === relPath.toLowerCase());
    if (exists) {
      await openNote(relPath);
      return;
    }
    if (readOnly) {
      setStatusError(t('errors.dailyReadOnly', { date: dateStr }));
      return;
    }
    let content = `---\ntags: [daily]\ndate: ${dateStr}\n---\n# ${dateStr}\n\n## Tasks\n- [ ] \n\n## Notes\n\n`;
    if (settings.dailyTemplate) {
      try {
        const tpl = await api.getNote(settings.dailyTemplate);
        content = tpl.content.replace(/\{\{\s*date\s*\}\}/gi, dateStr);
      } catch {
        // Fallback to default daily note template if configured template was deleted
      }
    }
    try {
      const created = await api.createNote(relPath, content);
      await refreshVault();
      setActiveNote(created);
      setDraft(created.content);
      setSaveState('saved');
      setLastSavedAt(created.mtime ? created.mtime * 1000 : null);
      setShowGraph(false);
      setShowCalendar(false);
      setOpenTabs((prev) => (prev.includes(created.path) ? prev : [...prev, created.path]));
      syncUrl(activeVaultRef.current || activeVault, created.path);
      localStorage.setItem(lastNoteKey(activeVaultRef.current || activeVault), created.path);
      rememberRecentNote(created.path);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : t('errors.createDailyNote'));
    }
  }, [
    notes,
    openNote,
    readOnly,
    refreshVault,
    settings.dailyDateFormat,
    settings.dailyFolder,
    settings.dailyTemplate,
    rememberRecentNote,
    syncUrl,
    t,
  ]);

  const handleCreateFromTemplate = useCallback(
    (tpl: TemplateItem, folder?: string) => {
      setModal({
        kind: 'prompt',
        title: t('modals.fromTemplateTitle', { title: tpl.title }),
        description: folder
          ? t('modals.insideFolder', { folder })
          : t('modals.atVaultRoot'),
        placeholder: t('modals.noteNamePlaceholder'),
        defaultValue: '',
        confirmLabel: t('modals.create'),
        onConfirm: (cleanName) => {
          void (async () => {
            const title = cleanName.split('/').pop()?.replace(/\.md$/i, '') ?? cleanName;
            const targetPath = folder ? `${folder}/${cleanName}` : cleanName;
            const now = new Date();
            const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
            try {
              const tplDetail = await api.getNote(tpl.path);
              const body = tplDetail.content
                .replace(/\{\{date\}\}/g, dateStr)
                .replace(/\{\{title\}\}/g, title);
              const created = await api.createNote(targetPath, body);
              await refreshVault();
              setActiveNote(created);
              setDraft(created.content);
              setSaveState('saved');
              setLastSavedAt(created.mtime ? created.mtime * 1000 : null);
              setShowGraph(false);
              setShowCalendar(false);
              setOpenTabs((prev) => (prev.includes(created.path) ? prev : [...prev, created.path]));
              syncUrl(activeVaultRef.current || activeVault, created.path);
              localStorage.setItem(lastNoteKey(activeVaultRef.current || activeVault), created.path);
              rememberRecentNote(created.path);
              if (window.innerWidth < 768) {
                setLeftOpen(false);
              }
            } catch (err) {
              setStatusError(
                err instanceof Error ? err.message : t('errors.createFromTemplate'),
              );
            }
          })();
        },
      });
    },
    [activeVault, refreshVault, rememberRecentNote, syncUrl, t],
  );

  const toggleAllFolders = useCallback(() => {
    const nextCollapsed = !foldersCollapsed;
    setFoldersCollapsed(nextCollapsed);
    setExpandSignal((prev) => ({
      mode: nextCollapsed ? 'collapse' : 'expand',
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, [foldersCollapsed]);

  const handleUploadFile = useCallback(
    async (file: File): Promise<string | null> => {
      try {
        const prepared = await maybeCompressImage(file, settings.compressPastedImages);
        const res = await api.uploadAttachment(prepared, settings.attachmentsFolder);
        notify(t('notices.uploaded', { filename: res.filename }));
        return res.path;
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : t('errors.uploadFile'));
        return null;
      }
    },
    [notify, settings.attachmentsFolder, settings.compressPastedImages, t],
  );

  const handleDelete = useCallback(
    (node: TreeNode) => {
      setModal({
        kind: 'confirm',
        title:
          node.type === 'folder'
            ? t('modals.moveFolderToTrashTitle')
            : t('modals.moveNoteToTrashTitle'),
        description:
          node.type === 'folder'
            ? t('modals.moveFolderToTrashDesc', { path: node.path })
            : t('modals.moveNoteToTrashDesc', { path: node.path }),
        confirmLabel: t('modals.moveToTrash'),
        danger: true,
        onConfirm: () => {
          void (async () => {
            try {
              if (node.type === 'folder') {
                await api.deleteFolder(node.path);
              } else {
                await api.deleteNote(node.path);
              }
              const remaining = await refreshVault();
              if (
                activeNote &&
                (activeNote.path === node.path ||
                  activeNote.path.startsWith(`${node.path}/`))
              ) {
                if (remaining.length > 0) {
                  await openNote(remaining[0].path);
                } else {
                  setActiveNote(null);
                  setDraft('');
                }
              }
            } catch (err) {
              setStatusError(err instanceof Error ? err.message : t('errors.deleteItem'));
            }
          })();
        },
      });
    },
    [activeNote, openNote, refreshVault],
  );

  const moveMany = useCallback(
    async (paths: string[], targetFolder: string) => {
      const parentOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
      const sources = normalizeSources(paths).filter((p) => {
        if (targetFolder && (targetFolder === p || targetFolder.startsWith(`${p}/`))) return false;
        return parentOf(p) !== targetFolder;
      });
      if (sources.length === 0) return;
      if (sources.length === 1) {
        await handleMove(sources[0], targetFolder);
        setSelectedPaths([]);
        return;
      }
      const moved: Array<{ from: string; to: string }> = [];
      const collisions: string[] = [];
      let failed = 0;
      const run = async (src: string, conflict?: 'replace' | 'keep-both') => {
        const name = src.split('/').pop() ?? src;
        const dest = targetFolder ? `${targetFolder}/${name}` : name;
        try {
          const res = await api.rename(src, dest, conflict);
          moved.push({ from: src, to: res.new_path });
        } catch (err) {
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (!conflict && msg.includes('already exists')) collisions.push(src);
          else failed += 1;
        }
      };
      const finish = async () => {
        await refreshVault();
        if (activeNote) {
          for (const m of moved) {
            if (activeNote.path === m.from) {
              await openNote(m.to);
              break;
            }
            if (activeNote.path.startsWith(`${m.from}/`)) {
              await openNote(`${m.to}${activeNote.path.slice(m.from.length)}`);
              break;
            }
          }
        }
        setUndoMove(null);
        setSelectedPaths([]);
        if (moved.length > 0) {
          notify(t('notices.movedMany', { count: moved.length }));
        }
        if (failed > 0) setStatusError(t('errors.moveSomeFailed', { count: failed }));
      };
      for (const src of sources) await run(src);
      if (collisions.length === 0) {
        await finish();
        return;
      }
      setModal({
        kind: 'pick',
        title: t('modals.moveManyCollisionTitle', { count: collisions.length }),
        description: t('modals.moveManyCollisionDesc'),
        options: [
          {
            label: t('modals.collisionReplace'),
            detail: t('modals.collisionReplaceDetail'),
            value: 'replace',
          },
          {
            label: t('modals.collisionKeepBoth'),
            detail: t('modals.collisionKeepBothDetail'),
            value: 'keep-both',
          },
          {
            label: t('modals.moveManySkip'),
            detail: t('modals.moveManySkipDetail'),
            value: 'skip',
          },
        ],
        onPick: (choice) => {
          void (async () => {
            if (choice === 'replace' || choice === 'keep-both') {
              for (const src of collisions) await run(src, choice);
            }
            await finish();
          })();
        },
      });
    },
    [activeNote, handleMove, notify, openNote, refreshVault, t],
  );

  const trashMany = useCallback(
    (paths: string[]) => {
      const types = new Map<string, TreeNode['type']>();
      const walk = (items: TreeNode[]) => {
        for (const n of items) {
          types.set(n.path, n.type);
          if (n.children) walk(n.children);
        }
      };
      walk(tree);
      const sources = normalizeSources(paths).filter((p) => types.has(p));
      if (sources.length === 0) return;
      setModal({
        kind: 'confirm',
        title: t('modals.trashManyTitle', { count: sources.length }),
        description: t('modals.trashManyDesc', { count: sources.length }),
        confirmLabel: t('modals.moveToTrash'),
        danger: true,
        onConfirm: () => {
          void (async () => {
            let failed = 0;
            for (const p of sources) {
              try {
                if (types.get(p) === 'folder') await api.deleteFolder(p);
                else await api.deleteNote(p);
              } catch {
                failed += 1;
              }
            }
            const remaining = await refreshVault();
            setSelectedPaths([]);
            if (
              activeNote &&
              sources.some((p) => activeNote.path === p || activeNote.path.startsWith(`${p}/`))
            ) {
              if (remaining.length > 0) await openNote(remaining[0].path);
              else {
                setActiveNote(null);
                setDraft('');
              }
            }
            if (failed > 0) setStatusError(t('errors.deleteSomeFailed', { count: failed }));
            else notify(t('notices.trashedMany', { count: sources.length }));
          })();
        },
      });
    },
    [activeNote, notify, openNote, refreshVault, t, tree],
  );

  const handleOpenWikilink = useCallback(
    async (target: string, resolvedPath?: string, heading?: string) => {
      // Same-note heading link: [[#Heading]]
      if (!target.trim() && heading) {
        const preview = document.querySelector('.markdown-preview');
        if (preview) {
          const headings = Array.from(preview.querySelectorAll('h1, h2, h3, h4, h5, h6'));
          const match = headings.find(
            (h) => (h.textContent ?? '').trim().toLowerCase() === heading.toLowerCase(),
          );
          match?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }

      // Check for duplicate titles across folders when target has no folder path
      const cleaned = target.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      const hasSlash = cleaned.includes('/');
      const stem = cleaned.replace(/\.md$/i, '').toLowerCase();
      if (!hasSlash) {
        const matches = notes.filter((n) => n.title.toLowerCase() === stem);
        if (matches.length > 1) {
          setModal({
            kind: 'pick',
            title: t('modals.multipleNotesMatchTitle', { target }),
            description: t('modals.multipleNotesMatchDesc'),
            options: matches.map((m) => ({
              label: m.title,
              detail: m.folder || 'root',
              value: m.path,
            })),
            onPick: (picked) => {
              void openNote(picked).then(() => {
                if (heading) window.setTimeout(() => handleJumpToHeading(heading), 80);
              });
            },
          });
          return;
        }
      }

      if (resolvedPath) {
        await openNote(resolvedPath);
        if (heading) {
          window.setTimeout(() => handleJumpToHeading(heading), 80);
        }
        return;
      }

      if (readOnly) {
        setStatusError(t('errors.missingNoteReadOnly', { target }));
        return;
      }

      setModal({
        kind: 'confirm',
        title: t('modals.createMissingTitle'),
        description: t('modals.createMissingDesc', { target }),
        confirmLabel: t('modals.createNote'),
        onConfirm: () => void createNoteAt(undefined, target),
      });
    },
    [createNoteAt, notes, openNote, readOnly],
  );

  const handleSelectTag = useCallback((tag: string) => {
    setSelectedTag(tag);
    setSidebarTab('tags');
    setLeftOpen(true);
  }, []);

  const handleSelectVault = useCallback(
    async (name: string) => {
      // Save pending edits into the vault being left before switching the
      // server-side active vault; a queued save cannot cross vaults.
      const prevPath = latestPathRef.current;
      if (prevPath && (pendingSaveRef.current || saveTimerRef.current !== null)) {
        const pending = pendingSaveRef.current;
        await flushSave(
          prevPath,
          pending?.path === prevPath ? pending.content : latestDraftRef.current,
          false,
          pending?.path === prevPath ? pending.mtime : undefined,
        );
      }
      try {
        await api.selectVault(name);
        setActiveNote(null);
        setDraft('');
        setShowGraph(false);
        setOpenTabs([]);
        setTasksList([]);
        setSearchResults([]);
        setSearchQuery('');
        setSelectedTag(null);
        setConflict(null);
        setStatusError(null);
        const list = await refreshVault(true);
        if (sidebarTab === 'tasks') {
          void refreshTasks(showCompletedTasks);
        }
        const settingsRes = await api.getSettings().catch(() => null);
        if (settingsRes?.settings && Object.keys(settingsRes.settings).length > 0) {
          setSettings((prev) => mergeVaultSettings(prev, settingsRes.settings));
        }
        if (list.length > 0) {
          const last = localStorage.getItem(lastNoteKey(name));
          const targetPath =
            (last ? list.find((n) => n.path === last)?.path : undefined) ??
            list.find((n) => n.title.toLowerCase() === 'welcome')?.path ??
            list[0].path;
          syncUrl(name, targetPath);
          await openNote(targetPath, false);
        } else {
          syncUrl(name, null);
        }
        notify(t('notices.switchedVault', { name }));
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : t('errors.switchVault'));
      }
    },
    [flushSave, notify, openNote, refreshTasks, refreshVault, showCompletedTasks, sidebarTab, syncUrl],
  );

  const handleCreateVault = useCallback(() => {
    setModal({
      kind: 'prompt',
      title: t('modals.newVaultTitle'),
      description: t('modals.newVaultDesc'),
      placeholder: t('modals.vaultNamePlaceholder'),
      defaultValue: '',
      confirmLabel: t('modals.createVault'),
      onConfirm: (name) => {
        void (async () => {
          try {
            await api.createVault(name);
            setActiveNote(null);
            setDraft('');
            setShowGraph(false);
            setOpenTabs([]);
            setTasksList([]);
            setSearchResults([]);
            setSearchQuery('');
            setSelectedTag(null);
            setConflict(null);
            const list = await refreshVault(true);
            if (sidebarTab === 'tasks') {
              void refreshTasks(showCompletedTasks);
            }
            if (list.length > 0) {
              syncUrl(name, list[0].path);
              await openNote(list[0].path, false);
            } else {
              syncUrl(name, null);
            }
            notify(t('notices.createdVault', { name }));
          } catch (err) {
            setStatusError(err instanceof Error ? err.message : t('errors.createVault'));
          }
        })();
      },
    });
  }, [notify, openNote, refreshTasks, refreshVault, showCompletedTasks, sidebarTab, syncUrl]);

  const reloadActiveVaultAfterChange = useCallback(
    async (newActive: string) => {
      setActiveNote(null);
      setDraft('');
      setShowGraph(false);
      setOpenTabs([]);
      setTasksList([]);
      setSearchResults([]);
      setSearchQuery('');
      setSelectedTag(null);
      setConflict(null);
      const list = await refreshVault();
      if (sidebarTab === 'tasks') {
        void refreshTasks(showCompletedTasks);
      }
      if (list.length > 0) {
        const targetPath =
          list.find((n) => n.title.toLowerCase() === 'welcome')?.path ?? list[0].path;
        syncUrl(newActive, targetPath, true);
        await openNote(targetPath, false);
      } else {
        syncUrl(newActive, null, true);
      }
    },
    [openNote, refreshTasks, refreshVault, showCompletedTasks, sidebarTab, syncUrl],
  );

  const handleRenameVault = useCallback(
    (oldName: string) => {
      setModal({
        kind: 'prompt',
        title: t('modals.renameVaultTitle', { name: oldName }),
        description: t('modals.renameVaultDesc'),
        placeholder: t('modals.newVaultNamePlaceholder'),
        defaultValue: oldName,
        confirmLabel: t('modals.rename'),
        onConfirm: (nextRaw) => {
          const newName = nextRaw.trim();
          if (!newName || newName === oldName) return;
          void (async () => {
            try {
              const res = await api.renameVault(oldName, newName);
              setVaults(res.vaults);
              setActiveVault(res.active);
              if (oldName === activeVault) {
                syncUrl(res.active, activeNote?.path ?? null, true);
              }
              notify(t('notices.renamedVault', { oldName, newName }));
            } catch (err) {
              setStatusError(err instanceof Error ? err.message : t('errors.renameVault'));
            }
          })();
        },
      });
    },
    [activeNote?.path, activeVault, notify, syncUrl],
  );

  const handleCloseVault = useCallback(
    (name: string) => {
      void (async () => {
        try {
          const wasActive = name === activeVault;
          const res = await api.closeVault(name);
          setVaults(res.vaults);
          setActiveVault(res.active);
          if (wasActive) {
            await reloadActiveVaultAfterChange(res.active);
          }
          notify(t('notices.closedVault', { name }));
        } catch (err) {
          setStatusError(err instanceof Error ? err.message : t('errors.closeVault'));
        }
      })();
    },
    [activeVault, notify, reloadActiveVaultAfterChange],
  );

  const handleOpenFolderVault = useCallback(
    async (path: string) => {
      const res = await api.openVault(path);
      setVaults(res.vaults);
      setActiveVault(res.active);
      setOpenFolderModal(false);
      await reloadActiveVaultAfterChange(res.active);
      notify(t('openFolder.opened', { name: res.active }));
    },
    [notify, reloadActiveVaultAfterChange, t],
  );

  const handleDeleteVault = useCallback(
    (name: string) => {
      setModal({
        kind: 'confirm',
        title: t('modals.deleteVaultTitle', { name }),
        description: t('modals.deleteVaultDesc', { name }),
        confirmLabel: t('modals.deleteVault'),
        danger: true,
        onConfirm: () => {
          void (async () => {
            try {
              const wasActive = name === activeVault;
              const res = await api.deleteVault(name);
              setVaults(res.vaults);
              setActiveVault(res.active);
              if (wasActive) {
                await reloadActiveVaultAfterChange(res.active);
              }
              notify(t('notices.deletedVault', { name }));
            } catch (err) {
              setStatusError(err instanceof Error ? err.message : t('errors.deleteVault'));
            }
          })();
        },
      });
    },
    [activeVault, notify, reloadActiveVaultAfterChange],
  );

  const handleLinkMention = useCallback(
    async (sourcePath: string, targetTitle: string) => {
      try {
        const src = await api.getNote(sourcePath);
        const escaped = targetTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(?<!\\[)\\b${escaped}\\b(?!\\])`, 'i');
        const updated = src.content.replace(re, (m) => `[[${m}]]`);
        if (updated === src.content) return;
        await api.saveNote(sourcePath, updated);
        await refreshVault();
        if (activeNote) {
          const refreshed = await api.getNote(activeNote.path);
          setActiveNote(refreshed);
        }
        notify(t('notices.linkedMention', { title: src.title }));
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : t('errors.linkMention'));
      }
    },
    [activeNote, notify, refreshVault],
  );

  const handleJumpToHeading = useCallback((headingText: string) => {
    const preview = document.querySelector('.markdown-preview');
    if (!preview) return;
    const headings = Array.from(preview.querySelectorAll('h1, h2, h3, h4, h5, h6'));
    const match = headings.find(
      (h) => (h.textContent ?? '').trim().toLowerCase() === headingText.toLowerCase(),
    );
    if (match) {
      match.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleToggleGlobalTask = useCallback(
    async (path: string, line: number) => {
      try {
        await api.toggleTask(path, line);
        // Keep toggled task visible with strikethrough until tab/filter refresh
        setTasksList((prev) =>
          prev.map((t) =>
            t.path === path && t.line === line ? { ...t, checked: !t.checked } : t,
          ),
        );
        if (activeNote?.path === path) {
          const refreshed = await api.getNote(path);
          setActiveNote(refreshed);
          setDraft(refreshed.content);
        }
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : t('errors.toggleTask'));
      }
    },
    [activeNote],
  );

  const copyToClipboard = useCallback(
    async (text: string, successKey: string, vars?: Record<string, string>) => {
      try {
        await navigator.clipboard.writeText(text);
        notify(vars ? t(successKey, vars) : t(successKey));
      } catch {
        setStatusError(t('errors.copyFailed'));
      }
    },
    [notify, t],
  );

  const handleReindex = useCallback(async () => {
    setReindexing(true);
    try {
      await api.reindex();
      await refreshVault(true);
      if (activeNote) {
        const refreshed = await api.getNote(activeNote.path);
        setActiveNote(refreshed);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : t('errors.reindexVault'));
    } finally {
      setReindexing(false);
    }
  }, [activeNote, refreshVault]);

  const syncViewUrl = useCallback((view: 'calendar' | 'graph') => {
    const params = new URLSearchParams(window.location.search);
    const v = activeVaultRef.current;
    if (v) params.set('vault', v);
    params.delete('note');
    params.set('view', view);
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.pushState(null, '', nextUrl);
  }, []);

  const openGraphTab = useCallback(() => {
    setOpenTabs((prev) => (prev.includes(GRAPH_TAB_ID) ? prev : [...prev, GRAPH_TAB_ID]));
    setShowCalendar(false);
    setShowGraph(true);
    syncViewUrl('graph');
  }, [syncViewUrl]);

  const openCalendarTab = useCallback(() => {
    setOpenTabs((prev) => (prev.includes(CALENDAR_TAB_ID) ? prev : [...prev, CALENDAR_TAB_ID]));
    setShowGraph(false);
    setShowCalendar(true);
    syncViewUrl('calendar');
  }, [syncViewUrl]);

  const activateTab = useCallback(
    (tabPath: string) => {
      if (isGraphTab(tabPath)) {
        openGraphTab();
      } else if (isCalendarTab(tabPath)) {
        openCalendarTab();
      } else {
        void openNote(tabPath);
      }
    },
    [openCalendarTab, openGraphTab, openNote],
  );

  const handleCloseTab = useCallback(
    (tabPath: string) => {
      if (!isSpecialTab(tabPath)) {
        closedTabsRef.current = pushClosedTab(closedTabsRef.current, tabPath);
      }
      setOpenTabs((prev) => {
        const idx = prev.indexOf(tabPath);
        const next = prev.filter((p) => p !== tabPath);
        const wasActive =
          (isGraphTab(tabPath) && showGraph) ||
          (isCalendarTab(tabPath) && showCalendar) ||
          (!showGraph && !showCalendar && activeNote?.path === tabPath);
        if (wasActive) {
          const fallback = next[Math.max(0, idx - 1)] ?? next[0];
          if (fallback) {
            activateTab(fallback);
          } else {
            setShowGraph(false);
            setShowCalendar(false);
            setActiveNote(null);
            setDraft('');
          }
        }
        return next;
      });
    },
    [activateTab, activeNote, showCalendar, showGraph],
  );

  const handleCloseOtherTabs = useCallback(
    (keepPath: string) => {
      const { kept, closed } = closeOtherTabs(openTabs, keepPath);
      if (closed.length === 0) return;
      closedTabsRef.current = pushClosedTabs(closedTabsRef.current, closed);
      setOpenTabs(kept);
      if (activeNote?.path !== keepPath) {
        void openNote(keepPath);
      }
    },
    [activeNote, openNote, openTabs],
  );

  const handleCloseTabsToRight = useCallback(
    (targetPath: string) => {
      const { kept, closed } = closeTabsToRight(openTabs, targetPath);
      if (closed.length === 0) return;
      closedTabsRef.current = pushClosedTabs(closedTabsRef.current, closed);
      setOpenTabs(kept);
      if (activeNote && closed.includes(activeNote.path)) {
        void openNote(targetPath);
      }
    },
    [activeNote, openNote, openTabs],
  );

  const handleCloseAllTabs = useCallback(() => {
    if (openTabs.length === 0) return;
    closedTabsRef.current = pushClosedTabs(closedTabsRef.current, openTabs);
    setOpenTabs([]);
    setActiveNote(null);
    setDraft('');
  }, [openTabs]);

  const handleCommitTitleRename = useCallback(async () => {
    setEditingTitle(false);
    if (!activeNote || readOnly) return;
    const cleaned = titleDraft.trim().replace(/\.md$/i, '');
    if (!cleaned || cleaned === activeNote.title) return;
    const newPath = activeNote.folder ? `${activeNote.folder}/${cleaned}.md` : `${cleaned}.md`;
    try {
      const res = await api.rename(activeNote.path, newPath);
      setOpenTabs((prev) => prev.map((p) => (p === activeNote.path ? res.new_path : p)));
      await refreshVault();
      await openNote(res.new_path);
      if (res.updated_links > 0) {
        notify(t('notices.renamedUpdatedLinks', { count: res.updated_links }));
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : t('errors.renameNote'));
    }
  }, [activeNote, notify, openNote, readOnly, refreshVault, titleDraft]);

  const startResizeLeft = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = leftWidth;
      const onMove = (ev: PointerEvent) => {
        const w = Math.round(Math.max(190, Math.min(420, startW + (ev.clientX - startX))));
        setLeftWidth(w);
        try {
          localStorage.setItem(LS_LEFT_WIDTH, String(w));
        } catch {
          // ignore
        }
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [leftWidth],
  );

  const startResizeRight = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = rightWidth;
      const onMove = (ev: PointerEvent) => {
        const w = Math.round(Math.max(220, Math.min(460, startW - (ev.clientX - startX))));
        setRightWidth(w);
        try {
          localStorage.setItem(LS_RIGHT_WIDTH, String(w));
        } catch {
          // ignore
        }
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [rightWidth],
  );

  const syncScrollPane = useCallback(
    (source: 'editor' | 'preview', target: HTMLElement | null, ratio: number) => {
      if (!target) return;
      if (scrollSyncSourceRef.current && scrollSyncSourceRef.current !== source) return;
      const max = target.scrollHeight - target.clientHeight;
      if (max <= 0) return;
      scrollSyncSourceRef.current = source;
      target.scrollTop = ratio * max;
      if (scrollSyncTimerRef.current !== null) {
        window.clearTimeout(scrollSyncTimerRef.current);
      }
      scrollSyncTimerRef.current = window.setTimeout(() => {
        scrollSyncSourceRef.current = null;
        scrollSyncTimerRef.current = null;
      }, 60);
    },
    [],
  );

  const handleEditorScrollRatio = useCallback(
    (ratio: number) => syncScrollPane('editor', previewScrollRef.current, ratio),
    [syncScrollPane],
  );

  const handlePreviewScrollRatio = useCallback(
    (ratio: number) => syncScrollPane('preview', editorScrollRef.current, ratio),
    [syncScrollPane],
  );

  const availableImages = useMemo(() => {
    const images: string[] = [];
    const walk = (nodes: TreeNode[]) => {
      for (const node of nodes) {
        if (node.type === 'attachment' && node.is_image) {
          images.push(node.path);
        } else if (node.children) {
          walk(node.children);
        }
      }
    };
    walk(tree);
    return images;
  }, [tree]);

  const wordStats = useMemo(() => {
    const stripped = draft.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').trim();
    if (!stripped) return { words: 0, chars: 0, mins: 0 };
    const words = stripped.split(/\s+/).filter(Boolean).length;
    return { words, chars: stripped.length, mins: Math.max(1, Math.ceil(words / 220)) };
  }, [draft]);

  const handleFormatMarkdown = useCallback(() => {
    if (readOnly || !activeNote) return;
    const formatted = lintAndFormatMarkdown(draft);
    if (formatted === draft) {
      notify(t('notices.markdownAlreadyClean'));
      return;
    }
    handleDraftChange(formatted);
    notify(t('notices.markdownFormatted'));
  }, [activeNote, draft, handleDraftChange, notify, readOnly, t]);

  const handleReorderOutline = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (readOnly || !activeNote) return;
      const next = reorderOutlineSection(draft, fromIndex, toIndex);
      if (next !== draft) {
        handleDraftChange(next);
      }
    },
    [activeNote, draft, handleDraftChange, readOnly],
  );

  const paletteActions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [
      { id: 'daily', label: t('palette.openDailyNote'), detail: settings.dailyFolder, icon: 'daily', run: () => void handleOpenDailyNote() },
      { id: 'graph', label: t('palette.toggleGraph'), icon: 'graph', run: openGraphTab },
      { id: 'calendar', label: t('palette.toggleCalendar'), icon: 'daily', run: openCalendarTab },
      { id: 'tasks', label: t('palette.openTasks'), icon: 'tasks', run: () => { setSidebarTab('tasks'); setLeftOpen(true); } },
      { id: 'focus', label: t('palette.toggleFocus'), detail: 'Ctrl+\\', icon: 'live', run: () => { const open = !(leftOpen || rightOpen); setLeftOpen(open); setRightOpen(open); } },
      { id: 'theme', label: t('palette.switchTheme', { theme: settings.theme }), icon: 'theme', run: () => updateSettings({ theme: nextThemePref(settings.theme) }) },
      { id: 'live', label: t(settings.livePreview ? 'palette.disableLivePreview' : 'palette.enableLivePreview'), icon: 'live', run: () => updateSettings({ livePreview: !settings.livePreview }) },
      { id: 'settings', label: t('palette.openSettings'), detail: 'Ctrl+,', icon: 'settings', run: () => setSettingsOpen(true) },
      { id: 'reindex', label: t('palette.reindexVault'), icon: 'reindex', run: () => void handleReindex() },
    ];
    if (activeNote && !readOnly) {
      list.splice(5, 0, {
        id: 'format-markdown',
        label: t('palette.formatMarkdown'),
        detail: t('palette.formatMarkdownDetail'),
        icon: 'format',
        run: handleFormatMarkdown,
      });
    }
    if (!readOnly) {
      list.unshift({ id: 'new', label: t('palette.newNote'), icon: 'new', run: () => handleCreateNote() });
      if (multiVault) {
        list.push({ id: 'vault', label: t('palette.newVault'), icon: 'vault', run: handleCreateVault });
      }
    }
    return list;
  }, [
    activeNote,
    handleCreateNote,
    handleCreateVault,
    handleFormatMarkdown,
    handleOpenDailyNote,
    handleReindex,
    leftOpen,
    multiVault,
    openCalendarTab,
    openGraphTab,
    readOnly,
    rightOpen,
    settings.dailyFolder,
    settings.livePreview,
    settings.theme,
    t,
    updateSettings,
  ]);

  const activeTagObj = selectedTag
    ? tags.find((t) => t.tag.toLowerCase() === selectedTag.toLowerCase())
    : null;

  const visibleTree = useMemo(() => {
    if (!settings.hideAttachmentsFolder) return tree;
    const target = settings.attachmentsFolder.trim().replace(/^\/+|\/+$/g, '').toLowerCase();
    if (!target) return tree;
    return tree.filter((n) => !(n.type === 'folder' && n.path.toLowerCase() === target));
  }, [tree, settings.hideAttachmentsFolder, settings.attachmentsFolder]);

  if (!authReady) {
    return (
      <div
        className="flex h-screen w-screen items-center justify-center"
        style={{ background: 'var(--bg-base)', color: 'var(--text-muted)' }}
      >
        <div className="flex items-center gap-2.5 text-sm">
          <img src="/favicon.svg" alt="Rhyolite" className="h-6 w-6 animate-pulse" />
          <span>{t('app.loading')}</span>
        </div>
      </div>
    );
  }

  if ((authNeedsSetup || authEnabled) && !authenticated) {
    return (
      <LoginPage
        mode={authNeedsSetup ? 'register' : 'login'}
        allowRegistration={authAllowRegistration}
        theme={resolvedTheme}
        onToggleTheme={() =>
          updateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' })
        }
        onSuccess={(username, role, isNewRegistration) => {
          setAuthNeedsSetup(false);
          setAuthEnabled(true);
          setAuthUser(username);
          setAuthRole(role ?? null);
          setAuthenticated(true);
          if (isNewRegistration && !serverReadOnly) {
            setSamplePromptOpen(true);
          }
        }}
      />
    );
  }

  return (
    <div
      className="flex h-screen w-screen overflow-hidden"
      style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:shadow-lg"
        style={{ background: 'var(--accent)', color: '#fff' }}
      >
        {t('app.skipToMainContent')}
      </a>
      <div role="status" aria-live="polite" className="sr-only">
        {saveState === 'saving'
          ? t('app.savingAria')
          : saveState === 'saved' && activeNote
            ? t('app.savedAria', { title: activeNote.title })
            : statusNotice ?? ''}
      </div>
      {/* Left Sidebar (mobile slide-over drawer + desktop rail) */}
      {leftOpen && (
        <>
          <div
            className="fixed inset-0 z-30 bg-black/45 md:hidden"
            onClick={() => setLeftOpen(false)}
          />
          <aside
            className="group/sidebar fixed inset-y-0 left-0 z-40 flex h-full shrink-0 flex-col border-r md:relative md:inset-auto md:z-auto"
            style={{
              width: `${leftWidth}px`,
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
            }}
          >
            {/* Securo-style edge collapse pill (hover reveal) */}
            <button
              type="button"
              onClick={() => setLeftOpen(false)}
              title={t('app.collapseSidebarTitle')}
              aria-label={t('app.collapseSidebar')}
              className="hidden md:flex absolute -right-3 top-1/2 z-30 h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border opacity-0 shadow-sm transition-opacity hover:opacity-100 focus-visible:opacity-100 group-hover/sidebar:opacity-100"
              style={{
                background: 'var(--bg-sidebar)',
                borderColor: 'var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              <ChevronLeft size={13} />
            </button>
            {/* Resize handle */}
            <div
              onPointerDown={startResizeLeft}
              title={t('app.resizeSidebar')}
              className="hidden md:block absolute -right-1 inset-y-0 z-20 w-2 cursor-col-resize hover:bg-[var(--accent)]/25 transition-colors"
            />
          {/* Brand header (minimal h-12 rail) */}
          <div
            className="flex h-12 shrink-0 items-center justify-between gap-2 border-b px-4"
            style={{ borderColor: 'var(--border)' }}
          >
            <button
              type="button"
              onClick={() => {
                setShowGraph(false);
                setShowCalendar(false);
                setActiveNote(null);
                window.history.pushState(null, '', window.location.pathname);
              }}
              className="flex cursor-pointer items-center gap-2.5 rounded-md text-left transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              title="Home"
            >
              <img src="/favicon.svg" alt="Rhyolite" className="h-6 w-6 shrink-0" />
              <span className="text-[17px] font-bold tracking-tight">Rhyolite</span>
              <span
                className="rounded-md border px-1.5 py-0.5 text-[10px] font-medium"
                style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
              >
                v{APP_VERSION}
              </span>
            </button>
          </div>

          {/* Large Inspector-style navigation tabs */}
          <div
            className="flex shrink-0 items-stretch gap-1.5 border-b px-2 py-1.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div
              className="grid flex-1 grid-cols-4 gap-0.5 rounded-lg border p-0.5"
              style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
            >
              {(
                [
                  ['explorer', FolderOpen, t('sidebar.files')],
                  ['search', Search, t('sidebar.search')],
                  ['tags', Hash, t('sidebar.tags')],
                  ['tasks', CheckSquare, t('sidebar.tasks')],
                ] as const
              ).map(([tab, Icon, label]) => {
                const active = sidebarTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    title={label}
                    aria-label={label}
                    aria-pressed={active}
                    onClick={() => setSidebarTab(tab)}
                    className="inline-flex h-9 items-center justify-center rounded-md transition-all hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    style={{
                      background: active ? 'var(--bg-active)' : undefined,
                      color: active ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    <Icon size={18} />
                  </button>
                );
              })}
            </div>
            <div
              className="grid grid-cols-2 gap-0.5 rounded-lg border p-0.5"
              style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
            >
              <IconToggle
                pressed={showCalendar}
                onPressedChange={() => {
                  openCalendarTab();
                  if (window.innerWidth < 768) setLeftOpen(false);
                }}
                label={t('sidebar.calendar')}
                className="h-9 w-9 p-0"
              >
                <CalendarDays size={17} />
              </IconToggle>
              <IconToggle
                pressed={showGraph}
                onPressedChange={() => {
                  openGraphTab();
                  if (window.innerWidth < 768) setLeftOpen(false);
                }}
                label={t('sidebar.graph')}
                className="h-9 w-9 p-0"
              >
                <Network size={17} />
              </IconToggle>
            </div>
          </div>

          {/* Sidebar body */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {sidebarTab === 'explorer' && (
              <>
                {pinnedNotes.length > 0 && (
                  <div
                    className="mx-2 mb-1.5 border-b pb-2"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div>
                        <div
                          className="mb-1 flex items-center gap-1 px-1 text-[10px] font-semibold uppercase tracking-wider"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Pin size={10} />
                          {t('app.pinned')}
                        </div>
                        <div className="space-y-0.5">
                          {pinnedNotes.map((p) => {
                            const title = p.split('/').pop()?.replace(/\.md$/i, '') ?? p;
                            const isAct = activeNote?.path === p;
                            return (
                              <div key={p} className="group flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void openNote(p)}
                                  className="min-w-0 flex-1 truncate rounded-md px-2 py-1 text-left text-xs transition-colors hover:bg-[var(--bg-hover)]"
                                  style={{
                                    background: isAct ? 'var(--accent-surface)' : undefined,
                                    color: isAct ? 'var(--accent-fg)' : 'var(--text-primary)',
                                  }}
                                >
                                  {title}
                                </button>
                                <button
                                  type="button"
                                  title={t('app.unpinNote')}
                                  aria-label={t('app.unpinAria', { title })}
                                  onClick={() => togglePinNote(p)}
                                  className="rounded p-1 opacity-0 transition-opacity hover:bg-[var(--bg-hover)] group-hover:opacity-100"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <PinOff size={11} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                  </div>
                )}

                <FileTree
                  nodes={visibleTree}
                  activePath={activeNote?.path ?? null}
                  readOnly={readOnly}
                  expandSignal={expandSignal}
                  revealFolder={revealFolder}
                  onSelectNote={(p) => void openNote(p)}
                  onOpenAttachment={(node) => {
                    const url = `/api/attachment?path=${encodeURIComponent(node.path)}`;
                    if (node.is_image) {
                      setLightboxImage({ src: url, alt: node.path });
                    } else {
                      window.open(url, '_blank', 'noreferrer');
                    }
                  }}
                  onCreateNote={(folder) => void handleCreateNote(folder)}
                  onCreateFolder={(parent) => void handleCreateFolder(parent)}
                  folderNotes={{
                    enabled: settings.folderNotesEnabled,
                    hideInTree: settings.folderNotesHideInTree,
                  }}
                  onCreateFolderNote={handleCreateFolderNote}
                  templates={templates}
                  onCreateFromTemplate={(tpl, folder) =>
                    void handleCreateFromTemplate(tpl, folder)
                  }
                  onOpenDailyNote={() => void handleOpenDailyNote()}
                  onCollapseAllFolders={toggleAllFolders}
                  allFoldersCollapsed={foldersCollapsed}
                  emptyState={
                    <div className="space-y-3">
                      <p>{t('fileTree.empty')}</p>
                      <div className="mx-auto max-w-[220px] text-left">
                        <SidebarCreateTiles
                          readOnly={readOnly}
                          templates={templates}
                          onCreateNote={() => void handleCreateNote()}
                          onCreateFolder={() => void handleCreateFolder()}
                          onCreateFromTemplate={(tpl) => void handleCreateFromTemplate(tpl)}
                          onOpenDailyNote={() => void handleOpenDailyNote()}
                        />
                      </div>
                    </div>
                  }
                  onRename={(n) => void handleRename(n)}
                  onDuplicate={(n) => void handleDuplicateNote(n)}
                  onDelete={(n) => void handleDelete(n)}
                  onIgnoreFolder={handleIgnoreFolder}
                  onMove={(src, folder) => void handleMove(src, folder)}
                  onImportFiles={(files, folder) => void handleImportFiles(files, folder)}
                  selectedPaths={selectedPaths}
                  onSelectionChange={setSelectedPaths}
                  onMoveSelected={() => setMovePicker({ sources: selectedPaths })}
                  onTrashSelected={() => trashMany(selectedPaths)}
                  onMoveTo={(paths) => setMovePicker({ sources: paths })}
                  onCopyPath={(p) => void copyToClipboard(p, 'notices.copiedPath', { path: p })}
                />
              </>
            )}

            {sidebarTab === 'search' && (
              <SearchPanel
                query={searchQuery}
                results={searchResults}
                activeIndex={searchActiveIdx}
                caseSensitive={searchCaseSensitive}
                wholeWord={searchWholeWord}
                savedSearches={settings.savedSearches}
                readOnly={readOnly}
                onQueryChange={setSearchQuery}
                onCaseSensitiveChange={setSearchCaseSensitive}
                onWholeWordChange={setSearchWholeWord}
                onSaveSearch={(name) => {
                  const id = `ss_${Date.now().toString(36)}`;
                  const next = [
                    ...settings.savedSearches,
                    {
                      id,
                      name,
                      query: searchQuery.trim(),
                      ...(searchCaseSensitive ? { caseSensitive: true } : {}),
                      ...(searchWholeWord ? { wholeWord: true } : {}),
                    },
                  ];
                  updateSettings({ savedSearches: next });
                }}
                onDeleteSavedSearch={(id) => {
                  updateSettings({
                    savedSearches: settings.savedSearches.filter((s) => s.id !== id),
                  });
                }}
                onApplySavedSearch={(item) => {
                  setSearchQuery(item.query);
                  setSearchCaseSensitive(Boolean(item.caseSensitive));
                  setSearchWholeWord(Boolean(item.wholeWord));
                  setSearchActiveIdx(0);
                }}
                onOpenReplace={() => setGlobalReplaceOpen(true)}
                onClear={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                  setSearchActiveIdx(0);
                }}
                onActiveIndexChange={setSearchActiveIdx}
                onSelectNote={(p) => void openNote(p)}
              />
            )}

            {sidebarTab === 'tasks' && (
              <TasksPanel
                tasks={tasksList}
                filter={taskFilter}
                showCompleted={showCompletedTasks}
                readOnly={readOnly}
                onFilterChange={setTaskFilter}
                onShowCompletedChange={setShowCompletedTasks}
                onToggleTask={(path, line) => void handleToggleGlobalTask(path, line)}
                onSelectNote={(p) => void openNote(p)}
              />
            )}

            {sidebarTab === 'tags' && (
              <TagsPanel
                tags={tags}
                selectedTag={selectedTag}
                activeTagObj={activeTagObj ?? null}
                readOnly={readOnly}
                onSelectTag={setSelectedTag}
                onRenameTag={(tag) => setRenameTagTarget(tag)}
                onSelectNote={(p) => void openNote(p)}
              />
            )}
          </div>

          {/* Vault switcher + Securo-style upward user menu */}
          <div
            ref={userMenuRef}
            className="relative shrink-0 border-t"
            style={{ borderColor: 'var(--border)' }}
          >
            <VaultSwitcher
              activeVault={activeVault}
              vaults={vaults}
              multiVault={multiVault}
              readOnly={readOnly}
              onSelect={(name) => void handleSelectVault(name)}
              onCreate={handleCreateVault}
              onRename={handleRenameVault}
              onClose={handleCloseVault}
              onOpenFolder={() => setOpenFolderModal(true)}
              onDelete={handleDeleteVault}
              dropUp
            />

            {userMenuOpen && (
              <div
                className="absolute bottom-[56px] left-2.5 right-2.5 z-50 overflow-hidden rounded-xl border p-1.5 text-xs"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: 'var(--border)',
                  boxShadow: 'var(--shadow-modal)',
                }}
              >
                <div
                  className="mb-1 border-b px-2.5 py-2"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="truncate font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {settings.displayName.trim() || authUser || t('app.localVault')}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {readOnly
                      ? t('settings.vault.readOnlyMode')
                      : t('settings.vault.notesIndexed', { count: notes.length })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <span className="flex items-center gap-2">
                    <Settings size={14} style={{ color: 'var(--text-muted)' }} />
                    {t('app.settings')}
                  </span>
                  <kbd
                    className="rounded border px-1 py-0.5 text-[10px]"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                  >
                    Ctrl+,
                  </kbd>
                </button>

                <button
                  type="button"
                  onClick={() => updateSettings({ theme: nextThemePref(settings.theme) })}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <span className="flex items-center gap-2">
                    {settings.theme === 'dark' ? (
                      <Moon size={14} style={{ color: 'var(--text-muted)' }} />
                    ) : settings.theme === 'light' ? (
                      <Sun size={14} style={{ color: 'var(--text-muted)' }} />
                    ) : (
                      <Monitor size={14} style={{ color: 'var(--text-muted)' }} />
                    )}
                    {t('app.theme')}
                  </span>
                  <span className="text-[11px] capitalize" style={{ color: 'var(--text-muted)' }}>
                    {settings.theme}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    void handleReindex();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <RefreshCw
                    size={14}
                    className={reindexing ? 'animate-spin' : ''}
                    style={{ color: 'var(--text-muted)' }}
                  />
                  {t('app.reindexVault')}
                </button>

                {authEnabled && (
                  <>
                    <div
                      className="my-1 border-t"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        void handleLogout();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--danger)' }}
                    >
                      <LogOut size={14} />
                      {t('app.signOut')}
                    </button>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setUserMenuOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 border-t px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-subtle)' }}
              aria-expanded={userMenuOpen}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <div
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                  style={{
                    background: 'var(--accent-surface)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  {(settings.displayName.trim() || authUser || 'R').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div
                    className="truncate text-xs font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {settings.displayName.trim() || authUser || t('app.localVault')}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {readOnly
                      ? t('app.readOnly')
                      : t('app.notesCount', { count: notes.length })}
                  </div>
                </div>
              </div>
              <ChevronUp
                size={14}
                className={`shrink-0 transition-transform ${userMenuOpen ? 'rotate-180' : ''}`}
                style={{ color: 'var(--text-muted)' }}
              />
            </button>
          </div>
          </aside>
        </>
      )}

      {/* Center Pane */}
      <main id="main-content" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">
        {/* Top bar */}
        <header
          className="flex h-12 shrink-0 items-center justify-between gap-2 border-b px-3"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <IconToggle
              pressed={leftOpen}
              onPressedChange={setLeftOpen}
              label={t('header.toggleLeftSidebar')}
              shortcut={'Ctrl+\\'}
              className={leftOpen ? 'md:hidden' : undefined}
            >
              <PanelLeft size={15} />
            </IconToggle>

            <div className="flex min-w-0 items-center gap-1.5 truncate text-xs">
              {showGraph ? (
                <span className="font-medium">{t('header.graphView')}</span>
              ) : showCalendar ? (
                <span className="font-medium">{t('header.calendar')}</span>
              ) : activeNote ? (
                <>
                  {activeNote.folder && (
                    <nav
                      aria-label={t('app.breadcrumb')}
                      className="flex min-w-0 items-center gap-0.5 overflow-hidden"
                    >
                      {(() => {
                        const segments = activeNote.folder.split('/').filter(Boolean);
                        let prefix = '';
                        return segments.map((segment) => {
                          prefix = prefix ? `${prefix}/${segment}` : segment;
                          const folderPath = prefix;
                          return (
                            <span key={folderPath} className="flex min-w-0 items-center gap-0.5">
                              <button
                                type="button"
                                title={t('app.openFolder', { folder: folderPath })}
                                onClick={() => {
                                  setShowGraph(false);
                                  setShowCalendar(false);
                                  setSidebarTab('explorer');
                                  setLeftOpen(true);
                                  setRevealFolder((prev) => ({
                                    path: folderPath,
                                    seq: (prev?.seq ?? 0) + 1,
                                  }));
                                }}
                                className="max-w-[140px] truncate rounded px-1 py-0.5 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {segment}
                              </button>
                              <span style={{ color: 'var(--text-muted)' }}>/</span>
                            </span>
                          );
                        });
                      })()}
                    </nav>
                  )}
                  {editingTitle && !readOnly ? (
                    <input
                      ref={titleInputRef}
                      type="text"
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onBlur={() => void handleCommitTitleRename()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCommitTitleRename();
                        } else if (e.key === 'Escape') {
                          setEditingTitle(false);
                        }
                      }}
                      className="min-w-[120px] max-w-[260px] rounded-md border px-1.5 py-0.5 text-xs font-semibold outline-none focus:border-[var(--accent)]"
                      style={{
                        background: 'var(--bg-base)',
                        borderColor: 'var(--accent)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={readOnly}
                      title={readOnly ? activeNote.title : t('settings.vault.clickToRenameNote')}
                      onClick={() => {
                        if (readOnly) return;
                        setTitleDraft(activeNote.title);
                        setEditingTitle(true);
                        setTimeout(() => titleInputRef.current?.select(), 0);
                      }}
                      className="truncate rounded px-1 py-0.5 font-semibold transition-colors hover:bg-[var(--bg-hover)] disabled:hover:bg-transparent"
                    >
                      {activeNote.title}
                    </button>
                  )}
                  {readOnly ? (
                    <span
                      className="ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium"
                      style={{
                        background: 'var(--bg-elevated)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {t('app.readOnly')}
                    </span>
                  ) : (
                    <span
                      className="ml-1.5 inline-flex shrink-0 items-center gap-1 text-[11px]"
                      title={
                        saveState === 'saved'
                          ? t('header.saved')
                          : saveState === 'dirty'
                            ? t('header.unsaved')
                            : saveState === 'saving'
                              ? t('header.saving')
                              : t('header.saveError')
                      }
                      style={{
                        color:
                          saveState === 'error'
                            ? 'var(--danger)'
                            : saveState === 'saved'
                              ? 'var(--text-muted)'
                              : 'var(--accent)',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full sm:hidden"
                        style={{ background: 'currentColor' }}
                      />
                      <span className="hidden sm:inline">
                        {saveState === 'saved' && t('header.saved')}
                        {saveState === 'dirty' && t('header.unsaved')}
                        {saveState === 'saving' && t('header.saving')}
                        {saveState === 'error' && t('header.saveError')}
                      </span>
                    </span>
                  )}
                </>
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>{t('app.noNoteSelected')}</span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {/* View Mode Toggle */}
            <div
              className="flex items-center rounded-md border p-0.5 text-xs"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
              }}
            >
              {(
                [
                  ['edit', PenLine, t('header.edit')],
                  ['split', Columns2, t('header.split')],
                  ['preview', Eye, t('header.preview')],
                ] as const
              ).map(([mode, Icon, label]) => {
                const active = !showGraph && !showCalendar && viewMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    title={label}
                    onClick={() => {
                      setShowGraph(false);
                      setShowCalendar(false);
                      setViewMode(mode);
                    }}
                    className="flex items-center justify-center rounded px-2 py-1 transition-colors"
                    style={{
                      background: active ? 'var(--bg-elevated)' : undefined,
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    <Icon size={13} />
                  </button>
                );
              })}
            </div>

            {!readOnly && (
              <button
                type="button"
                title={t('quickCapture.buttonTitle')}
                aria-label={t('quickCapture.buttonTitle')}
                onClick={() => setQuickCaptureOpen(true)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Zap size={14} />
              </button>
            )}

            {activeNote && !showGraph && !showCalendar && (
              <div ref={noteMenuRef} className="relative">
                <button
                  type="button"
                  title={t('app.noteMenu')}
                  aria-label={t('app.noteMenu')}
                  aria-haspopup="menu"
                  aria-expanded={noteMenuOpen}
                  onClick={() => setNoteMenuOpen((v) => !v)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <MoreHorizontal size={15} />
                </button>
                {noteMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-50 mt-1 w-52 rounded-lg border p-1 text-xs"
                    style={{
                      background: 'var(--bg-sidebar)',
                      borderColor: 'var(--border)',
                      boxShadow: 'var(--shadow-modal)',
                    }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setNoteMenuOpen(false);
                        void copyToClipboard(draft, 'notices.copiedContents');
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Copy size={13} style={{ color: 'var(--text-muted)' }} />
                      {t('app.copyContents')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setNoteMenuOpen(false);
                        void copyToClipboard(activeNote.path, 'notices.copiedPath', {
                          path: activeNote.path,
                        });
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Copy size={13} style={{ color: 'var(--text-muted)' }} />
                      {t('app.copyPath')}
                    </button>
                  </div>
                )}
              </div>
            )}

            {!rightOpen && (
              <IconToggle
                pressed={rightOpen}
                onPressedChange={setRightOpen}
                label={t('header.toggleInspector')}
                className="hidden xl:inline-flex"
              >
                <PanelRight size={15} />
              </IconToggle>
            )}
          </div>
        </header>

        {conflict && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs"
            style={{
              background: 'rgba(245, 158, 11, 0.14)',
              borderColor: 'rgba(245, 158, 11, 0.35)',
              color: 'var(--warning)',
            }}
          >
            <span>
              {t('app.conflict')}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft(conflict.currentContent);
                  setActiveNote((prev) =>
                    prev
                      ? { ...prev, content: conflict.currentContent, mtime: conflict.currentMtime }
                      : prev,
                  );
                  setConflict(null);
                  setSaveState('saved');
                }}
                className="rounded-md border px-2.5 py-1 font-medium transition-colors hover:bg-black/10"
                style={{ borderColor: 'var(--warning)' }}
              >
                {t('app.reloadFromDisk')}
              </button>
              <button
                type="button"
                onClick={() => void flushSave(conflict.path, draft, true)}
                className="rounded-md px-2.5 py-1 font-medium text-white"
                style={{ background: 'var(--warning)' }}
              >
                {t('app.overwriteAnyway')}
              </button>
            </div>
          </div>
        )}

        {statusError && (
          <div
            role="alert"
            className="flex items-center justify-between border-b px-4 py-1.5 text-xs"
            style={{
              background: 'rgba(239, 100, 100, 0.12)',
              borderColor: 'var(--border)',
              color: 'var(--danger)',
            }}
          >
            <span>{statusError}</span>
            <button
              type="button"
              onClick={() => setStatusError(null)}
              className="underline"
            >
              {t('app.dismiss')}
            </button>
          </div>
        )}

        {statusNotice && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between border-b px-4 py-1.5 text-xs"
            style={{
              background: 'var(--accent-soft)',
              borderColor: 'var(--border)',
              color: 'var(--accent)',
            }}
          >
            <span>{statusNotice}</span>
            <div className="flex shrink-0 items-center gap-3">
              {undoMove && (
                <button
                  type="button"
                  onClick={() => void handleUndoMove()}
                  className="font-semibold underline"
                >
                  {t('notices.undo')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setStatusNotice(null);
                  setUndoMove(null);
                }}
                className="underline"
              >
                {t('app.dismiss')}
              </button>
            </div>
          </div>
        )}

        {/* Open Tabs (Notes, Graph View, Calendar) */}
        {openTabs.length > 0 && (
          <div
            className="flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2 py-1"
            style={{
              background: 'var(--bg-base)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {openTabs.map((tabPath) => {
              const graphTab = isGraphTab(tabPath);
              const calendarTab = isCalendarTab(tabPath);
              const title = graphTab
                ? t('header.graphView')
                : calendarTab
                  ? t('header.calendar')
                  : (tabPath.split('/').pop()?.replace(/\.md$/i, '') ?? tabPath);
              const isActive = graphTab
                ? showGraph
                : calendarTab
                  ? showCalendar
                  : !showGraph && !showCalendar && activeNote?.path === tabPath;
              const isUnsaved =
                !graphTab && !calendarTab && isActive && (saveState === 'dirty' || saveState === 'saving');
              return (
                <div
                  key={tabPath}
                  draggable
                  title={t('app.tabDragHint')}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(TAB_DRAG_TYPE, tabPath);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    if (Array.from(e.dataTransfer.types ?? []).includes(TAB_DRAG_TYPE)) {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                    }
                  }}
                  onDrop={(e) => {
                    const dragged = e.dataTransfer.getData(TAB_DRAG_TYPE);
                    if (!dragged) return;
                    e.preventDefault();
                    setOpenTabs((prev) => reorderTabs(prev, dragged, tabPath));
                  }}
                  data-tab-path={tabPath}
                  data-unsaved={isUnsaved ? 'true' : undefined}
                  onMouseDown={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      handleCloseTab(tabPath);
                    }
                  }}
                  onClick={() => activateTab(tabPath)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTabMenu({ x: e.clientX, y: e.clientY, path: tabPath });
                  }}
                  className="group flex max-w-[180px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] transition-colors"
                  style={{
                    background: isActive ? 'var(--bg-sidebar)' : 'transparent',
                    borderColor: isActive ? 'var(--border)' : 'transparent',
                    color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  {graphTab && <Network size={11} className="shrink-0" style={{ color: isActive ? 'var(--accent)' : undefined }} />}
                  {calendarTab && <CalendarDays size={11} className="shrink-0" style={{ color: isActive ? 'var(--accent)' : undefined }} />}
                  {isUnsaved && (
                    <span
                      data-testid="tab-unsaved-dot"
                      title={t('header.unsaved')}
                      aria-label={t('header.unsaved')}
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ background: 'var(--accent)' }}
                    />
                  )}
                  <span className={`truncate ${isActive ? 'font-medium' : ''}`}>{title}</span>
                  <button
                    type="button"
                    aria-label={t('app.closeTabAria', { title })}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseTab(tabPath);
                    }}
                    className="rounded p-0.5 opacity-60 hover:bg-[var(--bg-hover)] hover:opacity-100"
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Workspace content */}
        <div className="min-h-0 flex-1 overflow-hidden">
          {showGraph ? (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t('app.loadingGraph')}
                </div>
              }
            >
              <GraphView
                key={activeVault}
                activePath={activeNote?.path ?? null}
                dailyFolder={settings.dailyFolder}
                onSelectNote={(p, inBackground) => {
                  if (inBackground) {
                    setOpenTabs((prev) => (prev.includes(p) ? prev : [...prev, p]));
                    return;
                  }
                  void openNote(p);
                }}
                theme={resolvedTheme}
              />
            </Suspense>
          ) : showCalendar ? (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t('app.loadingCalendar')}
                </div>
              }
            >
              <CalendarView
                notes={notes}
                dailyFolder={settings.dailyFolder}
                activePath={activeNote?.path ?? null}
                readOnly={readOnly}
                onOpenDate={(d) => void handleOpenDailyNote(d)}
                onSelectNote={(p) => void openNote(p)}
              />
            </Suspense>
          ) : !activeNote ? (
            <div
              className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"
              style={{ color: 'var(--text-muted)' }}
            >
              <img src="/favicon.svg" alt="Rhyolite" className="h-12 w-12 opacity-80" />
              <div className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                {t('app.welcomeTitle')}
              </div>
              <p className="max-w-sm text-xs">
                {t('app.welcomeText')}
              </p>
              <button
                type="button"
                onClick={() => void handleCreateNote()}
                className="mt-1 rounded-md px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
                style={{ background: 'var(--accent)' }}
              >
                {t('app.createNote')}
              </button>
            </div>
          ) : viewMode === 'edit' ? (
            <MarkdownEditor
              notePath={activeNote.path}
              value={draft}
              notes={notes}
              readOnly={readOnly}
              livePreview={settings.livePreview}
              spellcheck={settings.spellcheck}
              lineNumbers={settings.lineNumbers}
              typewriterMode={settings.typewriterMode}
              tabSize={settings.tabSize}
              availableImages={availableImages}
              onToggleLivePreview={() => updateSettings({ livePreview: !settings.livePreview })}
              onChange={handleDraftChange}
              onSave={() => void flushSave()}
              onUploadFile={handleUploadFile}
              onOpenWikilink={(t) => void handleOpenWikilink(t)}
              onCursorChange={(line, col) => setCursorPos({ line, col })}
              onOpenTemplatePicker={() => setTemplatePickerOpen(true)}
              insertRequest={editorInsertRequest}
              onInsertHandled={() => setEditorInsertRequest(null)}
            />
          ) : viewMode === 'preview' ? (
            <MarkdownPreview
              content={draft}
              frontmatter={activeNote.frontmatter}
              notes={notes}
              notePath={activeNote.path}
              theme={resolvedTheme}
              readOnly={readOnly}
              onOpenWikilink={(t, r, h) => void handleOpenWikilink(t, r, h)}
              onSelectTag={handleSelectTag}
              onToggleTask={handleToggleTask}
              onOpenImage={(src, alt) => setLightboxImage({ src, alt })}
              onOpenDiagram={setLightboxDiagram}
              onSortTable={readOnly ? undefined : handleSortTable}
              onSetProperty={handleSetProperty}
            />
          ) : (
            <div className="grid h-full grid-cols-1 lg:grid-cols-2">
              <div
                className="min-h-0 border-b lg:border-b-0 lg:border-r"
                style={{ borderColor: 'var(--border)' }}
              >
                <MarkdownEditor
                  notePath={activeNote.path}
                  value={draft}
                  notes={notes}
                  readOnly={readOnly}
                  livePreview={settings.livePreview}
                  spellcheck={settings.spellcheck}
                  lineNumbers={settings.lineNumbers}
                  typewriterMode={settings.typewriterMode}
                  tabSize={settings.tabSize}
                  availableImages={availableImages}
                  onToggleLivePreview={() => updateSettings({ livePreview: !settings.livePreview })}
                  onChange={handleDraftChange}
                  onSave={() => void flushSave()}
                  onUploadFile={handleUploadFile}
                  onOpenWikilink={(t) => void handleOpenWikilink(t)}
                  scrollContainerRef={editorScrollRef}
                  onScrollRatio={handleEditorScrollRatio}
                  onCursorChange={(line, col) => setCursorPos({ line, col })}
                  onOpenTemplatePicker={() => setTemplatePickerOpen(true)}
                  insertRequest={editorInsertRequest}
                  onInsertHandled={() => setEditorInsertRequest(null)}
                />
              </div>
              <div className="min-h-0">
                <MarkdownPreview
                  content={draft}
                  frontmatter={activeNote.frontmatter}
                  notes={notes}
                  notePath={activeNote.path}
                  theme={resolvedTheme}
                  readOnly={readOnly}
                  scrollContainerRef={previewScrollRef}
                  onScrollRatio={handlePreviewScrollRatio}
                  onOpenWikilink={(t, r, h) => void handleOpenWikilink(t, r, h)}
                  onSelectTag={handleSelectTag}
                  onToggleTask={handleToggleTask}
                  onOpenImage={(src, alt) => setLightboxImage({ src, alt })}
                  onOpenDiagram={setLightboxDiagram}
                  onSortTable={readOnly ? undefined : handleSortTable}
                  onSetProperty={handleSetProperty}
                />
              </div>
            </div>
          )}
        </div>

        {/* Quiet status bar */}
        {settings.showStatusBar && !settingsOpen && !showGraph && !showCalendar && activeNote && (
          <footer
            className="flex h-7 shrink-0 items-center justify-between border-t px-4 text-[11px]"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <div className="flex items-center gap-3">
              <span>{t('app.words', { count: wordStats.words })}</span>
              <span className="hidden sm:inline">
                {t('app.chars', { count: wordStats.chars })}
              </span>
              {wordStats.mins > 0 && (
                <span className="hidden sm:inline">
                  {t('app.minRead', { count: wordStats.mins })}
                </span>
              )}
              {lastSavedAt !== null && (
                <span className="hidden sm:inline">
                  {t('statusBar.savedAt', { time: formatClockTime(lastSavedAt) })}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {viewMode !== 'preview' && (
                <span>
                  {t('app.lineColumn', { line: cursorPos.line, col: cursorPos.col })}
                </span>
              )}
              <span className="hidden md:inline">{t('app.focusHint')}</span>
            </div>
          </footer>
        )}
      </main>

      {/* Right Inspector */}
      {rightOpen && (
        <aside
          className="group/inspector relative hidden h-full shrink-0 flex-col border-l xl:flex"
          style={{
            width: `${rightWidth}px`,
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          {/* Floating collapse handle (matching left sidebar) */}
          <button
            type="button"
            title={t('app.collapseInspector')}
            aria-label={t('app.collapseInspector')}
            onClick={() => setRightOpen(false)}
            className="hidden xl:flex absolute -left-3 top-1/2 z-30 h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border opacity-0 shadow-sm transition-opacity hover:opacity-100 focus-visible:opacity-100 group-hover/inspector:opacity-100"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
              color: 'var(--text-muted)',
            }}
          >
            <ChevronRight size={13} />
          </button>
          {/* Resize handle */}
          <div
            onPointerDown={startResizeRight}
            title={t('app.resizeInspector')}
            className="absolute -left-1 inset-y-0 z-20 w-2 cursor-col-resize hover:bg-[var(--accent)]/25 transition-colors"
          />
          <div
            className="flex h-12 shrink-0 items-center border-b px-4 text-xs font-semibold uppercase tracking-wider"
            style={{
              borderColor: 'var(--border)',
              color: 'var(--text-muted)',
            }}
          >
            {t('sidebar.inspector')}
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <RightInspector
              note={activeNote}
              draft={draft}
              readOnly={readOnly}
              outlineReorderEnabled={settings.outlineReorderEnabled}
              onSelectNote={(p) => void openNote(p)}
              onOpenWikilink={(t, r) => void handleOpenWikilink(t, r)}
              onSelectTag={handleSelectTag}
              onLinkMention={(src, title) => void handleLinkMention(src, title)}
              onJumpToHeading={handleJumpToHeading}
              onReorderOutline={handleReorderOutline}
              onSetProperty={handleSetProperty}
            />
          </div>
          <LocalGraphPanel
            activePath={activeNote?.path ?? null}
            refreshKey={activeNote?.mtime ?? 0}
            theme={resolvedTheme}
            onSelectNote={(p) => void openNote(p)}
            onOpenFullGraph={openGraphTab}
          />
        </aside>
      )}

      <QuickSwitcher
        open={switcherOpen}
        notes={notes}
        actions={paletteActions}
        recentPaths={recentNotes}
        onClose={() => setSwitcherOpen(false)}
        onSelectNote={(p) => void openNote(p)}
        onCreateNote={(name) => void handleCreateNote(undefined, name)}
        onClearRecent={() => {
          clearRecentNotes(activeVaultRef.current || activeVault);
          setRecentNotes([]);
        }}
      />

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            settings={settings}
            noteCount={notes.length}
            templates={templates}
            activeVault={activeVault}
            vaults={vaults}
            multiVault={multiVault}
            authUser={authUser}
            authRole={authRole}
            authEnabled={authEnabled}
            allowRegistration={authAllowRegistration}
            readOnly={readOnly}
            reindexing={reindexing}
            onClose={() => {
              setSettingsOpen(false);
            }}
            onUpdate={updateSettings}
            onReset={resetSettings}
            onReindex={() => void handleReindex()}
            onSelectVault={(name) => void handleSelectVault(name)}
            onCreateVault={() => {
              setSettingsOpen(false);
              handleCreateVault();
            }}
            onRenameVault={(name) => {
              setSettingsOpen(false);
              handleRenameVault(name);
            }}
            onCloseVault={(name) => {
              setSettingsOpen(false);
              handleCloseVault(name);
            }}
            onOpenVaultFolder={() => {
              setSettingsOpen(false);
              setOpenFolderModal(true);
            }}
            onDeleteVault={(name) => {
              setSettingsOpen(false);
              handleDeleteVault(name);
            }}
            onOpenNote={(path) => void openNote(path)}
            onAuthChange={(status) => {
              setAuthEnabled(status.enabled);
              setAuthNeedsSetup(Boolean(status.needs_setup));
              setAuthenticated(status.authenticated);
              setAuthUser(status.username);
              setAuthRole(status.role ?? null);
              setAuthAllowRegistration(Boolean(status.allow_registration));
            }}
          />
        </Suspense>
      )}

      {importRows && (
        <div
          role="status"
          data-testid="import-progress"
          className="fixed bottom-4 right-4 z-50 w-72 rounded-xl border p-2.5 text-xs shadow-xl"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {t('externalImport.title')}
            </span>
            <button
              type="button"
              aria-label={t('externalImport.dismiss')}
              onClick={() => setImportRows(null)}
              className="rounded p-0.5 transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <X size={12} />
            </button>
          </div>
          <div className="space-y-1">
            {importRows.map((row) => (
              <div key={row.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate" style={{ color: 'var(--text-secondary)' }}>
                  {row.name}
                </span>
                <span
                  className="shrink-0 text-[11px]"
                  style={{
                    color:
                      row.status === 'done'
                        ? 'var(--accent)'
                        : row.status === 'uploading'
                          ? 'var(--text-muted)'
                          : 'var(--warning)',
                  }}
                >
                  {t(`externalImport.${row.status === 'error' ? 'failed' : row.status}`)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <ShortcutHelpModal open={shortcutHelpOpen} onClose={() => setShortcutHelpOpen(false)} />
      {tabMenu && (() => {
        const idx = openTabs.indexOf(tabMenu.path);
        const isPinned = pinnedNotes.includes(tabMenu.path);
        const title = tabMenu.path.split('/').pop()?.replace(/\.md$/i, '') ?? tabMenu.path;
        const folder = tabMenu.path.includes('/')
          ? tabMenu.path.slice(0, tabMenu.path.lastIndexOf('/'))
          : '';
        const items: ContextMenuItem[] = [
          {
            key: 'close',
            label: t('tabMenu.close'),
            icon: <X size={13} />,
            onSelect: () => handleCloseTab(tabMenu.path),
          },
        ];
        if (openTabs.length > 1) {
          items.push({
            key: 'closeOthers',
            label: t('tabMenu.closeOthers'),
            onSelect: () => handleCloseOtherTabs(tabMenu.path),
          });
        }
        if (idx !== -1 && idx < openTabs.length - 1) {
          items.push({
            key: 'closeRight',
            label: t('tabMenu.closeRight'),
            onSelect: () => handleCloseTabsToRight(tabMenu.path),
          });
        }
        if (openTabs.length > 1) {
          items.push({
            key: 'closeAll',
            label: t('tabMenu.closeAll'),
            onSelect: () => handleCloseAllTabs(),
          });
        }
        if (closedTabsRef.current.length > 0) {
          items.push({
            key: 'reopen',
            label: t('tabMenu.reopen'),
            icon: <RotateCcw size={13} />,
            separatorBefore: true,
            onSelect: () => handleReopenClosedTab(),
          });
        }
        if (!isSpecialTab(tabMenu.path)) {
          items.push({
            key: 'pin',
            label: isPinned ? t('tabMenu.unpin') : t('tabMenu.pin'),
            icon: isPinned ? <PinOff size={13} /> : <Pin size={13} />,
            separatorBefore: true,
            onSelect: () => togglePinNote(tabMenu.path),
          });
          items.push({
            key: 'reveal',
            label: t('tabMenu.reveal'),
            icon: <FolderOpen size={13} />,
            onSelect: () => {
              setSidebarTab('explorer');
              setLeftOpen(true);
              setRevealFolder((prev) => ({ path: folder, seq: (prev?.seq ?? 0) + 1 }));
            },
          });
          items.push({
            key: 'copyPath',
            label: t('tabMenu.copyPath'),
            icon: <Copy size={13} />,
            onSelect: () =>
              void copyToClipboard(tabMenu.path, 'notices.copiedPath', { path: tabMenu.path }),
          });
        }
        return (
          <TreeContextMenu
            x={tabMenu.x}
            y={tabMenu.y}
            label={t('tabMenu.label', { title })}
            items={items}
            onClose={() => setTabMenu(null)}
          />
        );
      })()}
      <TagRenameModal
        open={renameTagTarget !== null}
        initialTag={renameTagTarget ?? ''}
        onClose={() => setRenameTagTarget(null)}
        onRenamed={async (_oldTag, newTag) => {
          setSelectedTag(newTag);
          await refreshVault();
          if (activeNote) {
            const refreshed = await api.getNote(activeNote.path);
            setActiveNote(refreshed);
            setDraft(refreshed.content);
            latestMtimeRef.current = refreshed.mtime;
          }
        }}
      />

      <GlobalReplaceModal
        open={globalReplaceOpen}
        initialQuery={searchQuery}
        onClose={() => setGlobalReplaceOpen(false)}
        onApplied={async () => {
          await refreshVault();
          if (activeNote) {
            const refreshed = await api.getNote(activeNote.path);
            setActiveNote(refreshed);
            setDraft(refreshed.content);
            latestMtimeRef.current = refreshed.mtime;
          }
        }}
      />

      <QuickCaptureModal
        open={quickCaptureOpen}
        targetPath={(() => {
          const custom = settings.quickCaptureTarget.trim();
          if (custom) return custom.toLowerCase().endsWith('.md') ? custom : `${custom}.md`;
          const now = new Date();
          const yyyy = now.getFullYear();
          const mm = String(now.getMonth() + 1).padStart(2, '0');
          const dd = String(now.getDate()).padStart(2, '0');
          const dateStr = `${yyyy}-${mm}-${dd}`;
          const folder = settings.dailyFolder.trim().replace(/^\/+|\/+$/g, '') || 'Daily';
          return settings.dailyDateFormat === 'YYYY/MM/YYYY-MM-DD'
            ? `${folder}/${yyyy}/${mm}/${dateStr}.md`
            : `${folder}/${dateStr}.md`;
        })()}
        onClose={() => setQuickCaptureOpen(false)}
        onSubmit={async (text, options) => {
          const now = new Date();
          const yyyy = now.getFullYear();
          const mm = String(now.getMonth() + 1).padStart(2, '0');
          const dd = String(now.getDate()).padStart(2, '0');
          const hh = String(now.getHours()).padStart(2, '0');
          const min = String(now.getMinutes()).padStart(2, '0');
          const dateStr = `${yyyy}-${mm}-${dd}`;
          const custom = settings.quickCaptureTarget.trim();
          const folder = settings.dailyFolder.trim().replace(/^\/+|\/+$/g, '') || 'Daily';
          const targetPath = custom
            ? custom.toLowerCase().endsWith('.md')
              ? custom
              : `${custom}.md`
            : settings.dailyDateFormat === 'YYYY/MM/YYYY-MM-DD'
              ? `${folder}/${yyyy}/${mm}/${dateStr}.md`
              : `${folder}/${dateStr}.md`;
          const prefix = options.asTask ? '- [ ] ' : '- ';
          const stamp = options.addTimestamp ? `${hh}:${min} ` : '';
          const entryLine = `${prefix}${stamp}${text}`;

          if (activeNote && activeNote.path.toLowerCase() === targetPath.toLowerCase()) {
            const base = draft.endsWith('\n') || !draft ? draft : `${draft}\n`;
            const next = `${base}${entryLine}\n`;
            setDraft(next);
            await flushSave(activeNote.path, next, false, latestMtimeRef.current, activeVaultRef.current);
          } else {
            const exists = notes.some((n) => n.path.toLowerCase() === targetPath.toLowerCase());
            if (exists) {
              const detail = await api.getNote(targetPath);
              const base = detail.content.endsWith('\n') || !detail.content ? detail.content : `${detail.content}\n`;
              await api.saveNote(detail.path, `${base}${entryLine}\n`, detail.mtime);
            } else {
              const header = custom
                ? `# ${targetPath.split('/').pop()?.replace(/\.md$/i, '') ?? 'Inbox'}\n\n`
                : `---\ntags: [daily]\ndate: ${dateStr}\n---\n# ${dateStr}\n\n## Notes\n`;
              await api.createNote(targetPath, `${header}${entryLine}\n`);
            }
            await refreshVault();
          }
          setStatusError(null);
        }}
      />

      <TemplatePickerModal
        open={templatePickerOpen}
        templates={templates}
        noteTitle={activeNote?.title ?? ''}
        noteFolder={activeNote?.folder ?? ''}
        onClose={() => setTemplatePickerOpen(false)}
        onInsert={(rendered) => {
          setEditorInsertRequest({ text: rendered, seq: Date.now() });
        }}
      />

      <MoveToModal
        open={movePicker !== null}
        sources={movePicker?.sources ?? []}
        tree={tree}
        onClose={() => setMovePicker(null)}
        onMove={(folder) => {
          const sources = movePicker?.sources ?? [];
          void moveMany(sources, folder);
        }}
        onCreateFolder={async (path) => {
          await api.createFolder(path);
          await refreshVault();
        }}
      />
      <OpenFolderModal
        open={openFolderModal}
        onClose={() => setOpenFolderModal(false)}
        onOpen={handleOpenFolderVault}
      />
      <AppModal modal={modal} onClose={() => setModal(null)} />
      {samplePromptOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !creatingSample) setSamplePromptOpen(false);
          }}
        >
          <div
            ref={sampleDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('onboarding.sampleTitle')}
            className="w-full max-w-sm rounded-2xl border p-5 shadow-2xl"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <h2 className="text-sm font-semibold">{t('onboarding.sampleTitle')}</h2>
            <p className="mt-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('onboarding.sampleDescription')}
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={creatingSample}
                onClick={() => setSamplePromptOpen(false)}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                {t('onboarding.skip')}
              </button>
              <button
                type="button"
                disabled={creatingSample}
                onClick={() => {
                  setCreatingSample(true);
                  void api
                    .createSampleVault()
                    .then(async (res) => {
                      setVaults(res.vaults);
                      setActiveVault(res.active);
                      setActiveVaultAccess(res.active_access ?? 'write');
                      setMultiVault(res.multi_vault);
                      setSamplePromptOpen(false);
                      await reloadActiveVaultAfterChange(res.active);
                    })
                    .catch((err) => {
                      notify(
                        err instanceof Error ? err.message : t('onboarding.createSampleError'),
                      );
                    })
                    .finally(() => setCreatingSample(false));
                }}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                style={{ background: 'var(--accent)' }}
              >
                {creatingSample ? t('onboarding.creatingSample') : t('onboarding.createSample')}
              </button>
            </div>
          </div>
        </div>
      )}
      {lightboxImage && (
        <ImageLightbox
          src={lightboxImage.src}
          alt={lightboxImage.alt}
          onClose={() => setLightboxImage(null)}
        />
      )}
      {lightboxDiagram && (
        <DiagramLightbox
          diagram={lightboxDiagram}
          onClose={() => setLightboxDiagram(null)}
        />
      )}
    </div>
  );
}
