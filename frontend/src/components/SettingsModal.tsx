import { useEffect, useState } from 'react';
import {
  Download,
  FolderCog,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  Pencil,
  PenLine,
  RefreshCw,
  RotateCcw,
  Shield,
  Sun,
  Trash2,
  Undo2,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { AuthRole, AuthStatus, AuthUser, TrashItem } from '../types';
import {
  APP_VERSION,
  DEFAULT_SETTINGS,
  THEME_PALETTES,
  resolveTheme,
  type RhyoliteSettings,
  type ThemePreference,
} from '../utils/settings';

type SettingsTab = 'appearance' | 'editor' | 'vault' | 'security' | 'shortcuts';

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
}

const SHORTCUTS: Array<{ keys: string; desc: string }> = [
  { keys: 'Ctrl+K', desc: 'Open Quick Switcher' },
  { keys: 'Ctrl+S', desc: 'Save current note immediately' },
  { keys: 'Ctrl+B', desc: 'Wrap selection in bold (**text**)' },
  { keys: 'Ctrl+I', desc: 'Wrap selection in italic (*text*)' },
  { keys: 'Ctrl+,', desc: 'Open Settings' },
  { keys: 'Ctrl+\\', desc: 'Toggle Focus Mode (hide/show sidebars)' },
  { keys: 'Esc', desc: 'Close active modal or menu' },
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
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [secError, setSecError] = useState<string | null>(null);
  const [secNotice, setSecNotice] = useState<string | null>(null);
  const [secBusy, setSecBusy] = useState(false);

  // Toggle auth form
  const [disablePassword, setDisablePassword] = useState('');

  // Change own credentials form
  const [credCurrentPassword, setCredCurrentPassword] = useState('');
  const [credNewUsername, setCredNewUsername] = useState('');
  const [credNewPassword, setCredNewPassword] = useState('');

  // Add user form
  const [newUserName, setNewUserName] = useState('');
  const [newUserPass, setNewUserPass] = useState('');
  const [newUserRole, setNewUserRole] = useState<AuthRole>('member');
  const [newUserVaultDir, setNewUserVaultDir] = useState('');

  // Edit user inline state
  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<AuthRole>('member');
  const [editVaultDir, setEditVaultDir] = useState('');
  const [editNewPass, setEditNewPass] = useState('');

  // Trash state (Vault tab)
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [trashBusy, setTrashBusy] = useState(false);
  const [trashNotice, setTrashNotice] = useState<string | null>(null);

  const isAdmin = !authEnabled || authRole === 'admin';

  useEffect(() => {
    if (!open || tab !== 'vault') return;
    let active = true;
    api
      .listTrash()
      .then((res) => {
        if (active) setTrashItems(res.items);
      })
      .catch(() => {
        if (active) setTrashItems([]);
      });
    return () => {
      active = false;
    };
  }, [open, tab]);

  useEffect(() => {
    if (!open || tab !== 'security' || !isAdmin) return;
    let active = true;
    api
      .listUsers()
      .then((res) => {
        if (active) setUsers(res.users);
      })
      .catch(() => {
        if (active) setUsers([]);
      });
    return () => {
      active = false;
    };
  }, [open, tab, isAdmin, authEnabled]);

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
    { id: 'appearance', label: 'Appearance', Icon: Palette },
    { id: 'editor', label: 'Editor', Icon: PenLine },
    { id: 'vault', label: 'Vault', Icon: FolderCog },
    { id: 'security', label: 'Security', Icon: Shield },
    { id: 'shortcuts', label: 'Shortcuts', Icon: Keyboard },
  ];

  const handleToggleRegistration = async (nextAllowed: boolean) => {
    setSecError(null);
    setSecNotice(null);
    setSecBusy(true);
    try {
      const status = await api.updateAuthSettings({ allow_registration: nextAllowed });
      onAuthChange(status);
      setSecNotice(
        nextAllowed
          ? 'Public registration is now allowed on the sign-in screen.'
          : 'New user registration is now blocked.',
      );
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Failed to update registration setting.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleToggleAuth = async (nextEnabled: boolean) => {
    setSecError(null);
    setSecNotice(null);
    if (!nextEnabled && !disablePassword) {
      setSecError('Enter your current password to turn authentication off.');
      return;
    }
    setSecBusy(true);
    try {
      const status = await api.updateAuthSettings({
        enabled: nextEnabled,
        current_password: nextEnabled ? undefined : disablePassword,
      });
      setDisablePassword('');
      onAuthChange(status);
      setSecNotice(
        nextEnabled
          ? 'Authentication enabled. Sign in is now required.'
          : 'Authentication turned off. You can turn it back on anytime here.',
      );
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Failed to update authentication.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleChangeCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecError(null);
    setSecNotice(null);
    if (!credCurrentPassword) {
      setSecError('Enter your current password.');
      return;
    }
    if (!credNewUsername.trim() && !credNewPassword) {
      setSecError('Enter a new username or password.');
      return;
    }
    setSecBusy(true);
    try {
      const status = await api.updateAuthSettings({
        current_password: credCurrentPassword,
        new_username: credNewUsername.trim() || undefined,
        new_password: credNewPassword || undefined,
      });
      setCredCurrentPassword('');
      setCredNewUsername('');
      setCredNewPassword('');
      onAuthChange(status);
      setSecNotice('Account credentials updated.');
      if (isAdmin) {
        const res = await api.listUsers();
        setUsers(res.users);
      }
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Failed to update credentials.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecError(null);
    setSecNotice(null);
    if (!newUserName.trim() || newUserPass.length < 6) {
      setSecError('Enter a username and a password of at least 6 characters.');
      return;
    }
    setSecBusy(true);
    try {
      const res = await api.createUser(
        newUserName.trim(),
        newUserPass,
        newUserRole,
        newUserVaultDir.trim() || undefined,
      );
      setUsers(res.users);
      setNewUserName('');
      setNewUserPass('');
      setNewUserRole('member');
      setNewUserVaultDir('');
      setSecNotice('User added.');
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Failed to add user.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleDeleteUser = async (username: string) => {
    setSecError(null);
    setSecNotice(null);
    setSecBusy(true);
    try {
      const res = await api.deleteUser(username);
      setUsers(res.users);
      setSecNotice(`Removed ${username}.`);
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Failed to remove user.');
    } finally {
      setSecBusy(false);
    }
  };

  const startEditUser = (u: AuthUser) => {
    setEditingUser(u.username);
    setEditRole(u.role);
    setEditVaultDir(u.vault_dir ?? '');
    setEditNewPass('');
    setSecError(null);
    setSecNotice(null);
  };

  const handleSaveEditUser = async (username: string) => {
    setSecError(null);
    setSecNotice(null);
    setSecBusy(true);
    try {
      const res = await api.updateUser(username, {
        role: editRole,
        vault_dir: editVaultDir.trim(),
        new_password: editNewPass || undefined,
      });
      setUsers(res.users);
      setEditingUser(null);
      setEditNewPass('');
      setSecNotice(`Updated ${username}.`);
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Failed to update user.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleRestoreTrash = async (name: string) => {
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      const res = await api.restoreTrash(name);
      setTrashItems((items) => items.filter((it) => it.name !== name));
      setTrashNotice(`Restored ${res.restored}`);
      onReindex();
    } catch {
      setTrashNotice('Failed to restore item.');
    } finally {
      setTrashBusy(false);
    }
  };

  const handleEmptyTrash = async () => {
    setTrashBusy(true);
    setTrashNotice(null);
    try {
      await api.emptyTrash();
      setTrashItems([]);
      setTrashNotice('Trash emptied.');
    } catch {
      setTrashNotice('Failed to empty trash.');
    } finally {
      setTrashBusy(false);
    }
  };

  const themeOptions: Array<{ value: ThemePreference; label: string; Icon: typeof Sun }> = [
    { value: 'dark', label: 'Dark', Icon: Moon },
    { value: 'light', label: 'Light', Icon: Sun },
    { value: 'system', label: 'System', Icon: Monitor },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="flex h-[520px] max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex h-14 shrink-0 items-center justify-between border-b px-5"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 className="text-base font-semibold tracking-tight">Settings</h2>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {readOnly
                ? 'Read-only vault: changes apply in this browser only.'
                : 'Synced to .rhyolite/settings.json inside your vault.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Category rail */}
          <nav
            className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 sm:w-44 sm:flex-col sm:border-b-0 sm:border-r sm:p-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {tabs.map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors"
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

          {/* Content pane */}
          <div className="min-h-0 flex-1 overflow-y-auto p-5 text-xs">
            {tab === 'appearance' && (
              <div className="space-y-6">
                <div>
                  <label
                    htmlFor="settings-display-name"
                    className="mb-1.5 block font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Display name
                  </label>
                  <input
                    id="settings-display-name"
                    type="text"
                    maxLength={48}
                    value={settings.displayName}
                    onChange={(e) => onUpdate({ displayName: e.target.value })}
                    placeholder={authUser ?? 'Local Vault'}
                    className="w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      background: 'var(--bg-base)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Optional nickname shown in the sidebar footer. Leaves login username unchanged.
                  </p>
                </div>

                <div>
                  <div className="mb-2 font-medium" style={{ color: 'var(--text-primary)' }}>
                    Theme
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
                    Color Palette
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
                    Editor Font Size
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      [13.5, 'Compact'],
                      [14.5, 'Default'],
                      [16, 'Large'],
                      [17.5, 'XL'],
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
                    Column Width
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      ['780px', 'Readable'],
                      ['1020px', 'Wide'],
                      ['100%', 'Full'],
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
              </div>
            )}

            {tab === 'editor' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Default view mode
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Opening mode when you launch Rhyolite
                    </div>
                  </div>
                  <select
                    value={settings.defaultViewMode}
                    onChange={(e) =>
                      onUpdate({
                        defaultViewMode: e.target.value as RhyoliteSettings['defaultViewMode'],
                      })
                    }
                    className="rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                    style={{
                      background: 'var(--bg-base)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="edit">Edit</option>
                    <option value="split">Split</option>
                    <option value="preview">Preview</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Auto-save delay
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Debounce delay before saving edits to disk
                    </div>
                  </div>
                  <select
                    value={settings.autoSaveMs}
                    onChange={(e) => onUpdate({ autoSaveMs: Number(e.target.value) })}
                    className="rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                    style={{
                      background: 'var(--bg-base)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={0}>Manual only (Ctrl+S)</option>
                    <option value={400}>Fast (0.4s)</option>
                    <option value={650}>Normal (0.65s)</option>
                    <option value={1500}>Slow (1.5s)</option>
                  </select>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-4">
                  <div>
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Live Preview
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Hide Markdown syntax on inactive lines in the editor
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.livePreview}
                    onChange={(e) => onUpdate({ livePreview: e.target.checked })}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-4">
                  <div>
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Spellcheck
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Enable browser spellcheck inside the Markdown editor
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.spellcheck}
                    onChange={(e) => onUpdate({ spellcheck: e.target.checked })}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                </label>
              </div>
            )}

            {tab === 'vault' && (
              <div className="space-y-5">
                <div>
                  <label
                    htmlFor="settings-daily-folder"
                    className="mb-1.5 block font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Daily notes folder
                  </label>
                  <input
                    id="settings-daily-folder"
                    type="text"
                    value={settings.dailyFolder}
                    onChange={(e) => onUpdate({ dailyFolder: e.target.value })}
                    placeholder={DEFAULT_SETTINGS.dailyFolder}
                    className="w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      background: 'var(--bg-base)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div>
                  <label
                    htmlFor="settings-attachments-folder"
                    className="mb-1.5 block font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Attachments folder
                  </label>
                  <input
                    id="settings-attachments-folder"
                    type="text"
                    value={settings.attachmentsFolder}
                    onChange={(e) => onUpdate({ attachmentsFolder: e.target.value })}
                    placeholder={DEFAULT_SETTINGS.attachmentsFolder}
                    className="w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      background: 'var(--bg-base)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div
                  className="flex items-center justify-between rounded-lg border p-3"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border)',
                  }}
                >
                  <div>
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Vault index
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {noteCount} notes indexed
                      {authUser ? ` · Signed in as ${authUser}` : ''}
                      {readOnly ? ' · Read-only' : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onReindex}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <RefreshCw size={12} className={reindexing ? 'animate-spin' : ''} />
                    Reindex
                  </button>
                </div>

                {/* Export vault backup */}
                <div
                  className="flex items-center justify-between rounded-lg border p-3"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border)',
                  }}
                >
                  <div>
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Export backup
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Download all notes and attachments in this vault as a `.zip` file.
                    </div>
                  </div>
                  <a
                    href="/api/vaults/export"
                    download
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Download size={12} />
                    Export .zip
                  </a>
                </div>

                {/* Trash */}
                <div
                  className="space-y-2.5 rounded-lg border p-3"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        Trash ({trashItems.length})
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Deleted notes and folders are kept in <code>.trash/</code> so you can restore them.
                      </div>
                    </div>
                    {!readOnly && trashItems.length > 0 && (
                      <button
                        type="button"
                        disabled={trashBusy}
                        onClick={() => void handleEmptyTrash()}
                        className="shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                        style={{ borderColor: 'var(--border)', color: 'var(--danger)' }}
                      >
                        Empty trash
                      </button>
                    )}
                  </div>
                  {trashNotice && (
                    <div className="text-[11px]" style={{ color: 'var(--accent)' }}>
                      {trashNotice}
                    </div>
                  )}
                  {trashItems.length === 0 ? (
                    <div className="py-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Trash is empty.
                    </div>
                  ) : (
                    <div className="max-h-40 divide-y overflow-y-auto" style={{ borderColor: 'var(--border-subtle)' }}>
                      {trashItems.map((item) => (
                        <div key={item.name} className="flex items-center justify-between gap-2 py-1.5">
                          <span className="min-w-0 truncate" style={{ color: 'var(--text-secondary)' }}>
                            {item.display_path}
                          </span>
                          {!readOnly && (
                            <button
                              type="button"
                              aria-label={`Restore ${item.display_path}`}
                              disabled={trashBusy}
                              onClick={() => void handleRestoreTrash(item.name)}
                              className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                              style={{ color: 'var(--accent)' }}
                            >
                              <Undo2 size={11} /> Restore
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'security' && (
              <div className="space-y-5">
                {secError && (
                  <div
                    className="rounded-lg border px-3 py-2 text-[11px]"
                    style={{
                      background: 'rgba(244, 63, 94, 0.1)',
                      borderColor: 'rgba(244, 63, 94, 0.3)',
                      color: 'var(--danger)',
                    }}
                  >
                    {secError}
                  </div>
                )}
                {secNotice && (
                  <div
                    className="rounded-lg border px-3 py-2 text-[11px]"
                    style={{
                      background: 'rgba(16, 185, 129, 0.1)',
                      borderColor: 'rgba(16, 185, 129, 0.3)',
                      color: 'var(--success)',
                    }}
                  >
                    {secNotice}
                  </div>
                )}

                {isAdmin && (
                  <div
                    className="space-y-3 rounded-lg border p-3.5"
                    style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          Require sign-in
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {authEnabled
                            ? 'Vault access requires signing in with an account.'
                            : 'Authentication is disabled. Anyone with network access can open this vault.'}
                        </div>
                      </div>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                        style={{
                          background: authEnabled ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-elevated)',
                          color: authEnabled ? 'var(--success)' : 'var(--text-muted)',
                        }}
                      >
                        {authEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>

                    {authEnabled ? (
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="password"
                          autoComplete="current-password"
                          disabled={readOnly || secBusy}
                          value={disablePassword}
                          onChange={(e) => setDisablePassword(e.target.value)}
                          placeholder="Confirm current password to turn off"
                          className="min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                          style={{
                            background: 'var(--bg-sidebar)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        />
                        <button
                          type="button"
                          disabled={readOnly || secBusy}
                          onClick={() => void handleToggleAuth(false)}
                          className="shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                          style={{ borderColor: 'var(--border)', color: 'var(--danger)' }}
                        >
                          Turn off login
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={readOnly || secBusy}
                        onClick={() => void handleToggleAuth(true)}
                        className="rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                        style={{ background: 'var(--accent)' }}
                      >
                        Turn on login
                      </button>
                    )}
                  </div>
                )}

                {isAdmin && (
                  <div
                    className="flex items-center justify-between gap-3 rounded-lg border p-3.5"
                    style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
                  >
                    <div>
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        Allow new user registration
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {allowRegistration
                          ? 'Visitors can register a member account with their own vault folder.'
                          : 'Only admins can create new accounts.'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={readOnly || secBusy}
                      onClick={() => void handleToggleRegistration(!allowRegistration)}
                      className="shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                      style={{
                        borderColor: 'var(--border)',
                        color: allowRegistration ? 'var(--danger)' : 'var(--accent)',
                      }}
                    >
                      {allowRegistration ? 'Block registration' : 'Allow registration'}
                    </button>
                  </div>
                )}

                {authEnabled && authUser && (
                  <form
                    onSubmit={(e) => void handleChangeCredentials(e)}
                    className="space-y-3 rounded-lg border p-3.5"
                    style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
                  >
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Update my account ({authUser})
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        disabled={readOnly || secBusy}
                        value={credNewUsername}
                        onChange={(e) => setCredNewUsername(e.target.value)}
                        placeholder="New username (optional)"
                        className="rounded-lg border px-3 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <input
                        type="password"
                        autoComplete="new-password"
                        disabled={readOnly || secBusy}
                        value={credNewPassword}
                        onChange={(e) => setCredNewPassword(e.target.value)}
                        placeholder="New password (optional)"
                        className="rounded-lg border px-3 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="password"
                        autoComplete="current-password"
                        disabled={readOnly || secBusy}
                        value={credCurrentPassword}
                        onChange={(e) => setCredCurrentPassword(e.target.value)}
                        placeholder="Current password (required)"
                        className="min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="submit"
                        disabled={readOnly || secBusy}
                        className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                        style={{ background: 'var(--accent)' }}
                      >
                        Save changes
                      </button>
                    </div>
                  </form>
                )}

                {isAdmin && (
                  <div
                    className="space-y-3 rounded-lg border p-3.5"
                    style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
                  >
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Users & vault directories
                    </div>
                    <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                      {users.map((u) => (
                        <div key={u.username} className="py-2">
                          <div className="flex items-center justify-between">
                            <div className="flex flex-wrap items-center gap-2">
                              <span style={{ color: 'var(--text-primary)' }}>{u.username}</span>
                              <span
                                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium uppercase"
                                style={{
                                  background:
                                    u.role === 'admin' ? 'var(--accent-surface)' : 'var(--bg-elevated)',
                                  color: u.role === 'admin' ? 'var(--accent-fg)' : 'var(--text-muted)',
                                }}
                              >
                                {u.role}
                              </span>
                              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                {u.vault_dir ? `/${u.vault_dir}` : '/ (root)'}
                              </span>
                            </div>
                            {!readOnly && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label={`Edit ${u.username}`}
                                  disabled={secBusy}
                                  onClick={() =>
                                    editingUser === u.username
                                      ? setEditingUser(null)
                                      : startEditUser(u)
                                  }
                                  className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove ${u.username}`}
                                  disabled={secBusy}
                                  onClick={() => void handleDeleteUser(u.username)}
                                  className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            )}
                          </div>
                          {editingUser === u.username && (
                            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                              <input
                                type="text"
                                disabled={secBusy}
                                value={editVaultDir}
                                onChange={(e) => setEditVaultDir(e.target.value)}
                                placeholder="Subfolder (blank = root)"
                                className="min-w-0 rounded-lg border px-2.5 py-1 text-[11px] outline-none focus:border-[var(--accent)]"
                                style={{
                                  background: 'var(--bg-sidebar)',
                                  borderColor: 'var(--border)',
                                  color: 'var(--text-primary)',
                                }}
                              />
                              <input
                                type="password"
                                autoComplete="new-password"
                                disabled={secBusy}
                                value={editNewPass}
                                onChange={(e) => setEditNewPass(e.target.value)}
                                placeholder="Reset password (optional)"
                                className="min-w-0 rounded-lg border px-2.5 py-1 text-[11px] outline-none focus:border-[var(--accent)]"
                                style={{
                                  background: 'var(--bg-sidebar)',
                                  borderColor: 'var(--border)',
                                  color: 'var(--text-primary)',
                                }}
                              />
                              <select
                                value={editRole}
                                onChange={(e) => setEditRole(e.target.value as AuthRole)}
                                className="rounded-lg border px-2 py-1 text-[11px] outline-none"
                                style={{
                                  background: 'var(--bg-sidebar)',
                                  borderColor: 'var(--border)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                <option value="member">Member</option>
                                <option value="admin">Admin</option>
                              </select>
                              <button
                                type="button"
                                disabled={secBusy}
                                onClick={() => void handleSaveEditUser(u.username)}
                                className="rounded-lg px-2.5 py-1 text-[11px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                                style={{ background: 'var(--accent)' }}
                              >
                                Save
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {!readOnly && (
                      <form onSubmit={(e) => void handleAddUser(e)} className="space-y-2 pt-1">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            disabled={secBusy}
                            value={newUserName}
                            onChange={(e) => setNewUserName(e.target.value)}
                            placeholder="Username"
                            className="min-w-0 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                            style={{
                              background: 'var(--bg-sidebar)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <input
                            type="password"
                            autoComplete="new-password"
                            disabled={secBusy}
                            value={newUserPass}
                            onChange={(e) => setNewUserPass(e.target.value)}
                            placeholder="Password (6+ chars)"
                            className="min-w-0 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                            style={{
                              background: 'var(--bg-sidebar)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </div>
                        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                          <input
                            type="text"
                            disabled={secBusy}
                            value={newUserVaultDir}
                            onChange={(e) => setNewUserVaultDir(e.target.value)}
                            placeholder="Vault subfolder (default: username)"
                            className="min-w-0 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                            style={{
                              background: 'var(--bg-sidebar)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <select
                            value={newUserRole}
                            onChange={(e) => setNewUserRole(e.target.value as AuthRole)}
                            className="rounded-lg border px-2 py-1.5 text-xs outline-none"
                            style={{
                              background: 'var(--bg-sidebar)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <option value="member">Member</option>
                            <option value="admin">Admin</option>
                          </select>
                          <button
                            type="submit"
                            disabled={secBusy}
                            className="inline-flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                            style={{ background: 'var(--accent)' }}
                          >
                            <UserPlus size={12} /> Add
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>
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
                    <span style={{ color: 'var(--text-secondary)' }}>{s.desc}</span>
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

        {/* Footer */}
        <div
          className="flex shrink-0 items-center justify-between border-t px-5 py-3"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <RotateCcw size={12} /> Reset defaults
            </button>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Rhyolite v{APP_VERSION}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
            style={{ background: 'var(--accent)' }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
