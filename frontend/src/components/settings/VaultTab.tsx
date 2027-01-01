import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, Tag } from 'lucide-react';
import { api } from '../../api';
import type { RhyoliteSettings } from '../../utils/settings';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Input } from '../ui/input';
import { SettingsSection } from './SettingsSection';

interface VaultTabProps {
  settings: RhyoliteSettings;
  readOnly: boolean;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
  onReindex: () => void;
}

export function VaultTab({ settings, readOnly, onUpdate, onReindex }: VaultTabProps) {
  const { t } = useTranslation();
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleNotice, setSampleNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const handleCreateSample = async () => {
    setSampleBusy(true);
    setSampleNotice(null);
    try {
      const res = await api.createSampleVault();
      setSampleNotice({ text: t('settings.vault.sampleCreated', { name: res.active }) });
      onReindex();
    } catch {
      setSampleNotice({ text: t('settings.vault.sampleCreateFailed'), isError: true });
    } finally {
      setSampleBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <SettingsSection title={t('settings.sections.identity')} Icon={Tag}>
        <Field
          htmlFor="settings-vault-nickname"
          label={t('settings.vault.nickname')}
          hint={t('settings.vault.nicknameHint')}
        >
          <Input
            id="settings-vault-nickname"
            type="text"
            value={settings.vaultNickname}
            disabled={readOnly}
            maxLength={48}
            onChange={(e) => onUpdate({ vaultNickname: e.target.value })}
            placeholder={t('settings.vault.nicknamePlaceholder')}
            style={{ background: 'var(--bg-sidebar)' }}
          />
        </Field>
      </SettingsSection>

      <SettingsSection
        title={t('settings.vault.sampleVault')}
        description={t('settings.vault.sampleVaultHint')}
        Icon={BookOpen}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            {sampleNotice && (
              <div
                className="text-[11px]"
                style={{ color: sampleNotice.isError ? 'var(--danger)' : 'var(--accent)' }}
              >
                {sampleNotice.text}
              </div>
            )}
          </div>
          <Button
            disabled={sampleBusy}
            className="shrink-0"
            onClick={() => void handleCreateSample()}
          >
            {sampleBusy ? t('settings.vault.creatingSample') : t('settings.vault.createSample')}
          </Button>
        </div>
      </SettingsSection>
    </div>
  );
}
