import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../api';
import { MaintenanceTab } from './MaintenanceTab';

vi.mock('../../api', () => ({
  api: {
    vaultMaintenanceInfo: vi.fn(),
    analyzeVaultSpace: vi.fn(),
    cleanupVault: vi.fn(),
    checkVaultConsistency: vi.fn(),
    fixVaultConsistency: vi.fn(),
    checkVaultIntegrity: vi.fn(),
    createNote: vi.fn(),
    listConvertibleImages: vi.fn(),
    replaceImageWithWebp: vi.fn(),
    listTrash: vi.fn(),
    listEmptyFolders: vi.fn(),
  },
}));

const mockedApi = vi.mocked(api);

const CONSISTENCY_REPORT = {
  broken_links_count: 1,
  broken_links: [{ source: 'Tour/Guide.md', target: 'Missing' }],
  missing_embeds_count: 0,
  missing_embeds: [],
  invalid_frontmatter_count: 0,
  invalid_frontmatter: [],
  duplicate_stems_count: 0,
  duplicate_stems: [],
  orphaned_notes_count: 0,
  orphaned_notes: [],
  orphaned_attachments_count: 0,
  orphaned_attachments: [],
  empty_folders_count: 0,
  empty_folders: [],
  index_drift_count: 0,
  index_drift: [],
};

