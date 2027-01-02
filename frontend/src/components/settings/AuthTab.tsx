import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lock, UserPlus } from 'lucide-react';
import { api } from '../../api';
import type { AuthStatus } from '../../types';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { SettingsNotice } from './SettingsNotice';
import { SettingsSection } from './SettingsSection';

interface AuthTabProps {
  authEnabled: boolean;
  allowRegistration: boolean;
  readOnly: boolean;
  onAuthChange: (status: AuthStatus) => void;
}

export function AuthTab({
  authEnabled,
  allowRegistration,
  readOnly,
  onAuthChange,
}: AuthTabProps) {
  const { t } = useTranslation();
  const [secError, setSecError] = useState<string | null>(null);
  const [secNotice, setSecNotice] = useState<string | null>(null);
  const [secBusy, setSecBusy] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');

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
        nextEnabled ? t('security.authEnabledNotice') : t('security.authDisabledNotice'),
      );
    } catch (err) {
      setSecError(err instanceof Error ? err.message : t('security.authUpdateFailed'));
    } finally {
      setSecBusy(false);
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

  return (
    <div className="space-y-4">
      {secError && <SettingsNotice variant="error">{secError}</SettingsNotice>}
      {secNotice && <SettingsNotice variant="success">{secNotice}</SettingsNotice>}

      <SettingsSection
        title={t('security.requireSignIn')}
        description={
          authEnabled ? t('security.requireSignInOnHint') : t('security.requireSignInOffHint')
        }
        Icon={Lock}
      >
        <div className="flex items-center justify-between gap-3">
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-medium"
            style={{
              background: authEnabled
                ? 'color-mix(in srgb, var(--success) 14%, transparent)'
                : 'var(--bg-sidebar)',
              color: authEnabled ? 'var(--success)' : 'var(--text-muted)',
            }}
          >
            {authEnabled ? t('security.enabled') : t('security.disabled')}
          </span>
          {!authEnabled && (
            <Button
              variant="primary"
              disabled={readOnly || secBusy}
              onClick={() => void handleToggleAuth(true)}
            >
              {t('security.turnOnLogin')}
            </Button>
          )}
        </div>

        {authEnabled && (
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
        )}
      </SettingsSection>

      <SettingsSection
        title={t('security.allowRegistration')}
        description={
          allowRegistration
            ? t('security.allowRegistrationOnHint')
            : t('security.allowRegistrationOffHint')
        }
        Icon={UserPlus}
      >
        <div className="flex items-center justify-end">
          <Button
            variant={allowRegistration ? 'danger' : 'secondary'}
            disabled={readOnly || secBusy}
            onClick={() => void handleToggleRegistration(!allowRegistration)}
            className="shrink-0"
            style={!allowRegistration ? { color: 'var(--accent)' } : undefined}
          >
            {allowRegistration
              ? t('security.blockRegistration')
              : t('security.allowRegistrationAction')}
          </Button>
        </div>
      </SettingsSection>
    </div>
  );
}
