import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FileTree } from './FileTree';
import type { TreeNode } from '../types';

const TREE: TreeNode[] = [
  {
    type: 'folder',
    name: 'Projects',
    path: 'Projects',
    children: [{ type: 'note', name: 'Plan', path: 'Projects/Plan.md' }],
  },
  { type: 'note', name: 'Alpha', path: 'Alpha.md' },
  { type: 'note', name: 'Beta', path: 'Beta.md' },
  { type: 'attachment', name: 'pic.png', path: 'pic.png', is_image: true },
];

function setup(readOnly = false) {
  const handlers = {
    onSelectNote: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onIgnoreFolder: vi.fn(),
    onMoveTo: vi.fn(),
    onCopyPath: vi.fn(),
    onTrashSelected: vi.fn(),
  };
  function Harness() {
    const [selected, setSelected] = useState<string[]>([]);
    return (
      <FileTree
        nodes={TREE}
        activePath="Alpha.md"
        readOnly={readOnly}
        onCreateNote={vi.fn()}
        onCreateFolder={vi.fn()}
        onMove={vi.fn()}
        selectedPaths={selected}
        onSelectionChange={setSelected}
        {...handlers}
      />
    );
  }
  render(<Harness />);
  return handlers;
}

const names = () => screen.getAllByRole('menuitem').map((i) => i.textContent);

describe('FileTree context menu', () => {
  it('shows note actions and runs them', () => {
    const h = setup();
    fireEvent.contextMenu(screen.getByText('Alpha'));
    expect(names()).toEqual(['Open', 'Rename', 'Move to...', 'Copy path', 'Move to Trash']);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy path' }));
    expect(h.onCopyPath).toHaveBeenCalledWith('Alpha.md');
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.contextMenu(screen.getByText('Alpha'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move to...' }));
    expect(h.onMoveTo).toHaveBeenCalledWith(['Alpha.md']);

    fireEvent.contextMenu(screen.getByText('Alpha'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move to Trash' }));
    expect(h.onDelete).toHaveBeenCalledWith(expect.objectContaining({ path: 'Alpha.md' }));
  });

  it('offers Hide folder on folders and Open on attachments', () => {
    const h = setup();
    fireEvent.contextMenu(screen.getByText('Projects'));
    expect(names()).toContain('Hide folder');
    expect(names()).toContain('New note here');
    expect(names()).toContain('New subfolder');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Hide folder' }));
    expect(h.onIgnoreFolder).toHaveBeenCalledWith('Projects');

    fireEvent.contextMenu(screen.getByText('pic.png'));
    expect(names()).toEqual(['Open', 'Copy path']);
  });

  it('supports keyboard navigation and Escape', () => {
    const h = setup();
    fireEvent.contextMenu(screen.getByText('Alpha'));
    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(h.onRename).toHaveBeenCalledWith(expect.objectContaining({ path: 'Alpha.md' }));

    fireEvent.contextMenu(screen.getByText('Alpha'));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('acts on the whole selection when right-clicking a selected item', () => {
    const h = setup();
    fireEvent.click(screen.getByText('Alpha'), { ctrlKey: true });
    fireEvent.click(screen.getByText('Beta'), { ctrlKey: true });
    fireEvent.contextMenu(screen.getByText('Beta'));
    expect(names()).toEqual(['Move 2 items to...', 'Move 2 items to Trash']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move 2 items to...' }));
    expect(h.onMoveTo).toHaveBeenCalledWith(['Alpha.md', 'Beta.md']);
  });

  it('is limited to Open and Copy path in read-only mode', () => {
    setup(true);
    fireEvent.contextMenu(screen.getByText('Alpha'));
    expect(names()).toEqual(['Open', 'Copy path']);
  });

  it('opens from the keyboard menu key for the active note', () => {
    setup();
    fireEvent.keyDown(window, { key: 'F10', shiftKey: true });
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });
});
