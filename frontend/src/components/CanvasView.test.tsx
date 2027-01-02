import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { CanvasView } from './CanvasView';

vi.mock('../api', () => ({
  api: {
    getCanvas: vi.fn(),
    saveCanvas: vi.fn(),
  },
}));

const mockedApi = vi.mocked(api);

describe('CanvasView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedApi.saveCanvas.mockResolvedValue({ path: 'Test.canvas', mtime: 2 });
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
    fireEvent.click(screen.getByRole('button', { name: /Open note/i }));
    expect(onOpenNote).toHaveBeenCalledWith('Notes/Plan.md');

    fireEvent.click(screen.getByRole('button', { name: /Add card/i }));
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
