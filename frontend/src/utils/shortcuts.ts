export interface ShortcutItem {
  keys: string[];
  descKey: string;
}

export interface ShortcutGroup {
  id: string;
  titleKey: string;
  items: ShortcutItem[];
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    id: 'navigation',
    titleKey: 'shortcutHelp.groups.navigation',
    items: [
      { keys: ['Ctrl', 'K'], descKey: 'shortcuts.quickSwitcher' },
      { keys: ['Alt', 'N'], descKey: 'shortcuts.newNote' },
      { keys: ['Ctrl', 'Shift', 'D'], descKey: 'shortcuts.dailyNote' },
      { keys: ['Ctrl', 'Shift', 'C'], descKey: 'shortcuts.quickCapture' },
      { keys: ['Ctrl', 'Shift', 'G'], descKey: 'shortcuts.graphView' },
      { keys: ['Ctrl', 'Shift', 'H'], descKey: 'shortcuts.globalReplace' },
      { keys: ['Ctrl', 'Shift', 'T'], descKey: 'shortcuts.reopenClosedTab' },
      { keys: ['Ctrl', 'Shift', 'M'], descKey: 'shortcuts.moveTo' },
      { keys: ['Ctrl', ','], descKey: 'shortcuts.settings' },
      { keys: ['?'], descKey: 'shortcutHelp.openHelp' },
    ],
  },
  {
    id: 'editing',
    titleKey: 'shortcutHelp.groups.editing',
    items: [
      { keys: ['Ctrl', 'S'], descKey: 'shortcuts.saveNote' },
      { keys: ['Ctrl', 'Z'], descKey: 'shortcuts.undo' },
      { keys: ['Ctrl', 'Y'], descKey: 'shortcuts.redo' },
      { keys: ['Ctrl', 'F'], descKey: 'shortcuts.find' },
      { keys: ['Ctrl', 'H'], descKey: 'shortcuts.findReplace' },
      { keys: ['Ctrl', 'B'], descKey: 'shortcuts.bold' },
      { keys: ['Ctrl', 'I'], descKey: 'shortcuts.italic' },
      { keys: ['Ctrl', 'Alt', '1-6'], descKey: 'shortcuts.headingShortcuts' },
      { keys: ['Ctrl', 'Alt', '0'], descKey: 'shortcuts.normalText' },
      { keys: ['/'], descKey: 'shortcuts.slashCommands' },
      { keys: ['[', '['], descKey: 'shortcuts.wikilinkAutocomplete' },
      { keys: ['Tab'], descKey: 'shortcuts.tableNextCell' },
      { keys: ['Shift', 'Tab'], descKey: 'shortcuts.tablePrevCell' },
      { keys: ['Enter'], descKey: 'shortcuts.tableNewRow' },
    ],
  },
  {
    id: 'view',
    titleKey: 'shortcutHelp.groups.view',
    items: [
      { keys: ['Ctrl', 'E'], descKey: 'shortcuts.toggleViewMode' },
      { keys: ['Ctrl', '\\'], descKey: 'shortcuts.focusMode' },
      { keys: ['Ctrl', 'Shift', 'F'], descKey: 'shortcuts.focusModeDistraction' },
      { keys: ['Ctrl', 'Click'], descKey: 'shortcuts.openLinkBackground' },
      { keys: ['Shift', 'F10'], descKey: 'shortcuts.contextMenu' },
      { keys: ['Esc'], descKey: 'shortcuts.closeModal' },
    ],
  },
];

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /mac/i.test(navigator.platform || navigator.userAgent);
}

export function formatShortcutKey(key: string): string {
  if (!isMacPlatform()) return key;
  if (key === 'Ctrl') return 'Cmd';
  if (key === 'Alt') return 'Opt';
  return key;
}
