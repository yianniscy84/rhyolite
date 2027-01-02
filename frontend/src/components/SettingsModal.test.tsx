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
    getVaultPermissions: vi.fn(),
    updateVaultPermissions: vi.fn(),
    listTrash: vi.fn(),
    restoreTrash: vi.fn(),
    emptyTrash: vi.fn(),
    importVaultZip: vi.fn(),
    vaultMaintenanceInfo: vi.fn(),
  },
}));

const BASE_VAULTS = [
  { name: 'Family', active: true, note_count: 12, nickname: 'Home Notes', external: false },
  { name: 'Work', active: false, note_count: 8, external: true, path: '/external/work' },
];

function renderSettings(overrides: Partial<Parameters<typeof SettingsModal>[0]> = {}) {
  const props: Parameters<typeof SettingsModal>[0] = {
    open: true,
    settings: DEFAULT_SETTINGS,
    noteCount: 20,
    templates: [],
    activeVault: 'Family',
    vaults: BASE_VAULTS,
    multiVault: true,
    authUser: 'admin',
    authRole: 'admin',
    authEnabled: true,
    allowRegistration: false,
    readOnly: false,
    reindexing: false,
    onClose: vi.fn(),
    onUpdate: vi.fn(),
    onReset: vi.fn(),
    onReindex: vi.fn(),
    onSelectVault: vi.fn(),
    onCreateVault: vi.fn(),
    onRenameVault: vi.fn(),
    onCloseVault: vi.fn(),
    onOpenVaultFolder: vi.fn(),
    onDeleteVault: vi.fn(),
    onAuthChange: vi.fn(),
    ...overrides,
  };
  return { ...render(<SettingsModal {...props} />), props };
}

