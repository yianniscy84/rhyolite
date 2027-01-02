import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, ShieldCheck, Trash2, Users } from 'lucide-react';
import { api } from '../../api';
import type {
  AuthRole,
  AuthUser,
  VaultAccessLevel,
  VaultAccessRule,
  VaultPermissionsResponse,
} from '../../types';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Input } from '../ui/input';
import { Select } from '../ui/select';
import { SettingsNotice } from './SettingsNotice';
import { SettingsSection } from './SettingsSection';

interface UsersPermissionsTabProps {
  authEnabled: boolean;
  readOnly: boolean;
}

export function UsersPermissionsTab({ authEnabled, readOnly }: UsersPermissionsTabProps) {
  const { t } = useTranslation();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [vaultPerms, setVaultPerms] = useState<VaultPermissionsResponse | null>(null);
  const [secError, setSecError] = useState<string | null>(null);
  const [secNotice, setSecNotice] = useState<string | null>(null);
  const [secBusy, setSecBusy] = useState(false);

  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<AuthRole>('member');
  const [editNewPass, setEditNewPass] = useState('');

  useEffect(() => {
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
  }, [authEnabled]);

  const refreshVaultPermissions = async () => {
    try {
      const res = await api.getVaultPermissions();
      setVaultPerms(res);
    } catch {
      setVaultPerms(null);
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
    <div className="space-y-4">
      {secError && <SettingsNotice variant="error">{secError}</SettingsNotice>}
      {secNotice && <SettingsNotice variant="success">{secNotice}</SettingsNotice>}

      <SettingsSection title={t('security.usersTitle')} badge={users.length} Icon={Users}>
        <div
          className="divide-y divide-[var(--border-subtle)]"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {users.map((u) => {
            const isEditing = editingUser === u.username;
            return (
              <div key={u.username} className="py-2.5 first:pt-0 last:pb-0">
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
                          u.role === 'admin' ? 'var(--accent-surface)' : 'var(--bg-sidebar)',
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
                  <form
                    autoComplete="off"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSaveEditUser(u.username);
                    }}
                    className="mt-2.5 space-y-3 rounded-lg border p-3"
                    style={{
                      background: 'var(--bg-sidebar)',
                      borderColor: 'var(--border)',
                    }}
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field htmlFor={`edit-role-${u.username}`} label={t('security.roleLabel')}>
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
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={secBusy}
                        onClick={() => setEditingUser(null)}
                      >
                        {t('security.cancel')}
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={secBusy}
                      >
                        {t('security.save')}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </SettingsSection>

      {vaultPerms && (vaultPerms.multi_vault || vaultPerms.vaults.length > 0) && (
        <SettingsSection
          title={t('security.vaultPermissionsTitle')}
          description={t('security.vaultPermissionsHint')}
          Icon={ShieldCheck}
        >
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
                                  aria-label={t('security.vaultMemberAccessAria', {
                                    vault: vaultName,
                                    username: member.username,
                                  })}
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
        </SettingsSection>
      )}
    </div>
  );
}