describe('MaintenanceTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedApi.listTrash.mockResolvedValue({ items: [] });
    mockedApi.vaultMaintenanceInfo.mockResolvedValue({
      location: '/data/vaults/Sample',
      note_count: 12,
      attachment_count: 3,
      folder_count: 4,
      trash_count: 2,
      created_at: 1795910400,
      total_bytes: 20480,
      trash_bytes: 1024,
      last_indexed: 1798720000,
    });
  });

  it('runs space analysis and cleanup preview confirmation', async () => {
    const onReindex = vi.fn();
    mockedApi.analyzeVaultSpace.mockResolvedValue({
      total_bytes: 20480,
      categories: [
        { id: 'notes', bytes: 10240, count: 12 },
        { id: 'attachments', bytes: 9216, count: 3 },
        { id: 'trash', bytes: 1024, count: 2 },
        { id: 'metadata', bytes: 0, count: 0 },
        { id: 'other', bytes: 0, count: 0 },
      ],
      largest_notes: [{ path: 'Welcome.md', bytes: 2048 }],
      largest_attachments: [{ path: 'Attachments/pic.png', bytes: 8192 }],
    });
    mockedApi.cleanupVault.mockResolvedValue({
      trash_items_removed: 2,
      trash_bytes_freed: 1024,
      empty_folders_removed: ['Empty'],
      reindexed: true,
      note_count: 12,
    });

    render(<MaintenanceTab readOnly={false} onReindex={onReindex} />);

    // Vault info is now in VaultTab, not MaintenanceTab
    expect(screen.queryByText('Vault Info')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }));
    expect(await screen.findByText('Largest notes')).toBeInTheDocument();
    expect(screen.getByText('Welcome.md')).toBeInTheDocument();

    mockedApi.listEmptyFolders.mockResolvedValue({
      empty_folders: ['Empty'],
      count: 1,
    });
    const previewButtons = screen.getAllByRole('button', { name: 'Preview' });
    fireEvent.click(previewButtons[0]);
    expect(await screen.findByText('Empty/')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove 1 folder(s)' }));

    await waitFor(() => {
      expect(mockedApi.cleanupVault).toHaveBeenCalledWith({
        empty_trash: false,
        remove_empty_folders: true,
        reindex: false,
      });
    });
    expect(onReindex).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Removed 0 trash items (0 B), 1 empty folders.')).toBeInTheDocument();
  });

  it('scans consistency with clickable note links and checks integrity', async () => {
    const onOpenNote = vi.fn();
    mockedApi.checkVaultConsistency.mockResolvedValue({
      broken_links_count: 1,
      broken_links: [{ source: 'Tour/Guide.md', target: 'Missing' }],
      missing_embeds_count: 0,
      missing_embeds: [],
      invalid_frontmatter_count: 0,
      invalid_frontmatter: [],
      duplicate_stems_count: 0,
      duplicate_stems: [],
      orphaned_notes_count: 0,
      orphaned_notes: [],
      orphaned_attachments_count: 1,
      orphaned_attachments: [{ path: 'Attachments/unused.png', bytes: 2048 }],
      empty_folders_count: 0,
      empty_folders: [],
      index_drift_count: 0,
      index_drift: [],
    });
    mockedApi.checkVaultIntegrity.mockResolvedValue({
      ok: true,
      checked_files: 12,
      checked_at: 1798720000,
      issues: [],
    });

    render(
      <MaintenanceTab readOnly={false} onReindex={vi.fn()} onOpenNote={onOpenNote} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Scan' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tour/Guide.md' }));
    expect(onOpenNote).toHaveBeenCalledWith('Tour/Guide.md');

    fireEvent.click(screen.getByRole('button', { name: 'Check integrity' }));
    expect(await screen.findByText('All 12 files passed integrity checks.')).toBeInTheDocument();
  });

  it('creates the missing note for a broken link in the source folder', async () => {
    const onOpenNote = vi.fn();
    const onReindex = vi.fn();
    mockedApi.checkVaultConsistency.mockResolvedValue(CONSISTENCY_REPORT);
    mockedApi.createNote.mockResolvedValue({
      path: 'Tour/Missing.md',
      title: 'Missing',
      folder: 'Tour',
      content: '# Missing\n\n',
      frontmatter: {},
      tags: [],
      backlinks: [],
      outgoing: [],
      mtime: 1,
      size: 11,
    });

    render(
      <MaintenanceTab readOnly={false} onReindex={onReindex} onOpenNote={onOpenNote} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Scan' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create missing note Missing' }));

    await waitFor(() => {
      expect(mockedApi.createNote).toHaveBeenCalledWith('Tour/Missing.md', '# Missing\n\n');
    });
    expect(await screen.findByText('Created "Tour/Missing.md".')).toBeInTheDocument();
    expect(onReindex).toHaveBeenCalledTimes(1);
    expect(onOpenNote).toHaveBeenCalledWith('Tour/Missing.md');
    expect(screen.queryByRole('button', { name: 'Create missing note Missing' })).toBeNull();
  });

  it('shows a clear message when the target note already exists', async () => {
    mockedApi.checkVaultConsistency.mockResolvedValue(CONSISTENCY_REPORT);
    mockedApi.createNote.mockRejectedValue(new Error('Note already exists'));

    render(<MaintenanceTab readOnly={false} onReindex={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Scan' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create missing note Missing' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A note already exists at Tour/Missing.md.',
    );
  });

  it('hides create-note action on broken links in read-only vaults', async () => {
    mockedApi.checkVaultConsistency.mockResolvedValue(CONSISTENCY_REPORT);

    render(<MaintenanceTab readOnly onReindex={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Scan' }));
    expect(await screen.findByText('Broken wikilinks (1)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create missing note Missing' })).toBeNull();
  });

  it('scans convertible images and lets users toggle selection', async () => {
    mockedApi.listConvertibleImages.mockResolvedValue({
      images: [
        { path: 'Attachments/hero.png', name: 'hero.png', ext: '.png', size: 204800, ref_count: 2 },
        { path: 'Attachments/old.jpg', name: 'old.jpg', ext: '.jpg', size: 102400, ref_count: 0 },
      ],
      total_count: 2,
      total_bytes: 307200,
    });

    render(<MaintenanceTab readOnly={false} onReindex={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Scan images' }));
    expect(await screen.findByText('Attachments/hero.png')).toBeInTheDocument();
    expect(screen.getByText('Attachments/old.jpg')).toBeInTheDocument();
    expect(screen.getByText('Selected 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Convert 2 image(s)' })).toBeEnabled();

    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[checkboxes.length - 1]);
    expect(screen.getByText('Selected 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Convert 1 image(s)' })).toBeEnabled();
  });
});
