import { useEffect, useMemo, useRef, useState } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useTranslation } from 'react-i18next';
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Files,
  FolderCog,
  FolderTree,
  HardDrive,
  ImageDown,
  Keyboard,
  LayoutTemplate,
  Lock,
  Palette,
  PenLine,
  RotateCcw,
  Search,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { AuthRole, AuthStatus, TemplateItem, VaultItem } from '../types';
import type { RhyoliteSettings } from '../utils/settings';
import { AccountTab } from './settings/AccountTab';
import { AppearanceTab } from './settings/AppearanceTab';
import { AuthTab } from './settings/AuthTab';
import { BackupTab } from './settings/BackupTab';
import { EditorTab } from './settings/EditorTab';
import { FileTreeTab } from './settings/FileTreeTab';
import { LayoutTab } from './settings/LayoutTab';
import { MaintenanceTab } from './settings/MaintenanceTab';
import { NotesFilesTab } from './settings/NotesFilesTab';
import { SettingsTabHeader } from './settings/SettingsTabHeader';
import { ShortcutsTab } from './settings/ShortcutsTab';
import { TrashTab } from './settings/TrashTab';
import { UsersPermissionsTab } from './settings/UsersPermissionsTab';
import { VaultTab } from './settings/VaultTab';
import { Button } from './ui/button';

type SettingsTab =
  | 'appearance'
  | 'layout'
  | 'editor'
  | 'shortcuts'
  | 'vault'
  | 'notesFiles'
  | 'fileTree'
  | 'trash'
  | 'backup'
  | 'maintenance'
  | 'maintenanceSpace'
  | 'maintenanceCleanup'
  | 'maintenanceConsistency'
  | 'maintenanceIntegrity'
  | 'maintenanceImages'
  | 'account'
  | 'auth'
  | 'usersPermissions';

interface SettingsModalProps {
  open: boolean;
  settings: RhyoliteSettings;
  noteCount: number;
  templates: TemplateItem[];
  activeVault: string;
  vaults: VaultItem[];
  multiVault: boolean;
  authUser: string | null;
  authRole: AuthRole | null;
  authEnabled: boolean;
  allowRegistration: boolean;
  readOnly: boolean;
  reindexing: boolean;
  onClose: () => void;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
  onReset: (scope?: 'device' | 'vault') => void;
  onReindex: () => void;
  onSelectVault: (name: string) => void;
  onCreateVault: () => void;
  onRenameVault: (name: string) => void;
  onCloseVault: (name: string) => void;
  onOpenVaultFolder: () => void;
  onDeleteVault: (name: string) => void;
  onAuthChange: (status: AuthStatus) => void;
  onOpenNote?: (path: string) => void;
  initialTab?: SettingsTab;
}

const DEVICE_TABS = new Set<SettingsTab>(['appearance', 'layout', 'shortcuts']);
const VAULT_RESET_TABS = new Set<SettingsTab>(['vault', 'editor', 'notesFiles', 'fileTree']);

