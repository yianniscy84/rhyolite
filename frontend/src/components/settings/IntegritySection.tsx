import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '../../api';
import type { IntegrityReport } from '../../types';
import { Button } from '../ui/button';
import { SettingsSection } from './SettingsSection';

interface IntegritySectionProps {
  onError: (msg: string | null) => void;
}

export function IntegritySection({ onError }: IntegritySectionProps) {
  const { t } = useTranslation();
  const [integrity, setIntegrity] = useState<IntegrityReport | null>(null);
  const [integrityBusy, setIntegrityBusy] = useState(false);

  const handleCheckIntegrity = async () => {
    setIntegrityBusy(true);
    onError(null);
    try {
      const res = await api.checkVaultIntegrity();
      setIntegrity(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : t('settings.maintenance.actionError'));
    } finally {
      setIntegrityBusy(false);
    }
  };

  return (
    <SettingsSection
      title={t('settings.maintenance.integrityTitle')}
      description={t('settings.maintenance.integrityDesc')}
      Icon={ShieldCheck}
      action={
        <Button
          className="shrink-0"
          disabled={integrityBusy}
          onClick={() => void handleCheckIntegrity()}
        >
          {integrityBusy && <RefreshCw size={12} className="animate-spin" />}
          {integrityBusy
            ? t('settings.maintenance.checking')
            : t('settings.maintenance.integrityButton')}
        </Button>
      }
    >
      {integrity && (
        <div
          className="border-t pt-3 text-[11px]"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {integrity.ok ? (
            <div className="flex items-center gap-2" style={{ color: 'var(--accent)' }}>
              <CheckCircle2 size={13} />
              <span>
                {t('settings.maintenance.integrityPass', { count: integrity.checked_files })}
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2" style={{ color: 'var(--danger)' }}>
                <AlertTriangle size={13} />
                <span>
                  {t('settings.maintenance.integrityFail', { count: integrity.issues.length })}
                </span>
              </div>
              <div
                className="max-h-36 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {integrity.issues.map((issue, idx) => (
                  <div
                    key={`${issue.kind}-${issue.path}-${idx}`}
                    className="space-y-0.5 px-2.5 py-1.5"
                  >
                    <div className="font-mono" style={{ color: 'var(--text-primary)' }}>
                      {issue.path}
                    </div>
                    <div style={{ color: 'var(--danger)' }}>
                      {issue.kind}: {issue.detail}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </SettingsSection>
  );
}
