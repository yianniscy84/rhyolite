import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n, { setAppLanguage } from '../i18n';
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
  afterEach(async () => {
    await act(async () => {
      setAppLanguage('en');
      await i18n.changeLanguage('en');
    });
  });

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

  it('collapses and expands all folders when expandSignal changes', () => {
    const props = {
      nodes: TREE,
      activePath: 'Welcome.md',
      onSelectNote: vi.fn(),
      onCreateNote: vi.fn(),
      onCreateFolder: vi.fn(),
      onRename: vi.fn(),
      onDelete: vi.fn(),
      onMove: vi.fn(),
    };
    const { rerender } = render(<FileTree {...props} expandSignal={null} />);
    expect(screen.getByText('photo.jpg')).toBeInTheDocument();

    rerender(<FileTree {...props} expandSignal={{ mode: 'collapse', seq: 1 }} />);
    expect(screen.queryByText('photo.jpg')).not.toBeInTheDocument();

    rerender(<FileTree {...props} expandSignal={{ mode: 'expand', seq: 2 }} />);
    expect(screen.getByText('photo.jpg')).toBeInTheDocument();
  });

  it('shows translated action labels and the empty state', async () => {
    const props = {
      nodes: TREE,
      activePath: null,
      onSelectNote: vi.fn(),
      onCreateNote: vi.fn(),
      onCreateFolder: vi.fn(),
      onRename: vi.fn(),
      onDelete: vi.fn(),
      onMove: vi.fn(),
    };
    const { rerender } = render(<FileTree {...props} />);
    expect(screen.queryByTitle('Rename folder')).toBeNull();
    expect(screen.queryByTitle('Rename note')).toBeNull();
    fireEvent.contextMenu(screen.getByText('Welcome'));
    expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    await act(async () => {
      setAppLanguage('el');
      await i18n.changeLanguage('el');
    });
    rerender(<FileTree {...props} />);
    fireEvent.contextMenu(screen.getByText('Welcome'));
    expect(screen.getByRole('menuitem', { name: 'Μετονομασία' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.contextMenu(screen.getByText('Attachments'));
    expect(screen.getByRole('menuitem', { name: 'Νέα σημείωση εδώ' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    await act(async () => {
      setAppLanguage('en');
      await i18n.changeLanguage('en');
    });
    rerender(<FileTree {...props} nodes={[]} />);
    expect(
      screen.getByText('No notes yet. Create your first note to get started.'),
    ).toBeInTheDocument();
  });

  it('guards drag-and-drop moves and auto-expands the target folder', () => {
    const onMove = vi.fn();
    const tree: TreeNode[] = [
      {
        type: 'folder',
        name: 'Projects',
        path: 'Projects',
        children: [
          { type: 'folder', name: 'Sub', path: 'Projects/Sub', children: [] },
          { type: 'note', name: 'Plan', path: 'Projects/Plan.md' },
        ],
      },
      {
        type: 'folder',
        name: 'Archive',
        path: 'Archive',
        children: [{ type: 'note', name: 'Old', path: 'Archive/Old.md' }],
      },
      { type: 'note', name: 'Home', path: 'Home.md' },
    ];
    render(
      <FileTree
        nodes={tree}
        activePath={null}
        onSelectNote={vi.fn()}
        onCreateNote={vi.fn()}
        onCreateFolder={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onMove={onMove}
      />,
    );

    const dataTransfer = {
      data: {} as Record<string, string>,
      effectAllowed: '',
      dropEffect: '',
      types: ['text/rhyolite-path'],
      setData(type: string, value: string) {
        this.data[type] = value;
      },
      getData(type: string) {
        return this.data[type] ?? '';
      },
    };
    const row = (label: string) => {
      const el = screen.getByText(label).closest('[draggable="true"]');
      if (!el) throw new Error(`No draggable row for ${label}`);
      return el;
    };
    const drag = (label: string, target: string) => {
      fireEvent.dragStart(row(label), { dataTransfer });
      fireEvent.drop(row(target), { dataTransfer });
    };

    // Dropping a folder onto itself or a descendant is blocked
    drag('Projects', 'Projects');
    drag('Projects', 'Sub');
    expect(onMove).not.toHaveBeenCalled();

    // Dropping a note into its current folder is a no-op
    drag('Plan', 'Projects');
    expect(onMove).not.toHaveBeenCalled();

    // Collapse Archive, then drop Home on it: it moves and the folder expands
    fireEvent.click(screen.getByText('Archive'));
    expect(screen.queryByText('Old')).toBeNull();
    drag('Home', 'Archive');
    expect(onMove).toHaveBeenCalledWith('Home.md', 'Archive');
    expect(screen.getByText('Old')).toBeInTheDocument();
  });

  it('imports external files dropped on a folder row', () => {
    const onImportFiles = vi.fn();
    render(
      <FileTree
        nodes={TREE}
        activePath={null}
        onSelectNote={vi.fn()}
        onCreateNote={vi.fn()}
        onCreateFolder={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onMove={vi.fn()}
        onImportFiles={onImportFiles}
      />,
    );
    const file = new File(['# Hi'], 'Hi.md', { type: 'text/markdown' });
    const row = screen.getByText('Attachments').closest('[draggable="true"]') as HTMLElement;
    const dataTransfer = {
      files: [file],
      types: ['Files'],
      getData: () => '',
    };
    fireEvent.dragOver(row, { dataTransfer });
    fireEvent.drop(row, { dataTransfer });
    expect(onImportFiles).toHaveBeenCalledWith([file], 'Attachments');
  });

  it('reveals and expands a folder path when revealFolder changes', () => {
    const tree: TreeNode[] = [
      {
        type: 'folder',
        name: 'Projects',
        path: 'Projects',
        children: [
          {
            type: 'folder',
            name: 'Sub',
            path: 'Projects/Sub',
            children: [{ type: 'note', name: 'Deep', path: 'Projects/Sub/Deep.md' }],
          },
        ],
      },
    ];
    const props = {
      nodes: tree,
      activePath: null,
      onSelectNote: vi.fn(),
      onCreateNote: vi.fn(),
      onCreateFolder: vi.fn(),
      onRename: vi.fn(),
      onDelete: vi.fn(),
      onMove: vi.fn(),
    };
    const { rerender } = render(<FileTree {...props} expandSignal={{ mode: 'collapse', seq: 1 }} />);
    expect(screen.queryByText('Deep')).toBeNull();
    rerender(<FileTree {...props} revealFolder={{ path: 'Projects/Sub', seq: 1 }} />);
    expect(screen.getByText('Deep')).toBeInTheDocument();
  });

  it('auto-expands a collapsed folder after hovering for 600ms while dragging', () => {
    vi.useFakeTimers();
    try {
      const tree: TreeNode[] = [
        {
          type: 'folder',
          name: 'Archive',
          path: 'Archive',
          children: [{ type: 'note', name: 'Old', path: 'Archive/Old.md' }],
        },
        { type: 'note', name: 'Home', path: 'Home.md' },
      ];
      render(
        <FileTree
          nodes={tree}
          activePath={null}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onCreateFolder={vi.fn()}
          onRename={vi.fn()}
          onDelete={vi.fn()}
          onMove={vi.fn()}
        />,
      );
      fireEvent.click(screen.getByText('Archive'));
      expect(screen.queryByText('Old')).toBeNull();

      const dataTransfer = {
        data: {} as Record<string, string>,
        effectAllowed: '',
        dropEffect: '',
        types: ['text/rhyolite-path'],
        setData(type: string, value: string) {
          this.data[type] = value;
        },
        getData(type: string) {
          return this.data[type] ?? '';
        },
      };
      const archiveRow = screen
        .getByText('Archive')
        .closest('[draggable="true"]') as HTMLElement;
      const ev = new Event('dragover', { bubbles: true, cancelable: true });
      Object.assign(ev, { clientX: 80, clientY: 90, dataTransfer });
      act(() => {
        fireEvent(archiveRow, ev);
      });
      // Still collapsed before the delay ends
      act(() => {
        vi.advanceTimersByTime(599);
      });
      expect(screen.queryByText('Old')).toBeNull();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByText('Old')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('highlights the parent folder and shows a pill when hovering a file row', () => {
    const onMove = vi.fn();
    const tree: TreeNode[] = [
      {
        type: 'folder',
        name: 'Projects',
        path: 'Projects',
        children: [{ type: 'note', name: 'Plan', path: 'Projects/Plan.md' }],
      },
      { type: 'note', name: 'Home', path: 'Home.md' },
      { type: 'note', name: 'Other', path: 'Other.md' },
    ];
    render(
      <FileTree
        nodes={tree}
        activePath={null}
        onSelectNote={vi.fn()}
        onCreateNote={vi.fn()}
        onCreateFolder={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onMove={onMove}
      />,
    );

    const dataTransfer = {
      data: {} as Record<string, string>,
      effectAllowed: '',
      dropEffect: '',
      types: ['text/rhyolite-path'],
      setData(type: string, value: string) {
        this.data[type] = value;
      },
      getData(type: string) {
        return this.data[type] ?? '';
      },
    };
    const row = (label: string) => {
      const el = Array.from(document.querySelectorAll('[draggable="true"]')).find(
        (candidate) => candidate.textContent?.trim() === label,
      );
      if (!el) throw new Error(`No draggable row for ${label}`);
      return el;
    };

    const dragOver = (el: Element, x: number, y: number) => {
      const ev = new Event('dragover', { bubbles: true, cancelable: true });
      Object.assign(ev, { clientX: x, clientY: y, dataTransfer });
      fireEvent(el, ev);
    };

    // Hovering a note row targets its parent folder
    fireEvent.dragStart(row('Home'), { dataTransfer });
    dragOver(row('Plan'), 100, 200);
    const pill = screen.getByTestId('drag-target-pill');
    expect(pill).toHaveTextContent('Projects');
    expect(pill.style.left).toBe('112px');
    expect(pill.style.top).toBe('216px');
    expect((row('Projects') as HTMLElement).style.background).toBe('var(--bg-active)');

    fireEvent.drop(row('Plan'), { dataTransfer });
    expect(onMove).toHaveBeenCalledWith('Home.md', 'Projects');
    expect(screen.queryByTestId('drag-target-pill')).toBeNull();

    // Hovering a root note row targets the vault root
    fireEvent.dragStart(row('Plan'), { dataTransfer });
    dragOver(row('Other'), 50, 60);
    expect(screen.getByTestId('drag-target-pill')).toHaveTextContent('root');
    fireEvent.drop(row('Other'), { dataTransfer });
    expect(onMove).toHaveBeenLastCalledWith('Projects/Plan.md', '');
    expect(screen.queryByTestId('drag-target-pill')).toBeNull();
  });
});