export function SettingsModal({
  open,
  settings,
  templates,
  activeVault,
  vaults,
  multiVault,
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
  onSelectVault,
  onCreateVault,
  onRenameVault,
  onCloseVault,
  onOpenVaultFolder,
  onDeleteVault,
  onAuthChange,
  onOpenNote,
  initialTab,
}: SettingsModalProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? 'appearance');
  const [confirmReset, setConfirmReset] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('rhyolite_settings_collapsed_groups');
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        localStorage.setItem('rhyolite_settings_collapsed_groups', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (open) {
      setTab(initialTab ?? 'appearance');
      setConfirmReset(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    setConfirmReset(false);
  }, [tab]);
  const [query, setQuery] = useState('');
  const [trashCount, setTrashCount] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, dialogRef);

  useEffect(() => {
    if (!open) return;
    let active = true;
    api
      .listTrash()
      .then((res) => {
        if (active) setTrashCount(res.items.length);
      })
      .catch(() => {
        if (active) setTrashCount(null);
      });
    return () => {
      active = false;
    };
  }, [open]);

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

  const isAdmin = !authEnabled || authRole === 'admin';

  useEffect(() => {
    if (!isAdmin && (tab === 'auth' || tab === 'usersPermissions')) {
      setTab('account');
    }
  }, [isAdmin, tab]);

  const activeVaultItem = vaults.find((v) => v.active || v.name === activeVault);
  const activeVaultLabel =
    settings.vaultNickname.trim() || activeVaultItem?.nickname?.trim() || activeVault || '';

  const groups = useMemo(
    () => [
      {
        id: 'device',
        label: t('settings.groups.device'),
        subtitle: undefined as string | undefined,
        items: [
          {
            id: 'appearance' as SettingsTab,
            label: t('settings.tabs.appearance'),
            Icon: Palette,
            keywords: t('settings.searchKeywords.appearance'),
          },
          {
            id: 'layout' as SettingsTab,
            label: t('settings.tabs.layout'),
            Icon: LayoutTemplate,
            keywords: t('settings.searchKeywords.layout'),
          },
          {
            id: 'shortcuts' as SettingsTab,
            label: t('settings.tabs.shortcuts'),
            Icon: Keyboard,
            keywords: t('settings.searchKeywords.shortcuts'),
          },
        ],
      },
      {
        id: 'vault',
        label: t('settings.groups.vault'),
        subtitle: activeVaultLabel || undefined,
        items: [
          {
            id: 'vault' as SettingsTab,
            label: t('settings.tabs.vault'),
            Icon: FolderCog,
            keywords: t('settings.searchKeywords.vault'),
          },
          {
            id: 'editor' as SettingsTab,
            label: t('settings.tabs.editor'),
            Icon: PenLine,
            keywords: t('settings.searchKeywords.editor'),
          },
          {
            id: 'notesFiles' as SettingsTab,
            label: t('settings.tabs.notesFiles'),
            Icon: Files,
            keywords: t('settings.searchKeywords.notesFiles'),
          },
          {
            id: 'fileTree' as SettingsTab,
            label: t('settings.tabs.fileTree'),
            Icon: FolderTree,
            keywords: t('settings.searchKeywords.fileTree'),
          },
          {
            id: 'backup' as SettingsTab,
            label: t('settings.tabs.backup'),
            Icon: Archive,
            keywords: t('settings.searchKeywords.backup'),
          },
        ],
      },
      {
        id: 'maintenanceGroup',
        label: t('settings.groups.maintenance'),
        subtitle: undefined as string | undefined,
        items: [
          {
            id: 'trash' as SettingsTab,
            label: t('settings.tabs.trash'),
            Icon: Trash2,
            keywords: t('settings.searchKeywords.trash'),
            badge: trashCount && trashCount > 0 ? trashCount : undefined,
          },
          {
            id: 'maintenanceSpace' as SettingsTab,
            label: t('settings.tabs.maintenanceSpace'),
            Icon: HardDrive,
            keywords: t('settings.searchKeywords.maintenanceSpace'),
          },
          {
            id: 'maintenanceCleanup' as SettingsTab,
            label: t('settings.tabs.maintenanceCleanup'),
            Icon: Sparkles,
            keywords: t('settings.searchKeywords.maintenanceCleanup'),
          },
          {
            id: 'maintenanceConsistency' as SettingsTab,
            label: t('settings.tabs.maintenanceConsistency'),
            Icon: SearchCheck,
            keywords: t('settings.searchKeywords.maintenanceConsistency'),
          },
          {
            id: 'maintenanceIntegrity' as SettingsTab,
            label: t('settings.tabs.maintenanceIntegrity'),
            Icon: ShieldCheck,
            keywords: t('settings.searchKeywords.maintenanceIntegrity'),
          },
          {
            id: 'maintenanceImages' as SettingsTab,
            label: t('settings.tabs.maintenanceImages'),
            Icon: ImageDown,
            keywords: t('settings.searchKeywords.maintenanceImages'),
          },
        ],
      },
      {
        id: 'access',
        label: t('settings.groups.access'),
        subtitle: undefined as string | undefined,
        items: [
          {
            id: 'account' as SettingsTab,
            label: t('settings.tabs.account'),
            Icon: User,
            keywords: t('settings.searchKeywords.account'),
          },
          ...(isAdmin
            ? [
                {
                  id: 'auth' as SettingsTab,
                  label: t('settings.tabs.auth'),
                  Icon: Lock,
                  keywords: t('settings.searchKeywords.auth'),
                },
                {
                  id: 'usersPermissions' as SettingsTab,
                  label: t('settings.tabs.usersPermissions'),
                  Icon: Users,
                  keywords: t('settings.searchKeywords.usersPermissions'),
                },
              ]
            : []),
        ],
      },
    ],
    [t, trashCount, activeVaultLabel, isAdmin],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (item) =>
            item.label.toLowerCase().includes(normalizedQuery) ||
            item.keywords.toLowerCase().includes(normalizedQuery),
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, normalizedQuery]);

  useEffect(() => {
    if (!normalizedQuery) return;
    const flat = filteredGroups.flatMap((g) => g.items);
    if (flat.length > 0 && !flat.some((item) => item.id === tab)) {
      setTab(flat[0].id);
    }
  }, [filteredGroups, normalizedQuery, tab]);

  if (!open) return null;

  const isDeviceTab = DEVICE_TABS.has(tab);
  const resetScope: 'device' | 'vault' | null =
    tab === 'appearance' || tab === 'layout' ? 'device' : VAULT_RESET_TABS.has(tab) ? 'vault' : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('settings.title')}
        className="flex h-[min(90vh,820px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border shadow-2xl"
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
              {isDeviceTab
                ? t('settings.deviceHint')
                : readOnly
                  ? t('settings.readOnlyHint')
                  : t('settings.syncedHint')}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('settings.close')}
            onClick={onClose}
            className="rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav
            className="flex shrink-0 flex-col gap-2 overflow-x-auto border-b p-2.5 sm:w-56 sm:overflow-y-auto sm:border-b-0 sm:border-r sm:p-3"
            style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
          >
            <form
              role="search"
              autoComplete="off"
              onSubmit={(e) => e.preventDefault()}
              className="relative"
            >
              <Search
                size={12}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                id="settings-search"
                name="rhyolite-settings-filter"
                type="search"
                autoComplete="off"
                data-1p-ignore="true"
                data-lpignore="true"
                data-bwignore="true"
                data-form-type="other"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('settings.searchPlaceholder')}
                aria-label={t('settings.searchPlaceholder')}
                className="w-full rounded-lg border py-1.5 pl-7 pr-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
            </form>

            {filteredGroups.length === 0 ? (
              <div className="px-2 py-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('settings.noSearchMatches')}
              </div>
            ) : (
              <div className="flex gap-3 sm:flex-col sm:gap-4">
                {filteredGroups.map((group) => {
                  const isCollapsed = Boolean(collapsedGroups[group.id]) && !normalizedQuery;
                  return (
                  <div key={group.id} className="flex gap-1 sm:flex-col">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      aria-expanded={!isCollapsed}
                      className="hidden w-full items-center justify-between gap-2 rounded px-2 py-1 text-left transition-colors hover:bg-[var(--bg-hover)] sm:flex"
                    >
                      <span
                        className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {isCollapsed ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
                        {group.label}
                      </span>
                      {group.subtitle && (
                        <span
                          className="max-w-[100px] truncate rounded px-1.5 py-0.5 text-[10px] font-medium"
                          style={{
                            background: 'var(--bg-sidebar)',
                            color: 'var(--text-secondary)',
                          }}
                          title={group.subtitle}
                        >
                          {group.subtitle}
                        </span>
                      )}
                    </button>
                    {!isCollapsed && group.items.map(({ id, label, Icon, badge }) => {
                      const active = tab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setTab(id)}
                          className="flex shrink-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                          style={{
                            background: active ? 'var(--accent-surface)' : undefined,
                            color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                          }}
                        >
                          <span className="flex items-center gap-2">
                            <Icon size={14} />
                            <span>{label}</span>
                          </span>
                          {badge !== undefined && (
                            <span
                              className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                              style={{
                                background: active ? 'rgba(255,255,255,0.2)' : 'var(--bg-sidebar)',
                                color: active ? 'var(--accent-fg)' : 'var(--text-muted)',
                              }}
                            >
                              {badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  );
                })}
              </div>
            )}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            <div className="space-y-4 text-xs">
              {tab !== 'account' && tab !== 'vault' && (() => {
                const headerMap: Partial<
                  Record<
                    SettingsTab,
                    { Icon: typeof Palette; titleKey: string; subtitleKey: string; badge?: number }
                  >
                > = {
                  appearance: {
                    Icon: Palette,
                    titleKey: 'settings.tabs.appearance',
                    subtitleKey: 'settings.tabSubtitles.appearance',
                  },
                  layout: {
                    Icon: LayoutTemplate,
                    titleKey: 'settings.tabs.layout',
                    subtitleKey: 'settings.tabSubtitles.layout',
                  },
                  shortcuts: {
                    Icon: Keyboard,
                    titleKey: 'settings.tabs.shortcuts',
                    subtitleKey: 'settings.tabSubtitles.shortcuts',
                  },
                  editor: {
                    Icon: PenLine,
                    titleKey: 'settings.tabs.editor',
                    subtitleKey: 'settings.tabSubtitles.editor',
                  },
                  notesFiles: {
                    Icon: Files,
                    titleKey: 'settings.tabs.notesFiles',
                    subtitleKey: 'settings.tabSubtitles.notesFiles',
                  },
                  fileTree: {
                    Icon: FolderTree,
                    titleKey: 'settings.tabs.fileTree',
                    subtitleKey: 'settings.tabSubtitles.fileTree',
                  },
                  trash: {
                    Icon: Trash2,
                    titleKey: 'settings.tabs.trash',
                    subtitleKey: 'settings.tabSubtitles.trash',
                    badge: trashCount && trashCount > 0 ? trashCount : undefined,
                  },
                  backup: {
                    Icon: Archive,
                    titleKey: 'settings.tabs.backup',
                    subtitleKey: 'settings.tabSubtitles.backup',
                  },
                  maintenanceSpace: {
                    Icon: HardDrive,
                    titleKey: 'settings.tabs.maintenanceSpace',
                    subtitleKey: 'settings.tabSubtitles.maintenanceSpace',
                  },
                  maintenanceCleanup: {
                    Icon: Sparkles,
                    titleKey: 'settings.tabs.maintenanceCleanup',
                    subtitleKey: 'settings.tabSubtitles.maintenanceCleanup',
                  },
                  maintenanceConsistency: {
                    Icon: SearchCheck,
                    titleKey: 'settings.tabs.maintenanceConsistency',
                    subtitleKey: 'settings.tabSubtitles.maintenanceConsistency',
                  },
                  maintenanceIntegrity: {
                    Icon: ShieldCheck,
                    titleKey: 'settings.tabs.maintenanceIntegrity',
                    subtitleKey: 'settings.tabSubtitles.maintenanceIntegrity',
                  },
                  maintenanceImages: {
                    Icon: ImageDown,
                    titleKey: 'settings.tabs.maintenanceImages',
                    subtitleKey: 'settings.tabSubtitles.maintenanceImages',
                  },
                  auth: {
                    Icon: Lock,
                    titleKey: 'settings.tabs.auth',
                    subtitleKey: 'settings.tabSubtitles.auth',
                  },
                  usersPermissions: {
                    Icon: Users,
                    titleKey: 'settings.tabs.usersPermissions',
                    subtitleKey: 'settings.tabSubtitles.usersPermissions',
                  },
                };
                const h = headerMap[tab];
                if (!h) return null;
                return (
                  <SettingsTabHeader
                    Icon={h.Icon}
                    title={t(h.titleKey)}
                    subtitle={t(h.subtitleKey)}
                    badge={h.badge}
                  />
                );
              })()}
              {tab === 'appearance' && (
                <AppearanceTab settings={settings} onUpdate={onUpdate} />
              )}

              {tab === 'layout' && (
                <LayoutTab settings={settings} onUpdate={onUpdate} />
              )}

              {tab === 'editor' && (
                <EditorTab settings={settings} readOnly={readOnly} onUpdate={onUpdate} />
              )}

              {tab === 'vault' && (
                <VaultTab
                  settings={settings}
                  activeVault={activeVault}
                  vaults={vaults}
                  multiVault={multiVault}
                  readOnly={readOnly}
                  reindexing={reindexing}
                  onUpdate={onUpdate}
                  onReindex={onReindex}
                  onOpenBackup={() => setTab('backup')}
                  onSelectVault={onSelectVault}
                  onCreateVault={onCreateVault}
                  onRenameVault={onRenameVault}
                  onCloseVault={onCloseVault}
                  onOpenVaultFolder={onOpenVaultFolder}
                  onDeleteVault={onDeleteVault}
                />
              )}

              {tab === 'notesFiles' && (
                <NotesFilesTab
                  settings={settings}
                  templates={templates}
                  readOnly={readOnly}
                  onUpdate={onUpdate}
                />
              )}

              {tab === 'fileTree' && (
                <FileTreeTab settings={settings} readOnly={readOnly} onUpdate={onUpdate} />
              )}

              {tab === 'trash' && (
                <TrashTab
                  readOnly={readOnly}
                  onReindex={onReindex}
                  onCountChange={setTrashCount}
                />
              )}

              {tab === 'backup' && <BackupTab readOnly={readOnly} onReindex={onReindex} />}

              {(tab === 'maintenance' ||
                tab === 'maintenanceSpace' ||
                tab === 'maintenanceCleanup' ||
                tab === 'maintenanceConsistency' ||
                tab === 'maintenanceIntegrity' ||
                tab === 'maintenanceImages') && (
                <MaintenanceTab
                  readOnly={readOnly}
                  onReindex={onReindex}
                  section={
                    tab === 'maintenanceSpace'
                      ? 'space'
                      : tab === 'maintenanceCleanup'
                        ? 'cleanup'
                        : tab === 'maintenanceConsistency'
                          ? 'consistency'
                          : tab === 'maintenanceIntegrity'
                            ? 'integrity'
                            : tab === 'maintenanceImages'
                              ? 'images'
                              : 'all'
                  }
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

              {tab === 'account' && (
                <AccountTab
                  displayName={settings.displayName}
                  onDisplayNameChange={(val) => onUpdate({ displayName: val })}
                  authUser={authUser}
                  authRole={authRole}
                  authEnabled={authEnabled}
                  readOnly={readOnly}
                  onAuthChange={onAuthChange}
                />
              )}

              {tab === 'auth' && isAdmin && (
                <AuthTab
                  authEnabled={authEnabled}
                  allowRegistration={allowRegistration}
                  readOnly={readOnly}
                  onAuthChange={onAuthChange}
                />
              )}

              {tab === 'usersPermissions' && isAdmin && (
                <UsersPermissionsTab authEnabled={authEnabled} readOnly={readOnly} />
              )}

              {tab === 'shortcuts' && <ShortcutsTab />}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex shrink-0 items-center justify-between border-t px-5 py-3"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-base)' }}
        >
          <div className="flex items-center gap-2">
            {resetScope && (
              confirmReset ? (
                <>
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {resetScope === 'device'
                      ? t('settings.reset.confirmDevice')
                      : t('settings.reset.confirmVault')}
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={resetScope === 'vault' && readOnly}
                    onClick={() => {
                      onReset(resetScope);
                      setConfirmReset(false);
                    }}
                  >
                    {t('settings.reset.confirmAction')}
                  </Button>
                </>
              ) : (
                <Button
                  variant="ghost"
                  disabled={resetScope === 'vault' && readOnly}
                  onClick={() => setConfirmReset(true)}
                >
                  <RotateCcw size={12} />{' '}
                  {resetScope === 'device'
                    ? t('settings.reset.device')
                    : t('settings.reset.vault')}
                </Button>
              )
            )}
          </div>
          <Button variant="primary" onClick={onClose}>
            {t('common.save')}
          </Button>
        </div>
      </div>
    </div>
  );
}
