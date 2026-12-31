export const MAX_RECENT_NOTES = 8;
const LS_RECENT_PREFIX = 'rhyolite_recent_notes';

export function recentNotesKey(vaultName: string): string {
  return vaultName ? `${LS_RECENT_PREFIX}:${vaultName}` : LS_RECENT_PREFIX;
}

export function loadRecentNotes(vaultName: string): string[] {
  try {
    const raw = localStorage.getItem(recentNotesKey(vaultName));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string' || !item || seen.has(item)) continue;
      seen.add(item);
      out.push(item);
      if (out.length >= MAX_RECENT_NOTES) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function recordRecentNote(vaultName: string, path: string): string[] {
  const current = loadRecentNotes(vaultName);
  const next = [path, ...current.filter((p) => p !== path)].slice(0, MAX_RECENT_NOTES);
  try {
    localStorage.setItem(recentNotesKey(vaultName), JSON.stringify(next));
  } catch {
    // ignore storage errors (private mode, quota)
  }
  return next;
}

export function clearRecentNotes(vaultName: string): void {
  try {
    localStorage.removeItem(recentNotesKey(vaultName));
  } catch {
    // ignore storage errors
  }
}
