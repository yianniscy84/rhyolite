import { describe, expect, it } from 'vitest';
import type { TreeNode } from '../types';
import { findFolderNote, folderNotePath, isFolderNotePath } from './folderNotes';

const folder: TreeNode = {
  type: 'folder',
  name: 'Projects',
  path: 'A/Projects',
  children: [
    { type: 'note', name: 'Overview', path: 'A/Projects/Projects.md' },
    { type: 'note', name: 'Other', path: 'A/Projects/Other.md' },
  ],
};

describe('folderNotes', () => {
  it('builds the folder note path', () => {
    expect(folderNotePath('A/Projects')).toBe('A/Projects/Projects.md');
    expect(folderNotePath('Projects')).toBe('Projects/Projects.md');
  });

  it('finds the matching child note by path, not title', () => {
    expect(findFolderNote(folder)?.name).toBe('Overview');
  });

  it('is case-sensitive and ignores folders without a match', () => {
    expect(findFolderNote({ ...folder, children: [{ type: 'note', name: 'x', path: 'A/Projects/projects.md' }] })).toBeUndefined();
    expect(findFolderNote({ ...folder, children: [] })).toBeUndefined();
  });

  it('detects folder note paths', () => {
    expect(isFolderNotePath('A/Projects/Projects.md')).toBe(true);
    expect(isFolderNotePath('A/Projects/Other.md')).toBe(false);
    expect(isFolderNotePath('Projects.md')).toBe(false);
  });
});
