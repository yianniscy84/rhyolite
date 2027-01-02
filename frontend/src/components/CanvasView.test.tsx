import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { CanvasView } from './CanvasView';

vi.mock('../api', () => ({
  api: {
    getCanvas: vi.fn(),
    saveCanvas: vi.fn(),
    getNote: vi.fn(),
  },
}));

const mockedApi = vi.mocked(api);

describe('CanvasView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedApi.saveCanvas.mockResolvedValue({ path: 'Test.canvas', mtime: 2 });
    mockedApi.getNote.mockResolvedValue({
      path: 'Notes/Plan.md',
      title: 'Plan',
      folder: 'Notes',
      content: '---\nstatus: draft\ntags:\n  - work\n---\n\n# Plan Heading\n\nBody paragraph here.',
      mtime: 1,
      size: 72,
      frontmatter: { status: 'draft', tags: ['work'] },
      tags: ['work'],
      outgoing: [],
      backlinks: [],
    });
  });

  it('loads nodes, opens a note card, and adds a new text card', async () => {
    mockedApi.getCanvas.mockResolvedValue({
      path: 'Test.canvas',
      mtime: 1,
      nodes: [
        { id: 'n1', type: 'text', x: 0, y: 0, width: 240, height: 120, text: 'Hello board' },
        { id: 'n2', type: 'file', x: 300, y: 0, width: 240, height: 120, file: 'Notes/Plan.md' },
      ],
      edges: [{ id: 'e1', fromNode: 'n1', toNode: 'n2', toEnd: 'arrow' }],
    });
    const onOpenNote = vi.fn();

    render(
      <CanvasView
        path="Test.canvas"
        notes={[{ path: 'Notes/Plan.md', title: 'Plan', folder: 'Notes', tags: [], aliases: [], mtime: 1 }]}
        theme="dark"
        readOnly={false}
        onOpenNote={onOpenNote}
      />,
    );

    await waitFor(() => expect(screen.getByText('Hello board')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('Plan Heading')).toBeInTheDocument());
    expect(screen.queryByText('draft')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Properties \(2\)/i }));
    expect(screen.getByText('draft')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Open note/i }));
    expect(onOpenNote).toHaveBeenCalledWith('Notes/Plan.md');

    fireEvent.contextMenu(screen.getByTestId('canvas-surface'), { clientX: 120, clientY: 120 });
    fireEvent.click(screen.getByRole('menuitem', { name: /Add card/i }));
    await waitFor(() => expect(mockedApi.saveCanvas).toHaveBeenCalled(), { timeout: 2000 });
  });

  it('shows an error message when loading fails', async () => {
    mockedApi.getCanvas.mockRejectedValue(new Error('Invalid JSON in canvas'));

    render(
      <CanvasView
        path="Broken.canvas"
        notes={[]}
        theme="dark"
        readOnly={false}
        onOpenNote={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByText('Invalid JSON in canvas')).toBeInTheDocument());
  });
});
