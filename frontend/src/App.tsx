import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Columns2,
  Eye,
  FileCode2,
  FilePlus,
  FolderOpen,
  FolderPlus,
  Hash,
  LogOut,
  Moon,
  Network,
  PanelLeft,
  PanelRight,
  PenLine,
  RefreshCw,
  Search,
  Sun,
} from 'lucide-react';
import { api, setUnauthorizedHandler } from './api';
import { FileTree } from './components/FileTree';
import { GraphView } from './components/GraphView';
import { LoginPage } from './components/LoginPage';
import { MarkdownEditor } from './components/MarkdownEditor';
import { MarkdownPreview } from './components/MarkdownPreview';
import { QuickSwitcher } from './components/QuickSwitcher';
import { RightInspector } from './components/RightInspector';
import type {
  NoteDetail,
  NoteSummary,
  SearchResult,
  SidebarTab,
  TagItem,
  TemplateItem,
  TreeNode,
  ViewMode,
} from './types';
import { toggleTaskCheckbox } from './utils/markdown';

type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

const LS_THEME = 'rhyolite_theme';
const LS_VIEW = 'rhyolite_view_mode';
const LS_LAST_NOTE = 'rhyolite_last_note';

function loadTheme(): 'dark' | 'light' {
  const saved = localStorage.getItem(LS_THEME);
  return saved === 'light' ? 'light' : 'dark';
}

