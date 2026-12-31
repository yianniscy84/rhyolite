import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { SettingsModal } from './SettingsModal';
import { DEFAULT_SETTINGS } from '../utils/settings';

vi.mock('../api', () => ({
  api: {
    listUsers: vi.fn(),
    createUser: vi.fn(),
    updateUser: vi.fn(),
    deleteUser: vi.fn(),
    updateAuthSettings: vi.fn(),
    listTrash: vi.fn(),
    restoreTrash: vi.fn(),
    emptyTrash: vi.fn(),
    importVaultZip: vi.fn(),
  },
}));

describe('SettingsModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listUsers).mockResolvedValue({
      users: [{ username: 'admin', role: 'admin', vault_dir: '', created_at: 1700000000 }],
    });
    vi.mocked(api.listTrash).mockResolvedValue({
      items: [],
    });
  });

  it('updates display name, color palette, and closes on Escape', () => {
    const onUpdate = vi.fn();
    const onClose = vi.fn();
    const onReset = vi.fn();

    render(
      <SettingsModal
        open
        settings={DEFAULT_SETTINGS}
        noteCount={20}
        authUser="admin"
        authRole="admin"
        authEnabled
        allowRegistration={false}
        readOnly={false}
        reindexing={false}
        onClose={onClose}
        onUpdate={onUpdate}
        onReset={onReset}
        onReindex={vi.fn()}
        onAuthChange={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Yiannis' } });
    expect(onUpdate).toHaveBeenCalledWith({ displayName: 'Yiannis' });

    fireEvent.click(screen.getByRole('button', { name: 'Emerald' }));
    expect(onUpdate).toHaveBeenCalledWith({ palette: 'emerald' });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('manages registration toggle, disabling login, and user management in Security tab', async () => {
    const onAuthChange = vi.fn();
    vi.mocked(api.updateAuthSettings).mockResolvedValue({
      enabled: true,
      authenticated: true,
      username: 'admin',
      role: 'admin',
      allow_registration: true,
    });
    vi.mocked(api.createUser).mockResolvedValue({
      user: { username: 'bob', role: 'member', vault_dir: 'bob', created_at: 1700000001 },
      users: [
        { username: 'admin', role: 'admin', vault_dir: '', created_at: 1700000000 },
        { username: 'bob', role: 'member', vault_dir: 'bob', created_at: 1700000001 },
      ],
    });
    vi.mocked(api.deleteUser).mockResolvedValue({
      users: [{ username: 'admin', role: 'admin', vault_dir: '', created_at: 1700000000 }],
    });

    render(
      <SettingsModal
        open
        settings={DEFAULT_SETTINGS}
        noteCount={20}
        authUser="admin"
        authRole="admin"
        authEnabled
        allowRegistration={false}
        readOnly={false}
        reindexing={false}
        onClose={vi.fn()}
        onUpdate={vi.fn()}
        onReset={vi.fn()}
        onReindex={vi.fn()}
        onAuthChange={onAuthChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Security' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Remove admin' })).toBeInTheDocument();
    });

    // Requires password confirmation to turn off login
    fireEvent.click(screen.getByRole('button', { name: 'Turn off login' }));
    expect(screen.getByText('Enter your current password to turn authentication off.')).toBeInTheDocument();

    // Toggle allow registration
    fireEvent.click(screen.getByRole('button', { name: 'Allow registration' }));
    await waitFor(() => {
      expect(api.updateAuthSettings).toHaveBeenCalledWith({ allow_registration: true });
      expect(onAuthChange).toHaveBeenCalled();
    });

    // Add a user with custom vault subfolder
    fireEvent.change(screen.getByPlaceholderText('Username'), { target: { value: 'bob' } });
    fireEvent.change(screen.getByPlaceholderText('Password (6+ chars)'), {
      target: { value: 'bob-secret' },
    });
    fireEvent.change(screen.getByPlaceholderText('Vault subfolder (default: username)'), {
      target: { value: 'bob' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => {
      expect(api.createUser).toHaveBeenCalledWith('bob', 'bob-secret', 'member', 'bob');
      expect(screen.getByText('bob')).toBeInTheDocument();
    });

    // Remove user
    fireEvent.click(screen.getByRole('button', { name: 'Remove bob' }));
    await waitFor(() => {
      expect(api.deleteUser).toHaveBeenCalledWith('bob');
    });
  });

  it('restores items from Trash and shows Export backup link in Vault tab', async () => {
    const onReindex = vi.fn();
    vi.mocked(api.listTrash).mockResolvedValue({
      items: [
        {
          name: 'Notes__Old.md',
          display_path: 'Notes/Old.md',
          type: 'file',
          size: 120,
          deleted_at: 1700000000,
        },
      ],
    });
    vi.mocked(api.restoreTrash).mockResolvedValue({ restored: 'Notes/Old.md' });

    render(
      <SettingsModal
        open
        settings={DEFAULT_SETTINGS}
        noteCount={5}
        authUser="admin"
        authRole="admin"
        authEnabled
        allowRegistration={false}
        readOnly={false}
        reindexing={false}
        onClose={vi.fn()}
        onUpdate={vi.fn()}
        onReset={vi.fn()}
        onReindex={onReindex}
        onAuthChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Vault' }));
    await waitFor(() => {
      expect(screen.getByText('Notes/Old.md')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Restore Notes/Old.md' }));
    await waitFor(() => {
      expect(api.restoreTrash).toHaveBeenCalledWith('Notes__Old.md');
      expect(onReindex).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Backup' }));
    expect(screen.getByRole('link', { name: 'Export .zip' })).toHaveAttribute(
      'href',
      '/api/vaults/export',
    );
    expect(screen.getByText(/Overwrite is enabled/i)).toBeInTheDocument();

    vi.mocked(api.importVaultZip).mockResolvedValue({
      vault: 'ImportedVault',
      created_vault: true,
      imported: 3,
      overwritten: 0,
      skipped: 1,
      rejected: 0,
      stripped_root: 'MyNotes',
      warnings: [],
    });
    fireEvent.change(screen.getByLabelText('Import destination'), { target: { value: 'new' } });
    fireEvent.change(screen.getByLabelText('New vault name'), { target: { value: 'ImportedVault' } });
    const zipFile = new File(['zip'], 'backup.zip', { type: 'application/zip' });
    fireEvent.change(screen.getByLabelText('Import zip archive'), {
      target: { files: [zipFile] },
    });
    await waitFor(() => {
      expect(api.importVaultZip).toHaveBeenCalledWith(zipFile, {
        target: 'new',
        vaultName: 'ImportedVault',
        conflict: 'overwrite',
        stripRoot: true,
      });
      expect(screen.getByText(/Imported into new vault "ImportedVault": 3 added, 0 overwritten, 1 skipped/i)).toBeInTheDocument();
    });
    expect(onReindex).toHaveBeenCalledTimes(2);
  });

  it('renders nothing when closed', () => {
    const { container } = render(
      <SettingsModal
        open={false}
        settings={DEFAULT_SETTINGS}
        noteCount={0}
        authUser={null}
        authRole={null}
        authEnabled={false}
        allowRegistration={false}
        readOnly={false}
        reindexing={false}
        onClose={vi.fn()}
        onUpdate={vi.fn()}
        onReset={vi.fn()}
        onReindex={vi.fn()}
        onAuthChange={vi.fn()}
      />,
    );
    expect(container.innerHTML).toBe('');
  });
});
