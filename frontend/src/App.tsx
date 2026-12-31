import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  Eye,
  FileCode2,
  FilePlus,
  FolderOpen,
  FolderPlus,
  Hash,
  LogOut,
  Monitor,
  Moon,
  Network,
  PanelLeft,
  PanelRight,
  PenLine,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { ConflictError, api, setUnauthorizedHandler } from './api';
import { AppModal, type ModalState } from './components/AppModal';
import { CalendarView } from './components/CalendarView';
import { FileTree } from './components/FileTree';
import { GraphView } from './components/GraphView';
import { ImageLightbox } from './components/ImageLightbox';
import { LoginPage } from './components/LoginPage';
import { MarkdownEditor } from './components/MarkdownEditor';
import { MarkdownPreview } from './components/MarkdownPreview';
import { QuickSwitcher, type PaletteAction } from './components/QuickSwitcher';
import { RightInspector } from './components/RightInspector';
import { SettingsModal } from './components/SettingsModal';
import { VaultSwitcher } from './components/VaultSwitcher';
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
import {
  APP_VERSION,
  DEFAULT_SETTINGS,
  cacheSettings,
  loadCachedSettings,
  mergeSettings,
  nextThemePref,
  resolveTheme,
  type RhyoliteSettings,
} from './utils/settings';

type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

const LS_LEFT_WIDTH = 'rhyolite_left_width';
const LS_RIGHT_WIDTH = 'rhyolite_right_width';
const LS_PINNED_NOTES = 'rhyolite_pinned_notes';
const LS_RECENT_NOTES = 'rhyolite_recent_notes';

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

