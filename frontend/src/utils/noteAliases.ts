import type { NoteSummary } from '../types';

export function getNoteAliases(note: NoteSummary): string[] {
  return (note.aliases ?? []).map((alias) => alias.trim()).filter(Boolean);
}

export function getMatchedAlias(note: NoteSummary, query: string): string | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  return getNoteAliases(note).find((alias) => alias.toLowerCase().includes(q)) ?? null;
}

export function noteMatchesQuery(note: NoteSummary, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    note.title.toLowerCase().includes(q) ||
    note.path.toLowerCase().includes(q) ||
    note.tags.some((tag) => tag.toLowerCase().includes(q)) ||
    getNoteAliases(note).some((alias) => alias.toLowerCase().includes(q))
  );
}

export interface WikilinkCompletion {
  label: string;
  detail: string;
  apply: string;
}

export function buildWikilinkCompletions(
  notes: NoteSummary[],
  query: string,
  limit = 25,
): WikilinkCompletion[] {
  const q = query.toLowerCase();
  return notes
    .filter((note) => noteMatchesQuery(note, q))
    .slice(0, limit)
    .map((note) => {
      const aliases = getNoteAliases(note);
      const matchedAlias = getMatchedAlias(note, q);
      const detailParts = [note.folder || 'root'];
      if (matchedAlias) detailParts.push(`alias: ${matchedAlias}`);
      else if (aliases.length > 0) detailParts.push(`aliases: ${aliases.join(', ')}`);
      return {
        label: note.title,
        detail: detailParts.join(' · '),
        apply: `${note.title}]]`,
      };
    });
}
