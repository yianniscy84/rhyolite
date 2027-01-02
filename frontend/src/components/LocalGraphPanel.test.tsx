import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  LOCAL_GRAPH_STORAGE_KEY,
  LocalGraphPanel,
  loadLocalGraphPrefs,
} from './LocalGraphPanel';
import { api } from '../api';

vi.mock('../api', () => ({
  api: {
    graph: vi.fn(),
  },
}));

const mockedGraph = vi.mocked(api.graph);

describe('LocalGraphPanel', () => {
  beforeEach(() => {
    localStorage.clear();
    mockedGraph.mockReset();
    mockedGraph.mockResolvedValue({
      nodes: [
        { id: 'A.md', title: 'Alpha', folder: '', tags: [], degree: 1 },
        { id: 'B.md', title: 'Beta', folder: '', tags: [], degree: 1 },
      ],
      edges: [{ source: 'A.md', target: 'B.md' }],
    });
    // Minimal 2D canvas stub for jsdom
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      globalAlpha: 1,
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 1,
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  it('shows empty prompt when no active note is selected', () => {
    render(
      <LocalGraphPanel activePath={null} theme="dark" onSelectNote={vi.fn()} />,
    );
    expect(screen.getByText('Select a note to see its local connections.')).toBeTruthy();
    expect(mockedGraph).not.toHaveBeenCalled();
  });

  it('fetches local graph and persists collapse toggle', async () => {
    render(
      <LocalGraphPanel activePath="A.md" theme="dark" onSelectNote={vi.fn()} />,
    );

    await waitFor(() => expect(mockedGraph).toHaveBeenCalledWith('A.md', 1));

    fireEvent.click(screen.getByRole('button', { name: 'Toggle local graph' }));
    expect(loadLocalGraphPrefs().open).toBe(false);
    expect(JSON.parse(localStorage.getItem(LOCAL_GRAPH_STORAGE_KEY) || '{}').open).toBe(false);
  });

  it('updates depth and direction filters from settings popover', async () => {
    const onOpenFullGraph = vi.fn();
    render(
      <LocalGraphPanel
        activePath="A.md"
        theme="dark"
        onSelectNote={vi.fn()}
        onOpenFullGraph={onOpenFullGraph}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Local graph settings' }));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    await waitFor(() => expect(mockedGraph).toHaveBeenCalledWith('A.md', 2));

    fireEvent.click(screen.getByLabelText('Outgoing links'));
    expect(loadLocalGraphPrefs().outgoing).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Open full graph' }));
    expect(onOpenFullGraph).toHaveBeenCalledTimes(1);
  });
});
