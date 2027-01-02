export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

export const LS_LEFT_WIDTH = 'rhyolite_left_width';
export const LS_RIGHT_WIDTH = 'rhyolite_right_width';
export const LS_PINNED_NOTES = 'rhyolite_pinned_notes';
export const LS_LAST_NOTE = 'rhyolite_last_note';

/** Drop paths already covered by a selected ancestor folder. */
export function normalizeSources(paths: string[]): string[] {
  const set = new Set(paths);
  return paths.filter((p) => {
    let cur = p;
    while (cur.includes('/')) {
      cur = cur.slice(0, cur.lastIndexOf('/'));
      if (set.has(cur)) return false;
    }
    return true;
  });
}

export function loadStoredList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function loadStoredWidth(key: string, fallback: number, min: number, max: number): number {
  try {
    const n = Number(localStorage.getItem(key));
    if (Number.isFinite(n) && n >= min && n <= max) return Math.round(n);
  } catch {
    // ignore
  }
  return fallback;
}

export function lastNoteKey(vaultName: string): string {
  return vaultName ? `${LS_LAST_NOTE}:${vaultName}` : LS_LAST_NOTE;
}
