import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FileTree } from './FileTree';
import type { TreeNode } from '../types';

const TREE: TreeNode[] = [
  {
    type: 'folder',
    name: 'Projects',
    path: 'Projects',
    children: [
      { type: 'note', name: 'Projects Overview', path: 'Projects/Projects.md' },
      { type: 'note', name: 'Other', path: 'Projects/Other.md' },
    ],
  },
];

function setup(folderNotes?: { enabled: boolean; hideInTree: boolean }) {
  const onSelectNote = vi.fn();
  render(
    <FileTree
      nodes={TREE}
      activePath={null}
      onSelectNote={onSelectNote}
      onCreateNote={vi.fn()}
      onCreateFolder={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onMove={vi.fn()}
      folderNotes={folderNotes}
    />,
  );
  return { onSelectNote };
}

describe('FileTree folder notes', () => {
  it('keeps the default behavior when disabled', () => {
    const { onSelectNote } = setup({ enabled: false, hideInTree: true });
    expect(screen.getByText('Projects Overview')).toBeTruthy();
    fireEvent.click(screen.getByText('Projects'));
    expect(onSelectNote).not.toHaveBeenCalled();
  });

  it('opens the folder note when the folder name is clicked', () => {
    const { onSelectNote } = setup({ enabled: true, hideInTree: true });
    fireEvent.click(screen.getByText('Projects'));
    expect(onSelectNote).toHaveBeenCalledWith('Projects/Projects.md');
  });

  it('hides the folder note row when hideInTree is on', () => {
    setup({ enabled: true, hideInTree: true });
    expect(screen.queryByText('Projects Overview')).toBeNull();
    expect(screen.getByText('Other')).toBeTruthy();
  });

  it('shows the folder note row when hideInTree is off', () => {
    setup({ enabled: true, hideInTree: false });
    expect(screen.getByText('Projects Overview')).toBeTruthy();
  });

  it('chevron toggles without opening the note', () => {
    const { onSelectNote } = setup({ enabled: true, hideInTree: true });
    fireEvent.click(screen.getByRole('button', { name: 'Toggle folder' }));
    expect(onSelectNote).not.toHaveBeenCalled();
    expect(screen.queryByText('Other')).toBeNull();
  });
});
