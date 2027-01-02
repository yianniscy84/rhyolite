import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface ShortcutHelpModalProps {
  open: boolean;
  onClose: () => void;
}

const GROUPS: Array<{
  titleKey: string;
  items: Array<{ keys: string[]; descKey: string }>;
}> = [
  {
    titleKey: 'shortcutHelp.groups.navigation',
    items: [
      { keys: ['Ctrl', 'K'], descKey: 'shortcuts.quickSwitcher' },
      { keys: ['Ctrl', 'Shift', 'C'], descKey: 'shortcuts.quickCapture' },
      { keys: ['Ctrl', 'Shift', 'T'], descKey: 'shortcuts.reopenClosedTab' },
      { keys: ['Ctrl', 'Shift', 'M'], descKey: 'shortcuts.moveTo' },
      { keys: ['Ctrl', ','], descKey: 'shortcuts.settings' },
      { keys: ['?'], descKey: 'shortcutHelp.openHelp' },
    ],
  },
  {
    titleKey: 'shortcutHelp.groups.editing',
    items: [
      { keys: ['Ctrl', 'S'], descKey: 'shortcuts.saveNote' },
      { keys: ['Ctrl', 'B'], descKey: 'shortcuts.bold' },
      { keys: ['Ctrl', 'I'], descKey: 'shortcuts.italic' },
      { keys: ['Ctrl', 'Alt', '1-6'], descKey: 'shortcuts.headingShortcuts' },
      { keys: ['Ctrl', 'Alt', '0'], descKey: 'shortcuts.normalText' },
      { keys: ['/'], descKey: 'shortcuts.slashCommands' },
      { keys: ['[', '['], descKey: 'shortcuts.wikilinkAutocomplete' },
    ],
  },
  {
    titleKey: 'shortcutHelp.groups.view',
    items: [
      { keys: ['Ctrl', '\\'], descKey: 'shortcuts.focusMode' },
      { keys: ['Ctrl', 'Shift', 'F'], descKey: 'shortcuts.focusModeDistraction' },
      { keys: ['Esc'], descKey: 'shortcuts.closeModal' },
    ],
  },
];

export function ShortcutHelpModal({ open, onClose }: ShortcutHelpModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, dialogRef);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('shortcutHelp.title')}
        data-testid="shortcut-help-modal"
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border p-5 shadow-2xl"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">{t('shortcutHelp.title')}</h2>
          <button
            type="button"
            aria-label={t('shortcutHelp.close')}
            onClick={onClose}
            className="rounded-lg p-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
        <div className="space-y-4">
          {GROUPS.map((group) => (
            <section key={group.titleKey}>
              <h3
                className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {t(group.titleKey)}
              </h3>
              <div
                className="divide-y divide-[var(--border-subtle)] rounded-lg border"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {group.items.map((item) => (
                  <div
                    key={item.descKey}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{t(item.descKey)}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {item.keys.map((key, idx) => (
                        <kbd
                          key={`${key}-${idx}`}
                          className="rounded border px-1.5 py-0.5 text-[10px] font-medium"
                          style={{
                            borderColor: 'var(--border)',
                            background: 'var(--bg-base)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {key}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
