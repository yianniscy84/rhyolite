import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, Trash2 } from 'lucide-react';
import { api } from '../../api';
import type {
  AuthRole,
  AuthStatus,
  AuthUser,
  VaultAccessLevel,
  VaultAccessRule,
  VaultPermissionsResponse,
} from '../../types';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Input } from '../ui/input';
import { Select } from '../ui/select';

interface SecurityTabProps {
  displayName: string;
  onDisplayNameChange: (value: string) => void;
  authUser: string | null;
  authRole: AuthRole | null;
  authEnabled: boolean;
  allowRegistration: boolean;
  readOnly: boolean;
  onAuthChange: (status: AuthStatus) => void;
}

export function SecurityTab({
  displayName,
  onDisplayNameChange,
  authUser,
  authRole,
  authEnabled,
  allowRegistration,
  readOnly,
  onAuthChange,
}: SecurityTabProps) {
  const { t } = useTranslation();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [vaultPerms, setVaultPerms] = useState<VaultPermissionsResponse | null>(null);
  const [secError, setSecError] = useState<string | null>(null);
  const [secNotice, setSecNotice] = useState<string | null>(null);
  const [secBusy, setSecBusy] = useState(false);

  const [disablePassword, setDisablePassword] = useState('');

  const [credCurrentPassword, setCredCurrentPassword] = useState('');
  const [credNewUsername, setCredNewUsername] = useState('');
  const [credNewPassword, setCredNewPassword] = useState('');

  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<AuthRole>('member');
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
    api
      .getVaultPermissions()
      .then((res) => {
        if (active) setVaultPerms(res);
      })
      .catch(() => {
        if (active) setVaultPerms(null);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, authEnabled]);

  const refreshVaultPermissions = async () => {
    try {
      const res = await api.getVaultPermissions();
      setVaultPerms(res);
    } catch {
      setVaultPerms(null);
    }
  };

  const handleToggleRegistration = async (nextAllowed: boolean) => {
    setSecError(null);
    setSecNotice(null);
    setSecBusy(true);
    try {
      const status = await api.updateAuthSettings({ allow_registration: nextAllowed });
      onAuthChange(status);
      setSecNotice(
        nextAllowed
          ? t('security.registrationAllowedNotice')
          : t('security.registrationBlockedNotice'),
      );
    } catch (err) {
      setSecError(err instanceof Error ? err.message : t('security.registrationUpdateFailed'));
    } finally {
      setSecBusy(false);
    }
  };

  const handleToggleAuth = async (nextEnabled: boolean) => {
    setSecError(null);
    setSecNotice(null);
    if (!nextEnabled && !disablePassword) {
      setSecError(t('security.enterCurrentPasswordToDisable'));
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
          ? t('security.authEnabledNotice')
          : t('security.authDisabledNotice'),
      );
    } catch (err) {
      setSecError(err instanceof Error ? err.message : t('security.authUpdateFailed'));
    } finally {
      setSecBusy(false);
    }
  };

  const handleChangeCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecError(null);
    setSecNotice(null);
    if (!credCurrentPassword) {
      setSecError(t('security.enterCurrentPassword'));
      return;
    }
    if (!credNewUsername.trim() && !credNewPassword) {
      setSecError(t('security.enterNewCredentials'));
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
      setSecNotice(t('security.credentialsUpdated'));
      if (isAdmin) {
        const res = await api.listUsers();
        setUsers(res.users);
        await refreshVaultPermissions();
      }
    } catch (err) {
      setSecError(err instanceof Error ? err.message : t('security.credentialsUpdateFailed'));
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
      await refreshVaultPermissions();
      setSecNotice(t('security.userRemoved', { username }));
    } catch (err) {
      setSecError(err instanceof Error ? err.message : t('security.userRemoveFailed'));
    } finally {
      setSecBusy(false);
    }
  };

  const startEditUser = (u: AuthUser) => {
    setEditingUser(u.username);
    setEditRole(u.role);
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
        new_password: editNewPass || undefined,
      });
      setUsers(res.users);
      setEditingUser(null);
      setEditNewPass('');
      await refreshVaultPermissions();
      setSecNotice(t('security.userUpdated', { username }));
    } catch (err) {
      setSecError(err instanceof Error ? err.message : t('security.userUpdateFailed'));
    } finally {
      setSecBusy(false);
    }
  };

  const handleSaveVaultRule = async (vaultName: string, rule: VaultAccessRule) => {
    setSecError(null);
    setSecNotice(null);
    setSecBusy(true);
    try {
      const updated = await api.updateVaultPermissions(vaultName, rule);
      setVaultPerms(updated);
      setSecNotice(t('security.vaultPermissionsUpdated', { vault: vaultName }));
    } catch (err) {
      setSecError(err instanceof Error ? err.message : t('security.vaultPermissionsUpdateFailed'));
    } finally {
      setSecBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div
        className="rounded-lg border p-3.5"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <Field
          htmlFor="settings-display-name"
          label={t('settings.appearance.displayName')}
          hint={t('settings.appearance.displayNameHint')}
        >
          <Input
            id="settings-display-name"
            type="text"
            maxLength={48}
            disabled={readOnly}
            value={displayName}
            onChange={(e) => onDisplayNameChange(e.target.value)}
            placeholder={authUser ?? t('security.localVaultPlaceholder')}
          />
        </Field>
      </div>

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
              <Input
                surface="sidebar"
                type="password"
                autoComplete="current-password"
                disabled={readOnly || secBusy}
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                placeholder={t('security.confirmPasswordOff')}
                className="min-w-0 flex-1"
              />
              <Button
                variant="danger"
                disabled={readOnly || secBusy}
                onClick={() => void handleToggleAuth(false)}
                className="shrink-0"
              >
                {t('security.turnOffLogin')}
              </Button>
            </div>
          ) : (
            <Button
              variant="primary"
              disabled={readOnly || secBusy}
              onClick={() => void handleToggleAuth(true)}
            >
              {t('security.turnOnLogin')}
            </Button>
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
          <Button
            variant={allowRegistration ? 'danger' : 'secondary'}
            disabled={readOnly || secBusy}
            onClick={() => void handleToggleRegistration(!allowRegistration)}
            className="shrink-0"
            style={!allowRegistration ? { color: 'var(--accent)' } : undefined}
          >
            {allowRegistration ? t('security.blockRegistration') : t('security.allowRegistrationAction')}
          </Button>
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
            <Input
              surface="sidebar"
              type="text"
              disabled={readOnly || secBusy}
              value={credNewUsername}
              onChange={(e) => setCredNewUsername(e.target.value)}
              placeholder={t('security.newUsername')}
            />
            <Input
              surface="sidebar"
              type="password"
              autoComplete="new-password"
              disabled={readOnly || secBusy}
              value={credNewPassword}
              onChange={(e) => setCredNewPassword(e.target.value)}
              placeholder={t('security.newPassword')}
            />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              surface="sidebar"
              type="password"
              autoComplete="current-password"
              disabled={readOnly || secBusy}
              value={credCurrentPassword}
              onChange={(e) => setCredCurrentPassword(e.target.value)}
              placeholder={t('security.currentPasswordRequired')}
              className="min-w-0 flex-1"
            />
            <Button
              type="submit"
              variant="primary"
              disabled={readOnly || secBusy}
              className="shrink-0"
            >
              {t('security.saveChanges')}
            </Button>
          </div>
        </form>
      )}

      {isAdmin && (
        <section
          className="space-y-3 rounded-lg border p-3.5"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {t('security.usersTitle')}
            </div>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums"
              style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
            >
              {users.length}
            </span>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]" style={{ borderColor: 'var(--border-subtle)' }}>
            {users.map((u) => {
              const isEditing = editingUser === u.username;
              return (
                <div key={u.username} className="py-2.5 first:pt-1 last:pb-0">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="truncate font-medium"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {u.username}
                      </span>
                      <span
                        className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium uppercase"
                        style={{
                          background:
                            u.role === 'admin' ? 'var(--accent-surface)' : 'var(--bg-elevated)',
                          color: u.role === 'admin' ? 'var(--accent-fg)' : 'var(--text-muted)',
                        }}
                      >
                        {u.role}
                      </span>
                    </div>
                    {!readOnly && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={t('security.editUserAria', { username: u.username })}
                          aria-expanded={isEditing}
                          disabled={secBusy}
                          onClick={() => (isEditing ? setEditingUser(null) : startEditUser(u))}
                          className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                          style={{
                            background: isEditing ? 'var(--accent-surface)' : undefined,
                            color: isEditing ? 'var(--accent-fg)' : 'var(--text-muted)',
                          }}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          aria-label={t('security.removeUserAria', { username: u.username })}
                          disabled={secBusy}
                          onClick={() => void handleDeleteUser(u.username)}
                          className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditing && (
                    <div
                      className="mt-2.5 space-y-3 rounded-lg border p-3"
                      style={{
                        background: 'var(--bg-sidebar)',
                        borderColor: 'var(--border)',
                      }}
                    >
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field
                          htmlFor={`edit-role-${u.username}`}
                          label={t('security.roleLabel')}
                        >
                          <Select
                            id={`edit-role-${u.username}`}
                            surface="base"
                            disabled={secBusy}
                            value={editRole}
                            onChange={(e) => setEditRole(e.target.value as AuthRole)}
                          >
                            <option value="member">{t('security.member')}</option>
                            <option value="admin">{t('security.admin')}</option>
                          </Select>
                        </Field>
                        <Field
                          htmlFor={`edit-pass-${u.username}`}
                          label={t('security.resetPasswordLabel')}
                        >
                          <Input
                            id={`edit-pass-${u.username}`}
                            surface="base"
                            type="password"
                            autoComplete="new-password"
                            disabled={secBusy}
                            value={editNewPass}
                            onChange={(e) => setEditNewPass(e.target.value)}
                            placeholder={t('security.resetPasswordKeepHint')}
                          />
                        </Field>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={secBusy}
                          onClick={() => setEditingUser(null)}
                        >
                          {t('security.cancel')}
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={secBusy}
                          onClick={() => void handleSaveEditUser(u.username)}
                        >
                          {t('security.save')}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {isAdmin && vaultPerms && (vaultPerms.multi_vault || vaultPerms.vaults.length > 0) && (
        <section
          className="space-y-3 rounded-lg border p-3.5"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
        >
          <div>
            <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {t('security.vaultPermissionsTitle')}
            </div>
            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('security.vaultPermissionsHint')}
            </p>
          </div>

          {vaultPerms.vaults.length === 0 ? (
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('security.vaultPermissionsNoVaults')}
            </p>
          ) : (
            <div className="space-y-3">
              {vaultPerms.vaults.map((vaultName) => {
                const rule: VaultAccessRule = vaultPerms.rules[vaultName] ?? {
                  default: 'none',
                  users: {},
                };
                return (
                  <div
                    key={vaultName}
                    className="space-y-2.5 rounded-lg border p-3"
                    style={{
                      background: 'var(--bg-sidebar)',
                      borderColor: 'var(--border)',
                    }}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <span
                        className="truncate font-medium"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {vaultName}
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <label
                          htmlFor={`vault-default-${vaultName}`}
                          className="shrink-0 whitespace-nowrap text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {t('security.vaultPermissionsDefault')}
                        </label>
                        <Select
                          id={`vault-default-${vaultName}`}
                          aria-label={t('security.vaultDefaultAccessAria', { vault: vaultName })}
                          surface="base"
                          disabled={readOnly || secBusy}
                          value={rule.default}
                          className="w-auto min-w-[136px] shrink-0"
                          onChange={(e) => {
                            const nextRule: VaultAccessRule = {
                              default: e.target.value as VaultAccessLevel,
                              users: { ...rule.users },
                            };
                            void handleSaveVaultRule(vaultName, nextRule);
                          }}
                        >
                          <option value="none">{t('security.vaultAccessNone')}</option>
                          <option value="read">{t('security.vaultAccessRead')}</option>
                          <option value="write">{t('security.vaultAccessWrite')}</option>
                        </Select>
                      </div>
                    </div>

                    {vaultPerms.users.length === 0 ? (
                      <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {t('security.vaultPermissionsEmpty')}
                      </p>
                    ) : (
                      <div
                        className="divide-y divide-[var(--border-subtle)] rounded-md border"
                        style={{
                          background: 'var(--bg-base)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {vaultPerms.users.map((member) => {
                          const explicit = rule.users[member.username] ?? '';
                          return (
                            <div
                              key={member.username}
                              className="flex items-center justify-between gap-3 px-2.5 py-1.5"
                            >
                              <span
                                className="truncate text-[11px]"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {member.username}
                              </span>
                              <div className="w-36 shrink-0">
                                <Select
                                  aria-label={t('security.vaultMemberAccessAria', { vault: vaultName, username: member.username })}
                                  surface="sidebar"
                                  disabled={readOnly || secBusy}
                                  value={explicit}
                                  onChange={(e) => {
                                    const nextUsers = { ...rule.users };
                                    if (!e.target.value) {
                                      delete nextUsers[member.username];
                                    } else {
                                      nextUsers[member.username] = e.target
                                        .value as VaultAccessLevel;
                                    }
                                    void handleSaveVaultRule(vaultName, {
                                      default: rule.default,
                                      users: nextUsers,
                                    });
                                  }}
                                >
                                  <option value="">{t('security.vaultAccessUseDefault')}</option>
                                  <option value="none">{t('security.vaultAccessNone')}</option>
                                  <option value="read">{t('security.vaultAccessRead')}</option>
                                  <option value="write">{t('security.vaultAccessWrite')}</option>
                                </Select>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
