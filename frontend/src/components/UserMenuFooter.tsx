import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronUp, LogOut, Monitor, Moon, RefreshCw, Settings, Sun } from 'lucide-react';
import type { VaultItem } from '../types';
import type { ThemePreference } from '../utils/settings';
import { VaultSwitcher } from './VaultSwitcher';

interface UserMenuFooterProps {
  userMenuRef: RefObject<HTMLDivElement | null>;
  userMenuOpen: boolean;
  setUserMenuOpen: (v: boolean | ((prev: boolean) => boolean)) => void;
  activeVault: string;
  vaults: VaultItem[];
  multiVault: boolean;
  readOnly: boolean;
  displayName: string;
  authUser: string | null;
  authEnabled: boolean;
  noteCount: number;
  theme: ThemePreference;
  reindexing: boolean;
  onSelectVault: (name: string) => void;
  onCreateVault: () => void;
  onRenameVault: (name: string) => void;
  onCloseVault: (name: string) => void;
  onOpenFolder: () => void;
  onDeleteVault: (name: string) => void;
  onOpenSettings: () => void;
  onCycleTheme: () => void;
  onReindex: () => void;
  onLogout: () => void;
}

export function UserMenuFooter({
  userMenuRef,
  userMenuOpen,
  setUserMenuOpen,
  activeVault,
  vaults,
  multiVault,
  readOnly,
  displayName,
  authUser,
  authEnabled,
  noteCount,
  theme,
  reindexing,
  onSelectVault,
  onCreateVault,
  onRenameVault,
  onCloseVault,
  onOpenFolder,
  onDeleteVault,
  onOpenSettings,
  onCycleTheme,
  onReindex,
  onLogout,
}: UserMenuFooterProps) {
  const { t } = useTranslation();
  const label = displayName.trim() || authUser || t('app.localVault');

  return (
    <div
      ref={userMenuRef}
      className="relative shrink-0 border-t"
      style={{ borderColor: 'var(--border)' }}
    >
      <VaultSwitcher
        activeVault={activeVault}
        vaults={vaults}
        multiVault={multiVault}
        readOnly={readOnly}
        onSelect={onSelectVault}
        onCreate={onCreateVault}
        onRename={onRenameVault}
        onClose={onCloseVault}
        onOpenFolder={onOpenFolder}
        onDelete={onDeleteVault}
        dropUp
      />

      {userMenuOpen && (
        <div
          className="absolute bottom-[56px] left-2.5 right-2.5 z-50 overflow-hidden rounded-xl border p-1.5 text-xs"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          <div
            className="mb-1 border-b px-2.5 py-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="truncate font-semibold" style={{ color: 'var(--text-primary)' }}>
              {label}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {readOnly
                ? t('settings.vault.readOnlyMode')
                : t('settings.vault.notesIndexed', { count: noteCount })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setUserMenuOpen(false);
              onOpenSettings();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <span className="flex items-center gap-2">
              <Settings size={14} style={{ color: 'var(--text-muted)' }} />
              {t('app.settings')}
            </span>
            <kbd
              className="rounded border px-1 py-0.5 text-[10px]"
              style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
            >
              Ctrl+,
            </kbd>
          </button>

          <button
            type="button"
            onClick={onCycleTheme}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Moon size={14} style={{ color: 'var(--text-muted)' }} />
              ) : theme === 'light' ? (
                <Sun size={14} style={{ color: 'var(--text-muted)' }} />
              ) : (
                <Monitor size={14} style={{ color: 'var(--text-muted)' }} />
              )}
              {t('app.theme')}
            </span>
            <span className="text-[11px] capitalize" style={{ color: 'var(--text-muted)' }}>
              {theme}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setUserMenuOpen(false);
              onReindex();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <RefreshCw
              size={14}
              className={reindexing ? 'animate-spin' : ''}
              style={{ color: 'var(--text-muted)' }}
            />
            {t('app.reindexVault')}
          </button>

          {authEnabled && (
            <>
              <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onLogout();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--danger)' }}
              >
                <LogOut size={14} />
                {t('app.signOut')}
              </button>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setUserMenuOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 border-t px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
        style={{ borderColor: 'var(--border-subtle)' }}
        aria-expanded={userMenuOpen}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
            style={{
              background: 'var(--accent-surface)',
              color: 'var(--accent-fg)',
            }}
          >
            {(displayName.trim() || authUser || 'R').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div
              className="truncate text-xs font-medium"
              style={{ color: 'var(--text-primary)' }}
            >
              {label}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {readOnly ? t('app.readOnly') : t('app.notesCount', { count: noteCount })}
            </div>
          </div>
        </div>
        <ChevronUp
          size={14}
          className={`shrink-0 transition-transform ${userMenuOpen ? 'rotate-180' : ''}`}
          style={{ color: 'var(--text-muted)' }}
        />
      </button>
    </div>
  );
}
