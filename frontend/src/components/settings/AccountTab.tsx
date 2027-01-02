import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound, User } from 'lucide-react';
import { api } from '../../api';
import type { AuthRole, AuthStatus } from '../../types';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Input } from '../ui/input';
import { SettingsNotice } from './SettingsNotice';
import { SettingsSection } from './SettingsSection';

interface AccountTabProps {
  displayName: string;
  onDisplayNameChange: (value: string) => void;
  authUser: string | null;
  authRole: AuthRole | null;
  authEnabled: boolean;
  readOnly: boolean;
  onAuthChange: (status: AuthStatus) => void;
}

export function AccountTab({
  displayName,
  onDisplayNameChange,
  authUser,
  authRole,
  authEnabled,
  readOnly,
  onAuthChange,
}: AccountTabProps) {
  const { t } = useTranslation();
  const [secError, setSecError] = useState<string | null>(null);
  const [secNotice, setSecNotice] = useState<string | null>(null);
  const [secBusy, setSecBusy] = useState(false);

  const [credCurrentPassword, setCredCurrentPassword] = useState('');
  const [credNewUsername, setCredNewUsername] = useState('');
  const [credNewPassword, setCredNewPassword] = useState('');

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
    } catch (err) {
      setSecError(err instanceof Error ? err.message : t('security.credentialsUpdateFailed'));
    } finally {
      setSecBusy(false);
    }
  };

  const summaryName =
    displayName.trim() || (authEnabled && authUser ? authUser : t('security.localSession'));
  const summarySubtitle =
    authEnabled && authUser
      ? t('security.signedInHint', { username: authUser })
      : t('security.localSessionHint');

  return (
    <div className="space-y-4">
      {/* Account status summary card */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border"
            style={{
              background: 'var(--accent-surface)',
              borderColor: 'var(--border)',
              color: 'var(--accent-fg)',
            }}
          >
            <User size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="truncate text-sm font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {summaryName}
              </span>
              {authEnabled && authRole ? (
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase"
                  style={{
                    background:
                      authRole === 'admin' ? 'var(--accent-surface)' : 'var(--bg-sidebar)',
                    color: authRole === 'admin' ? 'var(--accent-fg)' : 'var(--text-secondary)',
                  }}
                >
                  {authRole === 'admin' ? t('security.admin') : t('security.member')}
                </span>
              ) : (
                <span
                  className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    background: 'var(--bg-sidebar)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {t('security.disabled')}
                </span>
              )}
            </div>
            <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {summarySubtitle}
            </div>
          </div>
        </div>
      </div>

      {/* Profile */}
      <SettingsSection title={t('settings.sections.profile')} Icon={User}>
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
            style={{ background: 'var(--bg-sidebar)' }}
          />
        </Field>
      </SettingsSection>

      {secError && <SettingsNotice variant="error">{secError}</SettingsNotice>}
      {secNotice && <SettingsNotice variant="success">{secNotice}</SettingsNotice>}

      {/* Credentials */}
      {authEnabled && authUser && (
        <SettingsSection
          title={t('settings.sections.credentials')}
          description={t('security.updateMyAccount', { username: authUser })}
          Icon={KeyRound}
        >
          <form onSubmit={(e) => void handleChangeCredentials(e)} className="space-y-3">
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
        </SettingsSection>
      )}
    </div>
  );
}
