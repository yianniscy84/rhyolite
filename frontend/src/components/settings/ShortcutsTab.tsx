import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Search, X } from 'lucide-react';
import { SHORTCUT_GROUPS, formatShortcutKey } from '../../utils/shortcuts';
import { SettingsSection } from './SettingsSection';

export function ShortcutsTab() {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('');

  const sf = filter.trim().toLowerCase();
  const groupsToShow = SHORTCUT_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) => {
      if (!sf) return true;
      const desc = t(item.descKey).toLowerCase();
      const keys = item.keys.map(formatShortcutKey).join('+').toLowerCase();
      return desc.includes(sf) || keys.includes(sf);
    }),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="space-y-4">
      <div
        className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 focus-within:border-[var(--accent)]"
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
      >
        <Search size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={t('settings.shortcuts.filterPlaceholder')}
          className="min-w-0 flex-1 bg-transparent text-xs outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
        {filter && (
          <button
            type="button"
            onClick={() => setFilter('')}
            aria-label={t('common.close')}
            className="rounded p-0.5 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={12} />
          </button>
        )}
      </div>

      {groupsToShow.length === 0 ? (
        <p className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          {t('settings.shortcuts.noMatches')}
        </p>
      ) : (
        groupsToShow.map((group) => (
          <SettingsSection
            key={group.id}
            title={t(group.titleKey)}
            Icon={Keyboard}
            badge={group.items.length}
          >
            <div
              className="divide-y divide-[var(--border-subtle)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {group.items.map((item) => (
                <div
                  key={item.descKey}
                  className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                >
                  <span style={{ color: 'var(--text-secondary)' }}>{t(item.descKey)}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {item.keys.map((key, idx) => (
                      <kbd
                        key={`${key}-${idx}`}
                        className="rounded border px-1.5 py-0.5 text-[10.5px] font-medium"
                        style={{
                          background: 'var(--bg-sidebar)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {formatShortcutKey(key)}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </SettingsSection>
        ))
      )}
    </div>
  );
}
