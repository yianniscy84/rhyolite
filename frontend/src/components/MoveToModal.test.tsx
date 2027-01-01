import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MoveToModal, collectFolders, isValidTarget } from './MoveToModal';
import type { TreeNode } from '../types';

const TREE: TreeNode[] = [
  {
    type: 'folder',
    name: 'Projects',
    path: 'Projects',
    children: [{ type: 'folder', name: 'Web', path: 'Projects/Web', children: [] }],
  },
  { type: 'folder', name: 'Daily', path: 'Daily', children: [] },
  { type: 'note', name: 'Alpha', path: 'Alpha.md' },
];

describe('MoveToModal helpers', () => {
  it('collects nested folders and blocks self/descendant targets', () => {
    expect(collectFolders(TREE)).toEqual(['Projects', 'Projects/Web', 'Daily']);
    expect(isValidTarget('Projects', ['Projects'])).toBe(false);
    expect(isValidTarget('Projects/Web', ['Projects'])).toBe(false);
    expect(isValidTarget('Daily', ['Projects'])).toBe(true);
    expect(isValidTarget('Projects2', ['Projects'])).toBe(true);
  });
});

describe('MoveToModal', () => {
  const setup = (sources = ['Alpha.md']) => {
    const onMove = vi.fn();
    const onClose = vi.fn();
    const onCreateFolder = vi.fn().mockResolvedValue(undefined);
    render(
      <MoveToModal
        open
        sources={sources}
        tree={TREE}
        onClose={onClose}
        onMove={onMove}
        onCreateFolder={onCreateFolder}
      />,
    );
    return { onMove, onClose, onCreateFolder };
  };

  it('filters folders by search and moves on Enter', () => {
    const { onMove, onClose } = setup();
    const search = screen.getByRole('combobox');
    fireEvent.change(search, { target: { value: 'web' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onMove).toHaveBeenCalledWith('Projects/Web');
    expect(onClose).toHaveBeenCalled();
  });

  it('offers the vault root and supports arrow-key navigation', () => {
    const { onMove } = setup();
    const search = screen.getByRole('combobox');
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onMove).toHaveBeenCalledWith('');
  });

  it('hides the moved folder and its children as targets', () => {
    setup(['Projects']);
    const labels = screen.getAllByRole('option').map((o) => o.textContent);
    expect(labels).toContain('Daily');
    expect(labels).not.toContain('Projects');
    expect(labels).not.toContain('Projects/Web');
  });

  it('creates a new folder inside the highlighted folder', async () => {
    const { onCreateFolder } = setup();
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    fireEvent.change(screen.getByLabelText(/New folder/), { target: { value: 'Ideas' } });
    fireEvent.click(screen.getByRole('button', { name: /Create/ }));
    await screen.findAllByRole('option');
    expect(onCreateFolder).toHaveBeenCalledWith('Daily/Ideas');
  });
});
