import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { OpenFolderModal } from './OpenFolderModal';

const listing = {
  path: '/data',
  parent: '/',
  looks_like_vault: true,
  entries: [{ name: 'Notes', path: '/data/Notes' }],
};

describe('OpenFolderModal', () => {
  afterEach(() => vi.restoreAllMocks());

  it('browses folders and opens the typed path', async () => {
    const browse = vi
      .spyOn(api, 'browseFolders')
      .mockResolvedValueOnce(listing)
      .mockResolvedValueOnce({ ...listing, path: '/data/Notes', parent: '/data', entries: [] });
    const onOpen = vi.fn().mockResolvedValue(undefined);
    render(<OpenFolderModal open onClose={vi.fn()} onOpen={onOpen} />);

    await waitFor(() => expect(screen.getByText('Notes')).toBeInTheDocument());
    expect(screen.getByText('This folder contains notes')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Notes'));
    await waitFor(() =>
      expect(screen.getByLabelText('Folder path on the server')).toHaveValue('/data/Notes'),
    );
    expect(browse).toHaveBeenLastCalledWith('/data/Notes');

    fireEvent.click(screen.getByRole('button', { name: 'Open this folder' }));
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith('/data/Notes'));
  });

  it('shows the error when opening fails', async () => {
    vi.spyOn(api, 'browseFolders').mockResolvedValue(listing);
    const onOpen = vi.fn().mockRejectedValue(new Error('Folder does not exist'));
    render(<OpenFolderModal open onClose={vi.fn()} onOpen={onOpen} />);
    await waitFor(() => expect(screen.getByText('Notes')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Folder path on the server'), {
      target: { value: '/nope' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open this folder' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Folder does not exist');
  });
});
