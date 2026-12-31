import { useEffect, useState } from 'react';
import {
  FolderCog,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  PenLine,
  RefreshCw,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  DEFAULT_SETTINGS,
  THEME_PALETTES,
  resolveTheme,
  type RhyoliteSettings,
  type ThemePreference,
} from '../utils/settings';

type SettingsTab = 'appearance' | 'editor' | 'vault' | 'shortcuts';

interface SettingsModalProps {
  open: boolean;
  settings: RhyoliteSettings;
  noteCount: number;
  authUser: string | null;
  readOnly: boolean;
  reindexing: boolean;
  onClose: () => void;
  onUpdate: (patch: Partial<RhyoliteSettings>) => void;
  onReset: () => void;
  onReindex: () => void;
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
  readOnly,
  reindexing,
  onClose,
  onUpdate,
  onReset,
  onReindex,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('appearance');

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
    { id: 'shortcuts', label: 'Shortcuts', Icon: Keyboard },
  ];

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