export default function App() {
  const [settings, setSettings] = useState<RhyoliteSettings>(loadCachedSettings);
  const [resolvedTheme, setResolvedTheme] = useState<'dark' | 'light'>(() =>
    resolveTheme(loadCachedSettings().theme),
  );
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadCachedSettings().defaultViewMode);
  const [showGraph, setShowGraph] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null);
  const [leftOpen, setLeftOpen] = useState(() => window.innerWidth > 900);
  const [rightOpen, setRightOpen] = useState(() => window.innerWidth > 1180);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('explorer');
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState<number>(() =>
    loadStoredWidth(LS_LEFT_WIDTH, DEFAULT_SETTINGS.leftWidth, 190, 420),
  );
  const [rightWidth, setRightWidth] = useState<number>(() =>
    loadStoredWidth(LS_RIGHT_WIDTH, DEFAULT_SETTINGS.rightWidth, 220, 460),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authNeedsSetup, setAuthNeedsSetup] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authUser, setAuthUser] = useState<string | null>(null);
  const [authRole, setAuthRole] = useState<'admin' | 'member' | null>(null);
  const [authAllowRegistration, setAuthAllowRegistration] = useState(false);
  const [readOnly, setReadOnly] = useState(false);

  const [tree, setTree] = useState<TreeNode[]>([]);
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [vaults, setVaults] = useState<VaultItem[]>([]);
  const [hiddenVaults, setHiddenVaults] = useState<string[]>([]);
  const [activeVault, setActiveVault] = useState('');
  const [multiVault, setMultiVault] = useState(false);
  const [tags, setTags] = useState<TagItem[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [foldersCollapsed, setFoldersCollapsed] = useState(false);
  const [expandSignal, setExpandSignal] = useState<{ mode: 'expand' | 'collapse'; seq: number } | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [tasksList, setTasksList] = useState<TaskItem[]>([]);
  const [showCompletedTasks, setShowCompletedTasks] = useState(false);
  const [taskFilter, setTaskFilter] = useState('');
  const [searchActiveIdx, setSearchActiveIdx] = useState(0);
  const [pinnedNotes, setPinnedNotes] = useState<string[]>(() => loadStoredList(LS_PINNED_NOTES));
  const [recentNotes, setRecentNotes] = useState<string[]>(() => loadStoredList(LS_RECENT_NOTES));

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
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const [activeNote, setActiveNote] = useState<NoteDetail | null>(null);
  const [draft, setDraft] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [conflict, setConflict] = useState<{
    path: string;
    currentMtime: number;
    currentContent: string;
  } | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [reindexing, setReindexing] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const settingsSaveTimerRef = useRef<number | null>(null);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const templateMenuRef = useRef<HTMLDivElement | null>(null);
  const latestDraftRef = useRef('');
  const latestPathRef = useRef<string | null>(null);
  const latestMtimeRef = useRef<number | undefined>(undefined);

  latestDraftRef.current = draft;
  latestPathRef.current = activeNote?.path ?? null;
  latestMtimeRef.current = activeNote?.mtime;

  // Apply theme preference (dark / light / system) and CSS custom properties
  useEffect(() => {
    const apply = () => {
      const next = resolveTheme(settings.theme);
      setResolvedTheme(next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      document.documentElement.dataset.palette = settings.palette;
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

  // Close templates popup on click outside or Escape
  useEffect(() => {
    if (!templateMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (templateMenuRef.current && !templateMenuRef.current.contains(e.target as Node)) {
        setTemplateMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTemplateMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [templateMenuOpen]);

  const updateSettings = useCallback(
    (patch: Partial<RhyoliteSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        cacheSettings(next);
        if (!readOnly && authenticated) {
          if (settingsSaveTimerRef.current !== null) {
            window.clearTimeout(settingsSaveTimerRef.current);
          }
          settingsSaveTimerRef.current = window.setTimeout(() => {
            void api
              .saveSettings(next as unknown as Record<string, unknown>)
              .catch(() => {
                // Keep cached locally if vault write fails
              });
          }, 300);
        }
        return next;
      });
    },
    [authenticated, readOnly],
  );

  const resetSettings = useCallback(() => {
    updateSettings({ ...DEFAULT_SETTINGS });
    setViewMode(DEFAULT_SETTINGS.defaultViewMode);
  }, [updateSettings]);

  const notify = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const refreshVault = useCallback(async () => {
    const [treeRes, notesRes, tagsRes, tplRes, vaultsRes] = await Promise.all([
      api.tree(),
      api.notes(),
      api.tags(),
      api.templates().catch(() => ({ templates: [] as TemplateItem[] })),
      api.vaults().catch(() => null),
    ]);
    setTree(treeRes.tree);
    setNotes(notesRes.notes);
    setTags(tagsRes.tags);
    setTemplates(tplRes.templates);
    if (vaultsRes) {
      setVaults(vaultsRes.vaults);
      setHiddenVaults(vaultsRes.hidden_vaults ?? []);
      setActiveVault(vaultsRes.active);
      setMultiVault(vaultsRes.multi_vault);
    }
    return notesRes.notes;
  }, []);

  const syncUrl = useCallback((vaultName: string, notePath: string | null, replace = false) => {
    const params = new URLSearchParams(window.location.search);
    if (vaultName) params.set('vault', vaultName);
    if (notePath) params.set('note', notePath);
    else params.delete('note');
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

  const openNote = useCallback(
    async (path: string, pushHistory = true) => {
      try {
        setStatusError(null);
        setConflict(null);
        const detail = await api.getNote(path);
        setActiveNote(detail);
        setDraft(detail.content);
        setSaveState('saved');
        setShowGraph(false);
        setShowCalendar(false);
        setEditingTitle(false);
        setOpenTabs((prev) => (prev.includes(detail.path) ? prev : [...prev.slice(-7), detail.path]));
        setRecentNotes((prev) => {
          const next = [detail.path, ...prev.filter((p) => p !== detail.path)].slice(0, 5);
          try {
            localStorage.setItem(LS_RECENT_NOTES, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
        localStorage.setItem(LS_LAST_NOTE, detail.path);
        if (pushHistory) {
          syncUrl(activeVault, detail.path);
        }
        if (window.innerWidth < 768) {
          setLeftOpen(false);
        }
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to open note');
      }
    },
    [activeVault, syncUrl],
  );

  const flushSave = useCallback(
    async (pathOverride?: string, contentOverride?: string, force = false) => {
      const targetPath = pathOverride ?? latestPathRef.current;
      const content = contentOverride ?? latestDraftRef.current;
      if (!targetPath) return;

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      setSaveState('saving');
      try {
        const saved = await api.saveNote(
          targetPath,
          content,
          force ? undefined : latestMtimeRef.current,
        );
        if (latestPathRef.current === targetPath) {
          setActiveNote(saved);
          setSaveState('saved');
          setConflict(null);
          setStatusError(null);
        }
        await refreshVault();
        if (sidebarTab === 'tasks') void refreshTasks();
      } catch (err) {
        if (err instanceof ConflictError) {
          setSaveState('error');
          setConflict({
            path: targetPath,
            currentMtime: err.currentMtime,
            currentContent: err.currentContent,
          });
          return;
        }
        setSaveState('error');
        setStatusError(err instanceof Error ? err.message : 'Failed to save note');
      }
    },
    [refreshTasks, refreshVault, sidebarTab],
  );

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
        setReadOnly(Boolean(status.read_only));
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

    void (async () => {
      if (urlVault) {
        try {
          await api.selectVault(urlVault);
        } catch {
          // ignore invalid vault param
        }
      }
      api
        .getSettings()
        .then((res) => {
          if (!mounted || !res.settings || Object.keys(res.settings).length === 0) return;
          const merged = mergeSettings(res.settings);
          setSettings(merged);
          cacheSettings(merged);
          if (!readOnly) {
            setViewMode(merged.defaultViewMode);
          }
        })
        .catch(() => {
          // Fallback to cached local settings
        });

      try {
        const list = await refreshVault();
        if (!mounted || list.length === 0) return;
        const last = localStorage.getItem(LS_LAST_NOTE);
        const match =
          (urlNote ? list.find((n) => n.path === urlNote) : undefined) ??
          list.find((n) => n.path === last) ??
          list.find((n) => n.title.toLowerCase() === 'welcome') ??
          list[0];
        if (match) await openNote(match.path, false);
      } catch (err) {
        if (mounted) {
          setStatusError(err instanceof Error ? err.message : 'Failed to load vault');
        }
      }
    })();

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, authenticated]);

  // Browser Back/Forward support
  useEffect(() => {
    if (!authenticated) return;
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const noteParam = params.get('note');
      if (noteParam && noteParam !== latestPathRef.current) {
        void openNote(noteParam, false);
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
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSwitcherOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushSave();
      } else if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((prev) => !prev);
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
  }, [flushSave]);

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
        .search(q)
        .then((res) => setSearchResults(res.results))
        .catch(() => setSearchResults([]));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery, sidebarTab]);

  const handleDraftChange = useCallback(
    (next: string) => {
      setDraft(next);
      setSaveState('dirty');
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      if (settings.autoSaveMs > 0) {
        saveTimerRef.current = window.setTimeout(() => {
          void flushSave(undefined, next);
        }, settings.autoSaveMs);
      }
    },
    [flushSave, settings.autoSaveMs],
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
        setShowGraph(false);
        localStorage.setItem(LS_LAST_NOTE, created.path);
        if (window.innerWidth < 768) {
          setLeftOpen(false);
        }
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to create note');
      }
    },
    [refreshVault],
  );

  const handleCreateNote = useCallback(
    (folder?: string, suggestedName?: string) => {
      if (suggestedName) {
        void createNoteAt(folder, suggestedName);
        return;
      }
      setModal({
        kind: 'prompt',
        title: 'New note',
        description: folder ? `Inside ${folder}/` : 'At vault root',
        placeholder: 'Note name (without .md)',
        defaultValue: '',
        confirmLabel: 'Create',
        onConfirm: (name) => void createNoteAt(folder, name),
      });
    },
    [createNoteAt],
  );

  const handleCreateFolder = useCallback(
    (parent?: string) => {
      setModal({
        kind: 'prompt',
        title: 'New folder',
        description: parent ? `Inside ${parent}/` : 'At vault root',
        placeholder: 'Folder name',
        defaultValue: '',
        confirmLabel: 'Create',
        onConfirm: (name) => {
          const rel = parent ? `${parent}/${name}` : name;
          void api
            .createFolder(rel)
            .then(() => refreshVault())
            .catch((err) =>
              setStatusError(err instanceof Error ? err.message : 'Failed to create folder'),
            );
        },
      });
    },
    [refreshVault],
  );

  const handleRename = useCallback(
    (node: TreeNode) => {
      setModal({
        kind: 'prompt',
        title: `Rename ${node.type}`,
        placeholder: node.type === 'note' ? 'New note path (without .md)' : 'New folder path',
        defaultValue: node.type === 'note' ? node.path.replace(/\.md$/i, '') : node.path,
        confirmLabel: 'Rename',
        onConfirm: (next) => {
          void (async () => {
            try {
              const res = await api.rename(node.path, next);
              await refreshVault();
              if (res.updated_links > 0) {
                notify(
                  `Renamed and updated links in ${res.updated_links} note${res.updated_links === 1 ? '' : 's'}.`,
                );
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
              setStatusError(err instanceof Error ? err.message : 'Failed to rename item');
            }
          })();
        },
      });
    },
    [activeNote, notify, openNote, refreshVault],
  );

  const handleMove = useCallback(
    async (sourcePath: string, targetFolder: string) => {
      const name = sourcePath.split('/').pop() ?? sourcePath;
      const newPath = targetFolder ? `${targetFolder}/${name}` : name;
      if (newPath === sourcePath) return;
      try {
        const res = await api.rename(sourcePath, newPath);
        await refreshVault();
        if (res.updated_links > 0) {
          notify(`Moved and updated links in ${res.updated_links} note${res.updated_links === 1 ? '' : 's'}.`);
        }
        if (activeNote?.path === sourcePath) {
          await openNote(res.new_path);
        } else if (activeNote?.path.startsWith(`${sourcePath}/`)) {
          const updatedPath = `${res.new_path}${activeNote.path.slice(sourcePath.length)}`;
          await openNote(updatedPath);
        }
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to move item');
      }
    },
    [activeNote, notify, openNote, refreshVault],
  );

  const handleOpenDailyNote = useCallback(async (targetDateStr?: string) => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const dateStr = targetDateStr ?? `${yyyy}-${mm}-${dd}`;
    const folder = settings.dailyFolder.trim().replace(/^\/+|\/+$/g, '') || 'Daily';
    const relPath = `${folder}/${dateStr}.md`;
    const exists = notes.some((n) => n.path.toLowerCase() === relPath.toLowerCase());
    if (exists) {
      await openNote(relPath);
      return;
    }
    if (readOnly) {
      setStatusError(`Daily note ${dateStr} does not exist yet (read-only mode).`);
      return;
    }
    const content = `---\ntags: [daily]\ndate: ${dateStr}\n---\n# ${dateStr}\n\n## Tasks\n- [ ] \n\n## Notes\n\n`;
    try {
      const created = await api.createNote(relPath, content);
      await refreshVault();
      setActiveNote(created);
      setDraft(created.content);
      setSaveState('saved');
      setShowGraph(false);
      setShowCalendar(false);
      localStorage.setItem(LS_LAST_NOTE, created.path);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to create daily note');
    }
  }, [notes, openNote, readOnly, refreshVault, settings.dailyFolder]);

  const handleCreateFromTemplate = useCallback(
    (tpl: TemplateItem) => {
      setTemplateMenuOpen(false);
      setModal({
        kind: 'prompt',
        title: `New note from "${tpl.title}"`,
        placeholder: 'Note name (without .md)',
        defaultValue: '',
        confirmLabel: 'Create',
        onConfirm: (cleanName) => {
          void (async () => {
            const title = cleanName.split('/').pop()?.replace(/\.md$/i, '') ?? cleanName;
            const now = new Date();
            const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
            try {
              const tplDetail = await api.getNote(tpl.path);
              const body = tplDetail.content
                .replace(/\{\{date\}\}/g, dateStr)
                .replace(/\{\{title\}\}/g, title);
              const created = await api.createNote(cleanName, body);
              await refreshVault();
              setActiveNote(created);
              setDraft(created.content);
              setSaveState('saved');
              setShowGraph(false);
              localStorage.setItem(LS_LAST_NOTE, created.path);
              if (window.innerWidth < 768) {
                setLeftOpen(false);
              }
            } catch (err) {
              setStatusError(
                err instanceof Error ? err.message : 'Failed to create note from template',
              );
            }
          })();
        },
      });
    },
    [refreshVault],
  );

  const handleUploadFile = useCallback(
    async (file: File): Promise<string | null> => {
      try {
        const res = await api.uploadAttachment(file, settings.attachmentsFolder);
        notify(`Uploaded ${res.filename}`);
        return res.path;
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to upload file');
        return null;
      }
    },
    [notify, settings.attachmentsFolder],
  );

  const handleDelete = useCallback(
    (node: TreeNode) => {
      setModal({
        kind: 'confirm',
        title: node.type === 'folder' ? 'Delete folder' : 'Delete note',
        description:
          node.type === 'folder'
            ? `Delete "${node.path}" and all notes inside? This cannot be undone.`
            : `Delete "${node.path}"? This cannot be undone.`,
        confirmLabel: 'Delete',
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
              setStatusError(err instanceof Error ? err.message : 'Failed to delete item');
            }
          })();
        },
      });
    },
    [activeNote, openNote, refreshVault],
  );

  const handleOpenWikilink = useCallback(
    async (target: string, resolvedPath?: string, heading?: string) => {
      // Check for duplicate titles across folders when target has no folder path
      const cleaned = target.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      const hasSlash = cleaned.includes('/');
      const stem = cleaned.replace(/\.md$/i, '').toLowerCase();
      if (!hasSlash) {
        const matches = notes.filter((n) => n.title.toLowerCase() === stem);
        if (matches.length > 1) {
          setModal({
            kind: 'pick',
            title: `Multiple notes match "${target}"`,
            description: 'Choose which note to open.',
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
        setStatusError(`Note "${target}" does not exist (read-only mode).`);
        return;
      }

      setModal({
        kind: 'confirm',
        title: 'Create missing note?',
        description: `Note "${target}" does not exist yet. Create it now?`,
        confirmLabel: 'Create note',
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
        const list = await refreshVault();
        if (sidebarTab === 'tasks') {
          void refreshTasks(showCompletedTasks);
        }
        const settingsRes = await api.getSettings().catch(() => null);
        if (settingsRes?.settings && Object.keys(settingsRes.settings).length > 0) {
          const merged = mergeSettings(settingsRes.settings);
          setSettings(merged);
          cacheSettings(merged);
        }
        if (list.length > 0) {
          const targetPath =
            list.find((n) => n.title.toLowerCase() === 'welcome')?.path ?? list[0].path;
          syncUrl(name, targetPath);
          await openNote(targetPath, false);
        } else {
          syncUrl(name, null);
        }
        notify(`Switched to vault "${name}"`);
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to switch vault');
      }
    },
    [notify, openNote, refreshTasks, refreshVault, showCompletedTasks, sidebarTab, syncUrl],
  );

  const handleCreateVault = useCallback(() => {
    setModal({
      kind: 'prompt',
      title: 'New vault',
      description: 'Creates a new plain-file Markdown folder inside VAULTS_DIR.',
      placeholder: 'Vault name (e.g. Work)',
      defaultValue: '',
      confirmLabel: 'Create vault',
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
            const list = await refreshVault();
            if (sidebarTab === 'tasks') {
              void refreshTasks(showCompletedTasks);
            }
            if (list.length > 0) {
              syncUrl(name, list[0].path);
              await openNote(list[0].path, false);
            } else {
              syncUrl(name, null);
            }
            notify(`Created vault "${name}"`);
          } catch (err) {
            setStatusError(err instanceof Error ? err.message : 'Failed to create vault');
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
        title: `Rename vault "${oldName}"`,
        description: 'Renames the vault folder on disk.',
        placeholder: 'New vault name',
        defaultValue: oldName,
        confirmLabel: 'Rename',
        onConfirm: (nextRaw) => {
          const newName = nextRaw.trim();
          if (!newName || newName === oldName) return;
          void (async () => {
            try {
              const res = await api.renameVault(oldName, newName);
              setVaults(res.vaults);
              setHiddenVaults(res.hidden_vaults ?? []);
              setActiveVault(res.active);
              if (oldName === activeVault) {
                syncUrl(res.active, activeNote?.path ?? null, true);
              }
              notify(`Renamed vault "${oldName}" to "${newName}"`);
            } catch (err) {
              setStatusError(err instanceof Error ? err.message : 'Failed to rename vault');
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
          setHiddenVaults(res.hidden_vaults ?? []);
          setActiveVault(res.active);
          if (wasActive) {
            await reloadActiveVaultAfterChange(res.active);
          }
          notify(`Closed vault "${name}" (files kept on disk)`);
        } catch (err) {
          setStatusError(err instanceof Error ? err.message : 'Failed to close vault');
        }
      })();
    },
    [activeVault, notify, reloadActiveVaultAfterChange],
  );

  const handleReopenVault = useCallback(
    (name: string) => {
      void (async () => {
        try {
          const res = await api.reopenVault(name);
          setVaults(res.vaults);
          setHiddenVaults(res.hidden_vaults ?? []);
          setActiveVault(res.active);
          notify(`Reopened vault "${name}"`);
        } catch (err) {
          setStatusError(err instanceof Error ? err.message : 'Failed to reopen vault');
        }
      })();
    },
    [notify],
  );

  const handleDeleteVault = useCallback(
    (name: string) => {
      setModal({
        kind: 'confirm',
        title: `Delete vault "${name}"?`,
        description: `This permanently deletes the "${name}" folder and all notes inside it from disk. This cannot be undone.`,
        confirmLabel: 'Delete vault',
        danger: true,
        onConfirm: () => {
          void (async () => {
            try {
              const wasActive = name === activeVault;
              const res = await api.deleteVault(name);
              setVaults(res.vaults);
              setHiddenVaults(res.hidden_vaults ?? []);
              setActiveVault(res.active);
              if (wasActive) {
                await reloadActiveVaultAfterChange(res.active);
              }
              notify(`Deleted vault "${name}"`);
            } catch (err) {
              setStatusError(err instanceof Error ? err.message : 'Failed to delete vault');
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
        notify(`Linked mention in "${src.title}"`);
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to link mention');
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
        setStatusError(err instanceof Error ? err.message : 'Failed to toggle task');
      }
    },
    [activeNote],
  );

  const handleReindex = useCallback(async () => {
    setReindexing(true);
    try {
      await api.reindex();
      await refreshVault();
      if (activeNote) {
        const refreshed = await api.getNote(activeNote.path);
        setActiveNote(refreshed);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to reindex vault');
    } finally {
      setReindexing(false);
    }
  }, [activeNote, refreshVault]);

  const handleCloseTab = useCallback(
    (tabPath: string) => {
      setOpenTabs((prev) => {
        const idx = prev.indexOf(tabPath);
        const next = prev.filter((p) => p !== tabPath);
        if (activeNote?.path === tabPath) {
          const fallback = next[Math.max(0, idx - 1)] ?? next[0];
          if (fallback) {
            void openNote(fallback);
          } else {
            setActiveNote(null);
            setDraft('');
          }
        }
        return next;
      });
    },
    [activeNote, openNote],
  );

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
        notify(
          `Renamed and updated links in ${res.updated_links} note${res.updated_links === 1 ? '' : 's'}.`,
        );
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to rename note');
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

  const handleEditorScrollRatio = useCallback((ratio: number) => {
    const el = previewScrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) return;
    el.scrollTop = ratio * max;
  }, []);

  const highlightText = (text: string, query: string) => {
    const q = query.trim();
    if (!q) return text;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map((part, i) =>
      part.toLowerCase() === q.toLowerCase() ? (
        <mark key={i} className="search-mark">
          {part}
        </mark>
      ) : (
        part
      ),
    );
  };

  const wordStats = useMemo(() => {
    const stripped = draft.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').trim();
    if (!stripped) return { words: 0, chars: 0, mins: 0 };
    const words = stripped.split(/\s+/).filter(Boolean).length;
    return { words, chars: stripped.length, mins: Math.max(1, Math.ceil(words / 220)) };
  }, [draft]);

  const paletteActions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [
      { id: 'daily', label: 'Open Daily Note', detail: settings.dailyFolder, icon: 'daily', run: () => void handleOpenDailyNote() },
      { id: 'graph', label: 'Toggle Graph View', icon: 'graph', run: () => { setShowCalendar(false); setShowGraph((v) => !v); } },
      { id: 'calendar', label: 'Toggle Calendar View', icon: 'daily', run: () => { setShowGraph(false); setShowCalendar((v) => !v); } },
      { id: 'tasks', label: 'Open Tasks View', icon: 'tasks', run: () => { setSidebarTab('tasks'); setLeftOpen(true); } },
      { id: 'focus', label: 'Toggle Focus Mode', detail: 'Ctrl+\\', icon: 'live', run: () => { const open = !(leftOpen || rightOpen); setLeftOpen(open); setRightOpen(open); } },
      { id: 'theme', label: `Switch Theme (${settings.theme})`, icon: 'theme', run: () => updateSettings({ theme: nextThemePref(settings.theme) }) },
      { id: 'live', label: `${settings.livePreview ? 'Disable' : 'Enable'} Live Preview`, icon: 'live', run: () => updateSettings({ livePreview: !settings.livePreview }) },
      { id: 'settings', label: 'Open Settings', detail: 'Ctrl+,', icon: 'settings', run: () => setSettingsOpen(true) },
      { id: 'reindex', label: 'Reindex Vault', icon: 'reindex', run: () => void handleReindex() },
    ];
    if (!readOnly) {
      list.unshift({ id: 'new', label: 'New Note', icon: 'new', run: () => handleCreateNote() });
      if (multiVault) {
        list.push({ id: 'vault', label: 'New Vault', icon: 'vault', run: handleCreateVault });
      }
    }
    return list;
  }, [
    handleCreateNote,
    handleCreateVault,
    handleOpenDailyNote,
    handleReindex,
    multiVault,
    readOnly,
    settings.dailyFolder,
    settings.livePreview,
    settings.theme,
    updateSettings,
  ]);

  const activeTagObj = selectedTag
    ? tags.find((t) => t.tag.toLowerCase() === selectedTag.toLowerCase())
    : null;

  if (!authReady) {
    return (
      <div
        className="flex h-screen w-screen items-center justify-center"
        style={{ background: 'var(--bg-base)', color: 'var(--text-muted)' }}
      >
        <div className="flex items-center gap-2.5 text-sm">
          <img src="/favicon.svg" alt="Rhyolite" className="h-6 w-6 animate-pulse" />
          <span>Loading Rhyolite...</span>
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
        onSuccess={(username, role) => {
          setAuthNeedsSetup(false);
          setAuthEnabled(true);
          setAuthUser(username);
          setAuthRole(role ?? null);
          setAuthenticated(true);
        }}
      />
    );
  }

  return (
    <div
      className="flex h-screen w-screen overflow-hidden"
      style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}
    >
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
              title="Collapse sidebar (Ctrl+\)"
              aria-label="Collapse sidebar"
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
              title="Drag to resize sidebar"
              className="hidden md:block absolute -right-1 inset-y-0 z-20 w-2 cursor-col-resize hover:bg-[var(--accent)]/25 transition-colors"
            />
          {/* Brand header (clean h-14 rail matching Securo) */}
          <div
            className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2.5">
              <img src="/favicon.svg" alt="Rhyolite" className="h-6 w-6 shrink-0" />
              <span className="text-[17px] font-bold tracking-tight">Rhyolite</span>
            </div>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-medium"
              style={{
                background: 'var(--bg-elevated)',
                color: 'var(--text-muted)',
              }}
            >
              v{APP_VERSION}
            </span>
          </div>

          <div className="border-b px-2.5 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => setSwitcherOpen(true)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              <span>Quick switch</span>
              <kbd
                className="rounded-md border px-1.5 py-0.5 text-[10px]"
                style={{ borderColor: 'var(--border)' }}
              >
                Ctrl+K
              </kbd>
            </button>
          </div>

          {/* Segmented sidebar tabs */}
          <div className="border-b px-2.5 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <div
              className="grid grid-cols-4 gap-0.5 rounded-lg border p-0.5 text-[11px]"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {(
                [
                  ['explorer', FolderOpen, 'Files'],
                  ['search', Search, 'Search'],
                  ['tags', Hash, 'Tags'],
                  ['tasks', CheckSquare, 'Tasks'],
                ] as const
              ).map(([tab, Icon, label]) => {
                const active = sidebarTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setSidebarTab(tab)}
                    className="flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 font-medium transition-all"
                    style={{
                      background: active ? 'var(--bg-sidebar)' : undefined,
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                      boxShadow: active ? '0 1px 2px rgba(0, 0, 0, 0.08)' : undefined,
                    }}
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sidebar body */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {sidebarTab === 'explorer' && (
              <>
                {/* Contextual Files action bar */}
                <div
                  ref={templateMenuRef}
                  className="sticky top-0 z-10 flex items-center justify-between gap-1 border-b px-2.5 py-1.5"
                  style={{
                    background: 'var(--bg-sidebar)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-1">
                    {!readOnly && (
                      <button
                        type="button"
                        title="New note"
                        onClick={() => void handleCreateNote()}
                        className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors hover:opacity-90"
                        style={{
                          background: 'var(--accent-surface)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        <FilePlus size={13} />
                        <span>New</span>
                      </button>
                    )}
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        title="Today's daily note"
                        onClick={() => void handleOpenDailyNote()}
                        className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <CalendarDays size={13} />
                      </button>
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            title="New note from template"
                            onClick={() => setTemplateMenuOpen((v) => !v)}
                            className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <FileCode2 size={13} />
                          </button>
                          <button
                            type="button"
                            title="New folder"
                            onClick={() => void handleCreateFolder()}
                            className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <FolderPlus size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      title={foldersCollapsed ? 'Expand all folders' : 'Collapse all folders'}
                      onClick={() => {
                        const nextCollapsed = !foldersCollapsed;
                        setFoldersCollapsed(nextCollapsed);
                        setExpandSignal((prev) => ({
                          mode: nextCollapsed ? 'collapse' : 'expand',
                          seq: (prev?.seq ?? 0) + 1,
                        }));
                      }}
                      className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {foldersCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
                    </button>
                    <button
                      type="button"
                      title="Reindex vault"
                      onClick={() => void handleReindex()}
                      className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <RefreshCw size={12} className={reindexing ? 'animate-spin' : ''} />
                    </button>
                  </div>

                  {templateMenuOpen && (
                    <div
                      className="absolute left-2.5 top-10 z-40 w-52 overflow-hidden rounded-[10px] border p-1 text-xs"
                      style={{
                        background: 'var(--bg-sidebar)',
                        borderColor: 'var(--border)',
                        boxShadow: 'var(--shadow-modal)',
                      }}
                    >
                      <div
                        className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Templates
                      </div>
                      {templates.length === 0 ? (
                        <div className="px-2 py-2" style={{ color: 'var(--text-muted)' }}>
                          Add .md files to a Templates/ folder.
                        </div>
                      ) : (
                        templates.map((tpl) => (
                          <button
                            key={tpl.path}
                            type="button"
                            onClick={() => void handleCreateFromTemplate(tpl)}
                            className="flex w-full items-center rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <span className="truncate">{tpl.title}</span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {(pinnedNotes.length > 0 || recentNotes.length > 0) && (
                  <div
                    className="mx-2 mb-1.5 space-y-2 border-b pb-2"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    {pinnedNotes.length > 0 && (
                      <div>
                        <div
                          className="mb-1 flex items-center gap-1 px-1 text-[10px] font-semibold uppercase tracking-wider"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Pin size={10} />
                          Pinned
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
                                  title="Unpin note"
                                  aria-label={`Unpin ${title}`}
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
                    )}
                    {recentNotes.filter((p) => !pinnedNotes.includes(p)).length > 0 && (
                      <div>
                        <div
                          className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Recent
                        </div>
                        <div className="space-y-0.5">
                          {recentNotes
                            .filter((p) => !pinnedNotes.includes(p))
                            .slice(0, 4)
                            .map((p) => {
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
                                      color: isAct ? 'var(--accent-fg)' : 'var(--text-secondary)',
                                    }}
                                  >
                                    {title}
                                  </button>
                                  <button
                                    type="button"
                                    title="Pin note"
                                    aria-label={`Pin ${title}`}
                                    onClick={() => togglePinNote(p)}
                                    className="rounded p-1 opacity-0 transition-opacity hover:bg-[var(--bg-hover)] group-hover:opacity-100"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    <Pin size={11} />
                                  </button>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <FileTree
                  nodes={tree}
                  activePath={activeNote?.path ?? null}
                  readOnly={readOnly}
                  expandSignal={expandSignal}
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
                  onRename={(n) => void handleRename(n)}
                  onDelete={(n) => void handleDelete(n)}
                  onMove={(src, folder) => void handleMove(src, folder)}
                />
              </>
            )}

            {sidebarTab === 'search' && (
              <div className="p-2">
                <div
                  className="mb-2 flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 focus-within:border-[var(--accent)]"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border)',
                  }}
                >
                  <Search size={12} style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setSearchActiveIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setSearchActiveIdx((i) => Math.min(i + 1, Math.max(searchResults.length - 1, 0)));
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setSearchActiveIdx((i) => Math.max(i - 1, 0));
                      } else if (e.key === 'Enter' && searchResults[searchActiveIdx]) {
                        e.preventDefault();
                        void openNote(searchResults[searchActiveIdx].path);
                      }
                    }}
                    placeholder="Search or tag:#x, path:Tour/, has:task"
                    autoFocus
                    className="w-full bg-transparent text-xs outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => {
                        setSearchQuery('');
                        setSearchResults([]);
                        setSearchActiveIdx(0);
                      }}
                      className="rounded p-0.5 hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                <div className="mb-2 flex flex-wrap gap-1 px-0.5">
                  {['tag:#', 'path:', 'has:task'].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setSearchQuery((q) => (q.trim() ? `${q.trim()} ${chip}` : chip))
                      }
                      className="rounded border px-1.5 py-0.5 text-[10px] transition-colors hover:border-[var(--accent)]"
                      style={{
                        background: 'var(--bg-base)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                {searchQuery.trim() && searchResults.length === 0 ? (
                  <p
                    className="px-2 py-4 text-center text-xs"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    No results found.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {searchResults.map((res, idx) => {
                      const isSel = idx === searchActiveIdx;
                      return (
                        <button
                          key={res.path}
                          type="button"
                          onMouseEnter={() => setSearchActiveIdx(idx)}
                          onClick={() => void openNote(res.path)}
                          className="w-full rounded-lg border p-2 text-left transition-colors hover:border-[var(--accent)]"
                          style={{
                            background: isSel ? 'var(--accent-surface)' : 'var(--bg-elevated)',
                            borderColor: isSel ? 'var(--accent)' : 'var(--border-subtle)',
                          }}
                        >
                          <div className="truncate text-xs font-medium">
                            {highlightText(res.title, searchQuery)}
                          </div>
                          <div
                            className="truncate text-[10px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {res.folder || 'root'}
                          </div>
                          {res.snippet && (
                            <div
                              className="mt-1 line-clamp-2 text-[11px] leading-snug"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {highlightText(res.snippet, searchQuery)}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {sidebarTab === 'tasks' && (() => {
              const tf = taskFilter.trim().toLowerCase();
              const filteredTasks = tf
                ? tasksList.filter(
                    (t) =>
                      t.text.toLowerCase().includes(tf) ||
                      t.title.toLowerCase().includes(tf) ||
                      t.path.toLowerCase().includes(tf),
                  )
                : tasksList;
              const grouped = new Map<string, { title: string; path: string; items: TaskItem[] }>();
              for (const t of filteredTasks) {
                const existing = grouped.get(t.path);
                if (existing) existing.items.push(t);
                else grouped.set(t.path, { title: t.title, path: t.path, items: [t] });
              }
              const groups = Array.from(grouped.values());

              return (
                <div className="p-2 text-xs">
                  <div
                    className="mb-2 flex items-center gap-1.5 rounded-md border px-2 py-1 focus-within:border-[var(--accent)]"
                    style={{
                      background: 'var(--bg-base)',
                      borderColor: 'var(--border)',
                    }}
                  >
                    <Search size={11} style={{ color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      value={taskFilter}
                      onChange={(e) => setTaskFilter(e.target.value)}
                      placeholder="Filter tasks or notes..."
                      className="w-full bg-transparent text-[11px] outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                    {taskFilter && (
                      <button
                        type="button"
                        aria-label="Clear task filter"
                        onClick={() => setTaskFilter('')}
                        className="rounded p-0.5 hover:bg-[var(--bg-hover)]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                  <div className="mb-2 flex items-center justify-between px-1">
                    <span
                      className="text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {filteredTasks.length} task{filteredTasks.length === 1 ? '' : 's'}
                    </span>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={showCompletedTasks}
                        onChange={(e) => setShowCompletedTasks(e.target.checked)}
                        className="h-3 w-3 rounded accent-[var(--accent)]"
                      />
                      <span style={{ color: 'var(--text-muted)' }}>Done</span>
                    </label>
                  </div>
                  {groups.length === 0 ? (
                    <p
                      className="px-2 py-4 text-center text-xs"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      No {showCompletedTasks ? '' : 'open '}tasks found.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {groups.map((grp) => {
                        const doneCount = grp.items.filter((i) => i.checked).length;
                        return (
                          <div
                            key={grp.path}
                            className="overflow-hidden rounded-lg border"
                            style={{
                              background: 'var(--bg-elevated)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => void openNote(grp.path)}
                              className="flex w-full items-center justify-between border-b px-2.5 py-1.5 text-left text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                              style={{
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              <span className="truncate">{grp.title}</span>
                              <span className="ml-2 shrink-0 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                {showCompletedTasks ? `${doneCount}/${grp.items.length}` : grp.items.length}
                              </span>
                            </button>
                            <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                              {grp.items.map((task) => (
                                <label
                                  key={`${task.path}:${task.line}`}
                                  className="flex cursor-pointer items-start gap-2 px-2.5 py-1.5"
                                >
                                  <input
                                    type="checkbox"
                                    checked={task.checked}
                                    disabled={readOnly}
                                    onChange={() => void handleToggleGlobalTask(task.path, task.line)}
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded accent-[var(--accent)]"
                                  />
                                  <span
                                    className={`min-w-0 flex-1 break-words leading-snug ${
                                      task.checked ? 'line-through opacity-60' : ''
                                    }`}
                                    style={{ color: 'var(--text-primary)' }}
                                  >
                                    {task.text}
                                  </span>
                                </label>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {sidebarTab === 'tags' && (
              <div className="p-2">
                {tags.length === 0 ? (
                  <p
                    className="px-2 py-4 text-center text-xs"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    No tags indexed yet.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-1.5 pb-2">
                      {tags.map((t) => {
                        const active =
                          selectedTag?.toLowerCase() === t.tag.toLowerCase();
                        return (
                          <button
                            key={t.tag}
                            type="button"
                            onClick={() =>
                              setSelectedTag(active ? null : t.tag)
                            }
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                            style={{
                              background: active
                                ? 'var(--accent)'
                                : 'var(--accent-soft)',
                              color: active ? '#ffffff' : 'var(--accent)',
                            }}
                          >
                            #{t.tag}
                            <span className="opacity-75">{t.count}</span>
                          </button>
                        );
                      })}
                    </div>
                    {activeTagObj && (
                      <div
                        className="mt-2 space-y-1 border-t pt-2"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <div
                          className="px-1 text-[10px] font-semibold uppercase tracking-wider"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Notes with #{activeTagObj.tag}
                        </div>
                        {activeTagObj.notes.map((p) => {
                          const title = p.split('/').pop()?.replace(/\.md$/i, '') ?? p;
                          return (
                            <button
                              key={p}
                              type="button"
                              onClick={() => void openNote(p)}
                              className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-[var(--bg-hover)]"
                            >
                              <span className="truncate">{title}</span>
                              <span
                                className="ml-2 shrink-0 text-[10px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : 'root'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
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
              hiddenVaults={hiddenVaults}
              multiVault={multiVault}
              readOnly={readOnly}
              onSelect={(name) => void handleSelectVault(name)}
              onCreate={handleCreateVault}
              onRename={handleRenameVault}
              onClose={handleCloseVault}
              onReopen={handleReopenVault}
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
                    {settings.displayName.trim() || authUser || 'Local Vault'}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {readOnly ? 'Read-only mode' : `${notes.length} notes indexed`}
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
                    Settings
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
                    Theme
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
                  Reindex vault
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
                      Sign out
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
                    {settings.displayName.trim() || authUser || 'Local Vault'}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {readOnly ? 'Read-only' : `${notes.length} notes`}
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
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header
          className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              title="Toggle left sidebar"
              onClick={() => setLeftOpen((v) => !v)}
              className="rounded p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <PanelLeft size={15} />
            </button>

            <div className="flex min-w-0 items-center gap-1.5 truncate text-xs">
              {showGraph ? (
                <span className="font-medium">Graph View</span>
              ) : showCalendar ? (
                <span className="font-medium">Calendar</span>
              ) : activeNote ? (
                <>
                  {activeNote.folder && (
                    <span
                      className="hidden truncate sm:inline"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {activeNote.folder} /
                    </span>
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
                      title={readOnly ? activeNote.title : 'Click to rename note'}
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
                      Read-only
                    </span>
                  ) : (
                    <span
                      className="ml-2 shrink-0 text-[11px]"
                      style={{
                        color:
                          saveState === 'error'
                            ? 'var(--danger)'
                            : saveState === 'saved'
                              ? 'var(--text-muted)'
                              : 'var(--accent)',
                      }}
                    >
                      {saveState === 'saved' && 'Saved'}
                      {saveState === 'dirty' && 'Unsaved'}
                      {saveState === 'saving' && 'Saving...'}
                      {saveState === 'error' && 'Save error'}
                    </span>
                  )}
                </>
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>No note selected</span>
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
                  ['edit', PenLine, 'Edit'],
                  ['split', Columns2, 'Split'],
                  ['preview', Eye, 'Preview'],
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
                    className="flex items-center gap-1 rounded px-2 py-1 transition-colors"
                    style={{
                      background: active ? 'var(--bg-elevated)' : undefined,
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    <Icon size={13} />
                    <span className="hidden md:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              title="Toggle calendar view"
              onClick={() => {
                setShowGraph(false);
                setShowCalendar((v) => !v);
              }}
              className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                background: showCalendar ? 'var(--bg-active)' : undefined,
                color: showCalendar ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <CalendarDays size={15} />
            </button>

            <button
              type="button"
              title="Toggle graph view"
              onClick={() => {
                setShowCalendar(false);
                setShowGraph((v) => !v);
              }}
              className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                background: showGraph ? 'var(--bg-active)' : undefined,
                color: showGraph ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <Network size={15} />
            </button>

            <button
              type="button"
              title="Toggle inspector"
              onClick={() => setRightOpen((v) => !v)}
              className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <PanelRight size={15} />
            </button>
          </div>
        </header>

        {conflict && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs"
            style={{
              background: 'rgba(245, 158, 11, 0.14)',
              borderColor: 'rgba(245, 158, 11, 0.35)',
              color: 'var(--warning)',
            }}
          >
            <span>
              This note changed externally on disk. Choose whether to reload it or keep your edits.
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
                Reload from disk
              </button>
              <button
                type="button"
                onClick={() => void flushSave(conflict.path, draft, true)}
                className="rounded-md px-2.5 py-1 font-medium text-white"
                style={{ background: 'var(--warning)' }}
              >
                Overwrite anyway
              </button>
            </div>
          </div>
        )}

        {statusError && (
          <div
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
              Dismiss
            </button>
          </div>
        )}

        {statusNotice && (
          <div
            className="flex items-center justify-between border-b px-4 py-1.5 text-xs"
            style={{
              background: 'var(--accent-soft)',
              borderColor: 'var(--border)',
              color: 'var(--accent)',
            }}
          >
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Open Note Tabs */}
        {!showGraph && !showCalendar && openTabs.length > 0 && (
          <div
            className="flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2 py-1"
            style={{
              background: 'var(--bg-base)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {openTabs.map((tabPath) => {
              const title = tabPath.split('/').pop()?.replace(/\.md$/i, '') ?? tabPath;
              const isActive = activeNote?.path === tabPath;
              return (
                <div
                  key={tabPath}
                  onMouseDown={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      handleCloseTab(tabPath);
                    }
                  }}
                  onClick={() => void openNote(tabPath)}
                  className="group flex max-w-[180px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] transition-colors"
                  style={{
                    background: isActive ? 'var(--bg-sidebar)' : 'transparent',
                    borderColor: isActive ? 'var(--border)' : 'transparent',
                    color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  <span className={`truncate ${isActive ? 'font-medium' : ''}`}>{title}</span>
                  <button
                    type="button"
                    aria-label={`Close ${title}`}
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
            <GraphView
              key={activeVault}
              activePath={activeNote?.path ?? null}
              onSelectNote={(p) => void openNote(p)}
              theme={resolvedTheme}
            />
          ) : showCalendar ? (
            <CalendarView
              notes={notes}
              dailyFolder={settings.dailyFolder}
              activePath={activeNote?.path ?? null}
              readOnly={readOnly}
              onOpenDate={(d) => void handleOpenDailyNote(d)}
              onSelectNote={(p) => void openNote(p)}
            />
          ) : !activeNote ? (
            <div
              className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"
              style={{ color: 'var(--text-muted)' }}
            >
              <img src="/favicon.svg" alt="Rhyolite" className="h-12 w-12 opacity-80" />
              <div className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                Welcome to Rhyolite
              </div>
              <p className="max-w-sm text-xs">
                Select a note from the sidebar, press Ctrl+K to jump quickly, or create a new note.
              </p>
              <button
                type="button"
                onClick={() => void handleCreateNote()}
                className="mt-1 rounded-md px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
                style={{ background: 'var(--accent)' }}
              >
                Create Note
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
              onToggleLivePreview={() => updateSettings({ livePreview: !settings.livePreview })}
              onChange={handleDraftChange}
              onSave={() => void flushSave()}
              onUploadFile={handleUploadFile}
              onOpenWikilink={(t) => void handleOpenWikilink(t)}
              onCursorChange={(line, col) => setCursorPos({ line, col })}
            />
          ) : viewMode === 'preview' ? (
            <MarkdownPreview
              content={draft}
              frontmatter={activeNote.frontmatter}
              notes={notes}
              theme={resolvedTheme}
              readOnly={readOnly}
              onOpenWikilink={(t, r, h) => void handleOpenWikilink(t, r, h)}
              onSelectTag={handleSelectTag}
              onToggleTask={handleToggleTask}
              onOpenImage={(src, alt) => setLightboxImage({ src, alt })}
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
                  onToggleLivePreview={() => updateSettings({ livePreview: !settings.livePreview })}
                  onChange={handleDraftChange}
                  onSave={() => void flushSave()}
                  onUploadFile={handleUploadFile}
                  onOpenWikilink={(t) => void handleOpenWikilink(t)}
                  onScrollRatio={handleEditorScrollRatio}
                  onCursorChange={(line, col) => setCursorPos({ line, col })}
                />
              </div>
              <div className="min-h-0">
                <MarkdownPreview
                  content={draft}
                  frontmatter={activeNote.frontmatter}
                  notes={notes}
                  theme={resolvedTheme}
                  readOnly={readOnly}
                  scrollContainerRef={previewScrollRef}
                  onOpenWikilink={(t, r, h) => void handleOpenWikilink(t, r, h)}
                  onSelectTag={handleSelectTag}
                  onToggleTask={handleToggleTask}
                  onOpenImage={(src, alt) => setLightboxImage({ src, alt })}
                />
              </div>
            </div>
          )}
        </div>

        {/* Quiet status bar */}
        {!showGraph && !showCalendar && activeNote && (
          <footer
            className="flex h-7 shrink-0 items-center justify-between border-t px-4 text-[11px]"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <div className="flex items-center gap-3">
              <span>{wordStats.words} words</span>
              <span className="hidden sm:inline">{wordStats.chars} chars</span>
              {wordStats.mins > 0 && (
                <span className="hidden sm:inline">{wordStats.mins} min read</span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {viewMode !== 'preview' && (
                <span>
                  Ln {cursorPos.line}, Col {cursorPos.col}
                </span>
              )}
              <span className="hidden md:inline">Ctrl+\ focus</span>
            </div>
          </footer>
        )}
      </main>

      {/* Right Inspector */}
      {rightOpen && (
        <aside
          className="relative hidden h-full shrink-0 flex-col border-l xl:flex"
          style={{
            width: `${rightWidth}px`,
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          {/* Resize handle */}
          <div
            onPointerDown={startResizeRight}
            title="Drag to resize inspector"
            className="absolute -left-1 inset-y-0 z-20 w-2 cursor-col-resize hover:bg-[var(--accent)]/25 transition-colors"
          />
          <div
            className="flex h-14 shrink-0 items-center border-b px-4 text-xs font-semibold uppercase tracking-wider"
            style={{
              borderColor: 'var(--border)',
              color: 'var(--text-muted)',
            }}
          >
            Inspector
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <RightInspector
              note={activeNote}
              draft={draft}
              readOnly={readOnly}
              onSelectNote={(p) => void openNote(p)}
              onOpenWikilink={(t, r) => void handleOpenWikilink(t, r)}
              onSelectTag={handleSelectTag}
              onLinkMention={(src, title) => void handleLinkMention(src, title)}
              onJumpToHeading={handleJumpToHeading}
            />
          </div>
        </aside>
      )}

      <QuickSwitcher
        open={switcherOpen}
        notes={notes}
        actions={paletteActions}
        onClose={() => setSwitcherOpen(false)}
        onSelectNote={(p) => void openNote(p)}
        onCreateNote={(name) => void handleCreateNote(undefined, name)}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        noteCount={notes.length}
        authUser={authUser}
        authRole={authRole}
        authEnabled={authEnabled}
        allowRegistration={authAllowRegistration}
        readOnly={readOnly}
        reindexing={reindexing}
        onClose={() => setSettingsOpen(false)}
        onUpdate={updateSettings}
        onReset={resetSettings}
        onReindex={() => void handleReindex()}
        onAuthChange={(status) => {
          setAuthEnabled(status.enabled);
          setAuthNeedsSetup(Boolean(status.needs_setup));
          setAuthenticated(status.authenticated);
          setAuthUser(status.username);
          setAuthRole(status.role ?? null);
          setAuthAllowRegistration(Boolean(status.allow_registration));
        }}
      />

      <AppModal modal={modal} onClose={() => setModal(null)} />
      {lightboxImage && (
        <ImageLightbox
          src={lightboxImage.src}
          alt={lightboxImage.alt}
          onClose={() => setLightboxImage(null)}
        />
      )}
    </div>
  );
}
