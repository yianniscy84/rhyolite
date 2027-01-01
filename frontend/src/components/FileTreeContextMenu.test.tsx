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

const TEMPLATES = [{ title: 'Meeting', path: 'Templates/Meeting.md' }];

function setup(readOnly = false, nodes: TreeNode[] = TREE) {
  const handlers = {
    onSelectNote: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onIgnoreFolder: vi.fn(),
    onMoveTo: vi.fn(),
    onCopyPath: vi.fn(),
    onTrashSelected: vi.fn(),
    onCreateNote: vi.fn(),
    onCreateFolder: vi.fn(),
    onCreateFromTemplate: vi.fn(),
    onOpenDailyNote: vi.fn(),
    onCollapseAllFolders: vi.fn(),
  };
  function Harness() {
    const [selected, setSelected] = useState<string[]>([]);
    return (
      <FileTree
        nodes={nodes}
        activePath="Alpha.md"
        readOnly={readOnly}
        templates={TEMPLATES}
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

  it('creates a note from a template inside a folder', () => {
    const h = setup();
    fireEvent.contextMenu(screen.getByText('Projects'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'New note from template here' }));
    expect(screen.getByRole('menu', { name: 'Templates' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Meeting' }));
    expect(h.onCreateFromTemplate).toHaveBeenCalledWith(TEMPLATES[0], 'Projects');
  });

  it('shows create and utility actions on the empty tree area', () => {
    const h = setup();
    fireEvent.contextMenu(screen.getByTestId('file-tree'));
    expect(names()).toEqual([
      'New note',
      'New folder',
      'New note from template',
      "Today's daily note",
      'Collapse all folders',
    ]);

    fireEvent.click(screen.getByRole('menuitem', { name: 'New note' }));
    expect(h.onCreateNote).toHaveBeenCalledWith();

    fireEvent.contextMenu(screen.getByTestId('file-tree'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'New folder' }));
    expect(h.onCreateFolder).toHaveBeenCalledWith();

    fireEvent.contextMenu(screen.getByTestId('file-tree'));
    fireEvent.click(screen.getByRole('menuitem', { name: "Today's daily note" }));
    expect(h.onOpenDailyNote).toHaveBeenCalledTimes(1);

    fireEvent.contextMenu(screen.getByTestId('file-tree'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Collapse all folders' }));
    expect(h.onCollapseAllFolders).toHaveBeenCalledTimes(1);
  });

  it('opens the template picker from the empty tree menu', () => {
    const h = setup();
    fireEvent.contextMenu(screen.getByTestId('file-tree'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'New note from template' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Meeting' }));
    expect(h.onCreateFromTemplate).toHaveBeenCalledWith(TEMPLATES[0], undefined);
  });

  it('shows empty-area actions on an empty vault', () => {
    const h = setup(false, []);
    expect(screen.getByText('No notes yet. Create your first note to get started.')).toBeInTheDocument();
    fireEvent.contextMenu(screen.getByTestId('file-tree-empty'));
    expect(names()).toContain('New note');
    fireEvent.click(screen.getByRole('menuitem', { name: 'New note' }));
    expect(h.onCreateNote).toHaveBeenCalledTimes(1);
  });
});
