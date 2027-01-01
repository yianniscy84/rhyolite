import type { TreeNode } from '../types';

function stemOf(path: string): string {
  const base = path.split('/').pop() ?? path;
  return base.replace(/\.md$/i, '');
}

/** Path of the folder note for a folder: `Projects` -> `Projects/Projects.md`. */
export function folderNotePath(folderPath: string): string {
  const name = folderPath.split('/').pop() ?? folderPath;
  return `${folderPath}/${name}.md`;
}

/** Returns the direct child note whose file stem exactly equals the folder name. */
export function findFolderNote(folder: TreeNode): TreeNode | undefined {
  if (folder.type !== 'folder' || !folder.children) return undefined;
  const expected = folderNotePath(folder.path);
  return folder.children.find((c) => c.type === 'note' && c.path === expected);
}

/** True when `path` is the folder note of its parent folder. */
export function isFolderNotePath(path: string): boolean {
  const parts = path.split('/');
  if (parts.length < 2) return false;
  return stemOf(path) === parts[parts.length - 2] && /\.md$/i.test(path);
}
