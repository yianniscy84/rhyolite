/** Default name shown in the rename dialog: the last path segment only. */
export function renameDefaultName(path: string, isNote: boolean): string {
  const last = path.split('/').pop() ?? '';
  return isNote ? last.replace(/\.md$/i, '') : last;
}

/**
 * Resolve the rename dialog input to a vault-relative path.
 * A bare name keeps the item's current folder; a value with "/" is used as a
 * vault-relative path, so moving during rename still works.
 */
export function resolveRenamePath(originalPath: string, input: string): string {
  const next = input.trim();
  if (!next) return '';
  if (next.includes('/')) return next;
  const slash = originalPath.lastIndexOf('/');
  const parent = slash >= 0 ? originalPath.slice(0, slash) : '';
  return parent ? `${parent}/${next}` : next;
}
