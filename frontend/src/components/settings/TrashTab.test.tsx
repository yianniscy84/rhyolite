import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../api';
import { TrashTab } from './TrashTab';

vi.mock('../../api', () => ({
  api: {
    listTrash: vi.fn(),
    restoreTrash: vi.fn(),
    emptyTrash: vi.fn(),
    purgeTrash: vi.fn(),
  },
}));

const mockedApi = vi.mocked(api);

const ITEMS = [
  { name: 'Old.md', display_path: 'Old.md', type: 'file' as const, size: 10, deleted_at: 1 },
  { name: 'New.md', display_path: 'New.md', type: 'file' as const, size: 10, deleted_at: 2 },
];

describe('TrashTab retention', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedApi.listTrash.mockResolvedValue({ items: ITEMS });
  });

  it('previews old items and only deletes after confirmation', async () => {
    mockedApi.purgeTrash.mockResolvedValueOnce({ count: 1, size: 2048, dry_run: true });
    mockedApi.purgeTrash.mockResolvedValueOnce({ count: 1, size: 2048, dry_run: false });
    render(<TrashTab readOnly={false} onReindex={() => {}} />);
    await screen.findByText('Old.md');

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => expect(mockedApi.purgeTrash).toHaveBeenCalledWith(30, true));
    expect(mockedApi.purgeTrash).toHaveBeenCalledTimes(1);

    mockedApi.listTrash.mockResolvedValue({ items: [ITEMS[1]] });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(mockedApi.purgeTrash).toHaveBeenCalledWith(30, false));
    await waitFor(() => expect(screen.queryByText('Old.md')).toBeNull());
  });

  it('disables preview for invalid day counts and hides retention in read-only mode', async () => {
    const { unmount } = render(<TrashTab readOnly={false} onReindex={() => {}} />);
    await screen.findByText('Old.md');
    fireEvent.change(screen.getByLabelText('Delete items older than'), { target: { value: '0' } });
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled();
    unmount();

    render(<TrashTab readOnly onReindex={() => {}} />);
    await screen.findByText('Old.md');
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
  });
});