describe('SettingsModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listUsers).mockResolvedValue({
      users: [{ username: 'admin', role: 'admin', vault_dir: '', created_at: 1700000000 }],
    });
    vi.mocked(api.getVaultPermissions).mockResolvedValue({
      multi_vault: true,
      vaults: ['Family', 'Private'],
      users: [{ username: 'bob', role: 'member' }],
      rules: {
        Family: { default: 'read', users: { bob: 'write' } },
        Private: { default: 'none', users: {} },
      },
    });
    vi.mocked(api.listTrash).mockResolvedValue({
      items: [],
    });
    vi.mocked(api.vaultMaintenanceInfo).mockResolvedValue({
      location: '/data/vaults/Family',
      note_count: 12,
      attachment_count: 3,
      folder_count: 4,
      trash_count: 1,
      created_at: 1795910400,
      total_bytes: 20480,
      trash_bytes: 1024,
      last_indexed: 1798720000,
    });
  });

  it('updates color palette and default view mode in Appearance, searches settings, and closes on Escape', async () => {
    const { props } = renderSettings();

    await waitFor(() => {
      expect(api.listTrash).toHaveBeenCalled();
    });

    // Active vault label shown in sidebar group
    expect(screen.getByText('Home Notes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Emerald' }));
    expect(props.onUpdate).toHaveBeenCalledWith({ palette: 'emerald' });

    fireEvent.click(screen.getByRole('button', { name: 'Espresso' }));
    expect(props.onUpdate).toHaveBeenCalledWith({ surface: 'espresso' });

    fireEvent.click(screen.getByRole('button', { name: 'Layout' }));
    fireEvent.change(screen.getByLabelText('Default view mode'), {
      target: { value: 'preview' },
    });
    expect(props.onUpdate).toHaveBeenCalledWith({ defaultViewMode: 'preview' });

    // Scoped reset defaults with confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Reset device defaults' }));
    expect(screen.getByText('Reset all device preferences to defaults?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(props.onReset).toHaveBeenCalledWith('device');

    fireEvent.change(screen.getByPlaceholderText('Search settings...'), {
      target: { value: 'backup' },
    });
    expect(screen.getByRole('button', { name: 'Backup' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Appearance' })).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('shows vault info, identity, and lifecycle actions in Vault tab', async () => {
    const { props } = renderSettings({ initialTab: 'vault' });

    expect(await screen.findByText('/data/vaults/Family')).toBeInTheDocument();
    expect(screen.getByText('12 notes, 3 attachments, 4 folders')).toBeInTheDocument();
    expect(screen.getByText('Managed vault')).toBeInTheDocument();

    // User display name belongs in Account & Security, not Vault
    expect(screen.queryByLabelText('Display name')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Vault nickname'), { target: { value: 'Home' } });
    expect(props.onUpdate).toHaveBeenCalledWith({ vaultNickname: 'Home' });

    fireEvent.change(screen.getByLabelText('Switch vault'), { target: { value: 'Work' } });
    expect(props.onSelectVault).toHaveBeenCalledWith('Work');

    fireEvent.click(screen.getByRole('button', { name: 'Rename vault' }));
    expect(props.onRenameVault).toHaveBeenCalledWith('Family');

    fireEvent.click(screen.getByRole('button', { name: 'Close vault' }));
    expect(props.onCloseVault).toHaveBeenCalledWith('Family');

    fireEvent.click(screen.getByRole('button', { name: 'Delete vault' }));
    expect(props.onDeleteVault).toHaveBeenCalledWith('Family');

    fireEvent.click(screen.getByRole('button', { name: 'New vault' }));
    expect(props.onCreateVault).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));
    expect(props.onOpenVaultFolder).toHaveBeenCalledTimes(1);

    // Scoped reset defaults for vault
    fireEvent.click(screen.getByRole('button', { name: 'Reset vault defaults' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(props.onReset).toHaveBeenCalledWith('vault');
  });

  it('manages account, authentication, and users/permissions in split Access tabs', async () => {
    const onAuthChange = vi.fn();
    vi.mocked(api.updateAuthSettings).mockResolvedValue({
      enabled: true,
      authenticated: true,
      username: 'admin',
      role: 'admin',
      allow_registration: true,
    });
    vi.mocked(api.updateVaultPermissions).mockResolvedValue({
      multi_vault: true,
      vaults: ['Family', 'Private'],
      users: [{ username: 'bob', role: 'member' }],
      rules: {
        Family: { default: 'read', users: { bob: 'read' } },
        Private: { default: 'none', users: {} },
      },
    });
    vi.mocked(api.deleteUser).mockResolvedValue({
      users: [{ username: 'admin', role: 'admin', vault_dir: '', created_at: 1700000000 }],
    });

    const { props } = renderSettings({ onAuthChange });

    // Account tab
    fireEvent.click(screen.getByRole('button', { name: 'Account' }));
    expect(screen.queryByRole('button', { name: /Reset/i })).not.toBeInTheDocument();
    expect(screen.getByText('Signed in as admin')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Yiannis' } });
    expect(props.onUpdate).toHaveBeenCalledWith({ displayName: 'Yiannis' });

    // Authentication tab (admin)
    fireEvent.click(screen.getByRole('button', { name: 'Authentication' }));
    expect(screen.queryByRole('button', { name: /Reset/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Turn off login' }));
    expect(screen.getByText('Enter your current password to turn authentication off.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Allow registration' }));
    await waitFor(() => {
      expect(api.updateAuthSettings).toHaveBeenCalledWith({ allow_registration: true });
      expect(onAuthChange).toHaveBeenCalled();
    });

    // Users & Permissions tab (admin)
    fireEvent.click(screen.getByRole('button', { name: 'Users & Permissions' }));
    expect(screen.queryByRole('button', { name: /Reset/i })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Remove admin' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Edit admin' }));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Save' }).length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByLabelText('Family access for bob')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText('Family access for bob'), {
      target: { value: 'read' },
    });
    await waitFor(() => {
      expect(api.updateVaultPermissions).toHaveBeenCalledWith('Family', {
        default: 'read',
        users: { bob: 'read' },
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove admin' }));
    await waitFor(() => {
      expect(api.deleteUser).toHaveBeenCalledWith('admin');
    });
  });

  it('hides admin Access tabs for non-admin members', () => {
    renderSettings({ authRole: 'member', authUser: 'bob', authEnabled: true });
    expect(screen.getByRole('button', { name: 'Account' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Authentication' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Users & Permissions' })).not.toBeInTheDocument();
  });

  it('keeps admin Access tabs visible when authentication is disabled', () => {
    renderSettings({ authEnabled: false, authUser: null, authRole: null });
    expect(screen.getByRole('button', { name: 'Account' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Authentication' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Users & Permissions' })).toBeInTheDocument();
  });

  it('restores items from dedicated Trash tab and exports/imports in Backup tab', async () => {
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

    renderSettings({ noteCount: 5, onReindex });

    fireEvent.click(screen.getByRole('button', { name: /Trash/i }));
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

  it('adds and removes ignored folders in the File Tree tab', async () => {
    const onUpdate = vi.fn();
    const { rerender, props } = renderSettings({
      noteCount: 5,
      authUser: null,
      authRole: null,
      authEnabled: false,
      onUpdate,
    });

    fireEvent.click(screen.getByRole('button', { name: 'File Tree' }));
    const input = await screen.findByLabelText('Ignored folders');
    fireEvent.change(input, { target: { value: '/_gsdata_/' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onUpdate).toHaveBeenCalledWith({ ignoredFolders: ['_gsdata_'] });

    rerender(
      <SettingsModal
        {...props}
        settings={{ ...DEFAULT_SETTINGS, ignoredFolders: ['_gsdata_'] }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove ignored folder _gsdata_' }));
    expect(onUpdate).toHaveBeenCalledWith({ ignoredFolders: [] });
  });

  it('renders nothing when closed', () => {
    const { container } = renderSettings({ open: false, noteCount: 0 });
    expect(container.innerHTML).toBe('');
  });
});
