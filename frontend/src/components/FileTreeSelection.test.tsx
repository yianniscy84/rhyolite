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
  { type: 'note', name: 'Gamma', path: 'Gamma.md' },
];

function Harness(props: {
  readOnly?: boolean;
  onSelectNote?: (p: string) => void;
  onMoveSelected?: () => void;
  onTrashSelected?: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <FileTree
      nodes={TREE}
      activePath={null}
      readOnly={props.readOnly}
      onSelectNote={props.onSelectNote ?? vi.fn()}
      onCreateNote={vi.fn()}
      onCreateFolder={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onMove={vi.fn()}
      selectedPaths={selected}
      onSelectionChange={setSelected}
      onMoveSelected={props.onMoveSelected}
      onTrashSelected={props.onTrashSelected}
    />
  );
}

describe('FileTree multi-select', () => {
  it('toggles with Ctrl-click without opening the note', () => {
    const onSelectNote = vi.fn();
    render(<Harness onSelectNote={onSelectNote} />);
    fireEvent.click(screen.getByText('Alpha'), { ctrlKey: true });
    fireEvent.click(screen.getByText('Gamma'), { ctrlKey: true });
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    expect(onSelectNote).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Alpha'), { ctrlKey: true });
    expect(screen.getByText('1 selected')).toBeInTheDocument();
  });

  it('selects a visible range with Shift-click', () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('Alpha'), { ctrlKey: true });
    fireEvent.click(screen.getByText('Gamma'), { shiftKey: true });
    expect(screen.getByText('3 selected')).toBeInTheDocument();
  });

  it('clears the selection with Esc, the clear button, or a plain click', () => {
    const onSelectNote = vi.fn();
    render(<Harness onSelectNote={onSelectNote} />);
    fireEvent.click(screen.getByText('Alpha'), { ctrlKey: true });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('1 selected')).toBeNull();

    fireEvent.click(screen.getByText('Alpha'), { ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection (Esc)' }));
    expect(screen.queryByText('1 selected')).toBeNull();

    fireEvent.click(screen.getByText('Alpha'), { ctrlKey: true });
    fireEvent.click(screen.getByText('Beta'));
    expect(screen.queryByText('1 selected')).toBeNull();
    expect(onSelectNote).toHaveBeenCalledWith('Beta.md');
  });

  it('exposes Move and Trash actions on the selection bar', () => {
    const onMoveSelected = vi.fn();
    const onTrashSelected = vi.fn();
    render(<Harness onMoveSelected={onMoveSelected} onTrashSelected={onTrashSelected} />);
    fireEvent.click(screen.getByText('Alpha'), { ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: /Move/ }));
    fireEvent.click(screen.getByRole('button', { name: /Trash/ }));
    expect(onMoveSelected).toHaveBeenCalledTimes(1);
    expect(onTrashSelected).toHaveBeenCalledTimes(1);
  });

  it('does not select in read-only mode', () => {
    const onSelectNote = vi.fn();
    render(<Harness readOnly onSelectNote={onSelectNote} />);
    fireEvent.click(screen.getByText('Alpha'), { ctrlKey: true });
    expect(screen.queryByText('1 selected')).toBeNull();
    expect(onSelectNote).toHaveBeenCalledWith('Alpha.md');
  });
});
