import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FileTree } from './FileTree';
import type { TreeNode } from '../types';

const TREE: TreeNode[] = [
  {
    type: 'folder',
    name: 'Attachments',
    path: 'Attachments',
    children: [
      {
        type: 'attachment',
        name: 'photo.jpg',
        path: 'Attachments/photo.jpg',
        is_image: true,
      },
    ],
  },
  {
    type: 'note',
    name: 'Welcome',
    path: 'Welcome.md',
  },
];

describe('FileTree', () => {
  it('selects notes and opens image attachments', () => {
    const onSelectNote = vi.fn();
    const onOpenAttachment = vi.fn();

    render(
      <FileTree
        nodes={TREE}
        activePath="Welcome.md"
        onSelectNote={onSelectNote}
        onOpenAttachment={onOpenAttachment}
        onCreateNote={vi.fn()}
        onCreateFolder={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onMove={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText('Welcome'));
    expect(onSelectNote).toHaveBeenCalledWith('Welcome.md');

    fireEvent.click(screen.getByText('photo.jpg'));
    expect(onOpenAttachment).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'Attachments/photo.jpg', is_image: true }),
    );
  });
});