function loadViewMode(): ViewMode {
  const saved = localStorage.getItem(LS_VIEW);
  if (saved === 'edit' || saved === 'split' || saved === 'preview') return saved;
  return 'split';
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(loadTheme);
  const [viewMode, setViewMode] = useState<ViewMode>(loadViewMode);
  const [showGraph, setShowGraph] = useState(false);
  const [leftOpen, setLeftOpen] = useState(() => window.innerWidth > 900);
  const [rightOpen, setRightOpen] = useState(() => window.innerWidth > 1180);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('explorer');
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authUser, setAuthUser] = useState<string | null>(null);
  const [readOnly, setReadOnly] = useState(false);

  const [tree, setTree] = useState<TreeNode[]>([]);
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [tags, setTags] = useState<TagItem[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);

  const [activeNote, setActiveNote] = useState<NoteDetail | null>(null);
  const [draft, setDraft] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [reindexing, setReindexing] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const latestDraftRef = useRef('');
  const latestPathRef = useRef<string | null>(null);

  latestDraftRef.current = draft;
  latestPathRef.current = activeNote?.path ?? null;

  // Apply theme class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem(LS_THEME, theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(LS_VIEW, viewMode);
  }, [viewMode]);

  const notify = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const refreshVault = useCallback(async () => {
    const [treeRes, notesRes, tagsRes, tplRes] = await Promise.all([
      api.tree(),
      api.notes(),
      api.tags(),
      api.templates().catch(() => ({ templates: [] as TemplateItem[] })),
    ]);
    setTree(treeRes.tree);
    setNotes(notesRes.notes);
    setTags(tagsRes.tags);
    setTemplates(tplRes.templates);
    return notesRes.notes;
  }, []);

  const openNote = useCallback(async (path: string) => {
    try {
      setStatusError(null);
      const detail = await api.getNote(path);
      setActiveNote(detail);
      setDraft(detail.content);
      setSaveState('saved');
      setShowGraph(false);
      localStorage.setItem(LS_LAST_NOTE, detail.path);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to open note');
    }
  }, []);

  const flushSave = useCallback(
    async (pathOverride?: string, contentOverride?: string) => {
      const targetPath = pathOverride ?? latestPathRef.current;
      const content = contentOverride ?? latestDraftRef.current;
      if (!targetPath) return;

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      setSaveState('saving');
      try {
        const saved = await api.saveNote(targetPath, content);
        if (latestPathRef.current === targetPath) {
          setActiveNote(saved);
          setSaveState('saved');
          setStatusError(null);
        }
        await refreshVault();
      } catch (err) {
        setSaveState('error');
        setStatusError(err instanceof Error ? err.message : 'Failed to save note');
      }
    },
    [refreshVault],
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
        setAuthenticated(status.authenticated);
        setAuthUser(status.username);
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

  // Initial vault load (only when authenticated)
  useEffect(() => {
    if (!authReady || !authenticated) return;
    let mounted = true;
    refreshVault()
      .then((list) => {
        if (!mounted || list.length === 0) return;
        const last = localStorage.getItem(LS_LAST_NOTE);
        const match =
          list.find((n) => n.path === last) ??
          list.find((n) => n.title.toLowerCase() === 'welcome') ??
          list[0];
        if (match) openNote(match.path);
      })
      .catch((err) => {
        if (mounted) {
          setStatusError(err instanceof Error ? err.message : 'Failed to load vault');
        }
      });
    return () => {
      mounted = false;
    };
  }, [authReady, authenticated, refreshVault, openNote]);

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

  // Global keyboard shortcuts (Ctrl+K / Cmd+K, Ctrl+S / Cmd+S)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSwitcherOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushSave();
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
      saveTimerRef.current = window.setTimeout(() => {
        void flushSave(undefined, next);
      }, 650);
    },
    [flushSave],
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

  const handleCreateNote = useCallback(
    async (folder?: string, suggestedName?: string) => {
      const raw =
        suggestedName ?? window.prompt('New note name (without .md):', 'Untitled');
      if (!raw) return;
      const trimmed = raw.trim();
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
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to create note');
      }
    },
    [refreshVault],
  );

  const handleCreateFolder = useCallback(
    async (parent?: string) => {
      const raw = window.prompt('New folder name:');
      if (!raw?.trim()) return;
      const rel = parent ? `${parent}/${raw.trim()}` : raw.trim();
      try {
        await api.createFolder(rel);
        await refreshVault();
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to create folder');
      }
    },
    [refreshVault],
  );

  const handleRename = useCallback(
    async (node: TreeNode) => {
      const next = window.prompt(
        `Rename ${node.type}:`,
        node.type === 'note' ? node.path.replace(/\.md$/i, '') : node.path,
      );
      if (!next?.trim()) return;
      try {
        const res = await api.rename(node.path, next.trim());
        await refreshVault();
        if (res.updated_links > 0) {
          notify(`Renamed and updated links in ${res.updated_links} note${res.updated_links === 1 ? '' : 's'}.`);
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

  const handleOpenDailyNote = useCallback(async () => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;
    const relPath = `Daily/${dateStr}.md`;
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
      localStorage.setItem(LS_LAST_NOTE, created.path);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to create daily note');
    }
  }, [notes, openNote, readOnly, refreshVault]);

  const handleCreateFromTemplate = useCallback(
    async (tpl: TemplateItem) => {
      setTemplateMenuOpen(false);
      const rawName = window.prompt(`New note name (from "${tpl.title}"):`, 'Untitled');
      if (!rawName?.trim()) return;
      const cleanName = rawName.trim();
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
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to create note from template');
      }
    },
    [refreshVault],
  );

  const handleUploadFile = useCallback(
    async (file: File): Promise<string | null> => {
      try {
        const res = await api.uploadAttachment(file);
        notify(`Uploaded ${res.filename}`);
        return res.path;
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to upload file');
        return null;
      }
    },
    [notify],
  );

  const handleDelete = useCallback(
    async (node: TreeNode) => {
      const ok = window.confirm(
        node.type === 'folder'
          ? `Delete folder "${node.path}" and all notes inside?`
          : `Delete note "${node.path}"?`,
      );
      if (!ok) return;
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
    },
    [activeNote, openNote, refreshVault],
  );

  const handleOpenWikilink = useCallback(
    async (target: string, resolvedPath?: string) => {
      if (resolvedPath) {
        await openNote(resolvedPath);
        return;
      }
      const create = window.confirm(`Note "${target}" does not exist. Create it?`);
      if (create) {
        await handleCreateNote(undefined, target);
      }
    },
    [openNote, handleCreateNote],
  );

  const handleSelectTag = useCallback((tag: string) => {
    setSelectedTag(tag);
    setSidebarTab('tags');
    setLeftOpen(true);
  }, []);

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

  if (authEnabled && !authenticated) {
    return (
      <LoginPage
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onSuccess={(username) => {
          setAuthUser(username);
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
      {/* Left Sidebar */}
      {leftOpen && (
        <aside
          className="flex h-full w-64 shrink-0 flex-col border-r"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          {/* Brand + actions */}
          <div
            className="flex items-center justify-between border-b px-3 py-2.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2">
              <img src="/favicon.svg" alt="Rhyolite" className="h-5 w-5" />
              <span className="text-sm font-semibold tracking-tight">Rhyolite</span>
            </div>
            <div className="relative flex items-center gap-0.5">
              <button
                type="button"
                title="Today's daily note"
                onClick={() => void handleOpenDailyNote()}
                className="rounded p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <CalendarDays size={14} />
              </button>
              {!readOnly && (
                <>
                  <button
                    type="button"
                    title="New note"
                    onClick={() => void handleCreateNote()}
                    className="rounded p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <FilePlus size={14} />
                  </button>
                  <button
                    type="button"
                    title="New note from template"
                    onClick={() => setTemplateMenuOpen((v) => !v)}
                    className="rounded p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <FileCode2 size={14} />
                  </button>
                  <button
                    type="button"
                    title="New folder"
                    onClick={() => void handleCreateFolder()}
                    className="rounded p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <FolderPlus size={14} />
                  </button>
                </>
              )}
              <button
                type="button"
                title="Reindex vault"
                onClick={() => void handleReindex()}
                className="rounded p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <RefreshCw size={13} className={reindexing ? 'animate-spin' : ''} />
              </button>

              {templateMenuOpen && (
                <div
                  className="absolute right-0 top-9 z-40 w-52 overflow-hidden rounded-lg border p-1 text-xs"
                  style={{
                    background: 'var(--bg-elevated)',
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
          </div>

          {/* Sidebar tabs */}
          <div
            className="grid grid-cols-3 border-b p-1 text-xs"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {(
              [
                ['explorer', FolderOpen, 'Files'],
                ['search', Search, 'Search'],
                ['tags', Hash, 'Tags'],
              ] as const
            ).map(([tab, Icon, label]) => {
              const active = sidebarTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSidebarTab(tab)}
                  className="flex items-center justify-center gap-1 rounded-md py-1.5 font-medium transition-colors"
                  style={{
                    background: active ? 'var(--bg-elevated)' : undefined,
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  <Icon size={12} /> {label}
                </button>
              );
            })}
          </div>

          {/* Sidebar body */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {sidebarTab === 'explorer' && (
              <FileTree
                nodes={tree}
                activePath={activeNote?.path ?? null}
                readOnly={readOnly}
                onSelectNote={(p) => void openNote(p)}
                onCreateNote={(folder) => void handleCreateNote(folder)}
                onCreateFolder={(parent) => void handleCreateFolder(parent)}
                onRename={(n) => void handleRename(n)}
                onDelete={(n) => void handleDelete(n)}
                onMove={(src, folder) => void handleMove(src, folder)}
              />
            )}

            {sidebarTab === 'search' && (
              <div className="p-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notes, tags, text..."
                  autoFocus
                  className="mb-2 w-full rounded-md border px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                />
                {searchQuery.trim() && searchResults.length === 0 ? (
                  <p
                    className="px-2 py-4 text-center text-xs"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    No results found.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {searchResults.map((res) => (
                      <button
                        key={res.path}
                        type="button"
                        onClick={() => void openNote(res.path)}
                        className="w-full rounded-md border p-2 text-left transition-colors hover:border-[var(--accent)]"
                        style={{
                          background: 'var(--bg-elevated)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="truncate text-xs font-medium">{res.title}</div>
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
                            {res.snippet}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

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

          {/* Quick switcher hint */}
          <button
            type="button"
            onClick={() => setSwitcherOpen(true)}
            className="flex items-center justify-between border-t px-3 py-2 text-xs transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <span>Quick switch</span>
            <kbd
              className="rounded border px-1.5 py-0.5 text-[10px]"
              style={{ borderColor: 'var(--border)' }}
            >
              Ctrl+K
            </kbd>
          </button>
        </aside>
      )}

      {/* Center Pane */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header
          className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3"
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
                  <span className="truncate font-semibold">{activeNote.title}</span>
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
                const active = !showGraph && viewMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    title={label}
                    onClick={() => {
                      setShowGraph(false);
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
              title="Toggle graph view"
              onClick={() => setShowGraph((v) => !v)}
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
              title="Toggle theme"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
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

            {authEnabled && (
              <button
                type="button"
                title={authUser ? `Sign out (${authUser})` : 'Sign out'}
                onClick={() => void handleLogout()}
                className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <LogOut size={15} />
              </button>
            )}
          </div>
        </header>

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

        {/* Workspace content */}
        <div className="min-h-0 flex-1 overflow-hidden">
          {showGraph ? (
            <GraphView
              activePath={activeNote?.path ?? null}
              onSelectNote={(p) => void openNote(p)}
              theme={theme}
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
              onChange={handleDraftChange}
              onSave={() => void flushSave()}
              onUploadFile={handleUploadFile}
            />
          ) : viewMode === 'preview' ? (
            <MarkdownPreview
              content={draft}
              frontmatter={activeNote.frontmatter}
              notes={notes}
              theme={theme}
              readOnly={readOnly}
              onOpenWikilink={(t, r) => void handleOpenWikilink(t, r)}
              onSelectTag={handleSelectTag}
              onToggleTask={handleToggleTask}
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
                  onChange={handleDraftChange}
                  onSave={() => void flushSave()}
                  onUploadFile={handleUploadFile}
                />
              </div>
              <div className="min-h-0">
                <MarkdownPreview
                  content={draft}
                  frontmatter={activeNote.frontmatter}
                  notes={notes}
                  theme={theme}
                  readOnly={readOnly}
                  onOpenWikilink={(t, r) => void handleOpenWikilink(t, r)}
                  onSelectTag={handleSelectTag}
                  onToggleTask={handleToggleTask}
                />
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Right Inspector */}
      {rightOpen && (
        <aside
          className="hidden h-full w-64 shrink-0 flex-col border-l xl:flex"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          <div
            className="flex h-11 shrink-0 items-center border-b px-3 text-xs font-semibold"
            style={{
              borderColor: 'var(--border)',
              color: 'var(--text-secondary)',
            }}
          >
            Inspector
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <RightInspector
              note={activeNote}
              onSelectNote={(p) => void openNote(p)}
              onOpenWikilink={(t, r) => void handleOpenWikilink(t, r)}
              onSelectTag={handleSelectTag}
            />
          </div>
        </aside>
      )}

      <QuickSwitcher
        open={switcherOpen}
        notes={notes}
        onClose={() => setSwitcherOpen(false)}
        onSelectNote={(p) => void openNote(p)}
        onCreateNote={(name) => void handleCreateNote(undefined, name)}
        onOpenGraph={() => setShowGraph(true)}
      />
    </div>
  );
}
