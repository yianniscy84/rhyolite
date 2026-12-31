export const TREE_DRAG_TYPE = 'text/rhyolite-path';

/**
 * Turn a dragged file-tree path into the Markdown link to insert in the editor.
 * Notes become [[Note]] (without .md), attachments become ![[file.ext]],
 * and folders return null because they cannot be linked.
 */
export function treeDropLink(path: string): string | null {
  const clean = path.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!clean) return null;
  const name = clean.split('/').pop() ?? '';
  if (/\.md$/i.test(name)) {
    return `[[${clean.replace(/\.md$/i, '')}]]`;
  }
  if (!name.includes('.')) {
    return null;
  }
  return `![[${clean}]]`;
}
