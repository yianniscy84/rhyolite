import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, Trash2, UserPlus } from 'lucide-react';
import { api } from '../../api';
import type { AuthRole, AuthStatus, AuthUser } from '../../types';

interface SecurityTabProps {
  authUser: string | null;
  authRole: AuthRole | null;
  authEnabled: boolean;
  allowRegistration: boolean;
  readOnly: boolean;
  onAuthChange: (status: AuthStatus) => void;
}

export function SecurityTab({
  authUser,
  authRole,
  authEnabled,
  allowRegistration,
  readOnly,
  onAuthChange,
}: SecurityTabProps) {
  const { t } = useTranslation();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [secError, setSecError] = useState<string | null>(null);
  const [secNotice, setSecNotice] = useState<string | null>(null);
  const [secBusy, setSecBusy] = useState(false);

  const [disablePassword, setDisablePassword] = useState('');

  const [credCurrentPassword, setCredCurrentPassword] = useState('');
  const [credNewUsername, setCredNewUsername] = useState('');
  const [credNewPassword, setCredNewPassword] = useState('');

  const [newUserName, setNewUserName] = useState('');
  const [newUserPass, setNewUserPass] = useState('');
  const [newUserRole, setNewUserRole] = useState<AuthRole>('member');
  const [newUserVaultDir, setNewUserVaultDir] = useState('');

  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<AuthRole>('member');
  const [editVaultDir, setEditVaultDir] = useState('');
  const [editNewPass, setEditNewPass] = useState('');

  const isAdmin = !authEnabled || authRole === 'admin';

  useEffect(() => {
    if (!isAdmin) return;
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
  }, [isAdmin, authEnabled]);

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

  return (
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
                {t('security.requireSignIn')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {authEnabled ? t('security.requireSignInOnHint') : t('security.requireSignInOffHint')}
              </div>
            </div>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-medium"
              style={{
                background: authEnabled ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-elevated)',
                color: authEnabled ? 'var(--success)' : 'var(--text-muted)',
              }}
            >
              {authEnabled ? t('security.enabled') : t('security.disabled')}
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
                placeholder={t('security.confirmPasswordOff')}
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
                {t('security.turnOffLogin')}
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
              {t('security.turnOnLogin')}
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
              {t('security.allowRegistration')}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {allowRegistration ? t('security.allowRegistrationOnHint') : t('security.allowRegistrationOffHint')}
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
            {allowRegistration ? t('security.blockRegistration') : t('security.allowRegistrationAction')}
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
            {t('security.updateMyAccount', { username: authUser })}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              disabled={readOnly || secBusy}
              value={credNewUsername}
              onChange={(e) => setCredNewUsername(e.target.value)}
              placeholder={t('security.newUsername')}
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
              placeholder={t('security.newPassword')}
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
              placeholder={t('security.currentPasswordRequired')}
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
              {t('security.saveChanges')}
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
            {t('security.usersTitle')}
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
                        background: u.role === 'admin' ? 'var(--accent-surface)' : 'var(--bg-elevated)',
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
                          editingUser === u.username ? setEditingUser(null) : startEditUser(u)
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
                      placeholder={t('security.subfolderPlaceholder')}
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
                      placeholder={t('security.resetPasswordPlaceholder')}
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
                  placeholder={t('security.passwordShortPlaceholder')}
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
                  placeholder={t('security.vaultSubfolderPlaceholder')}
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
  );
}
