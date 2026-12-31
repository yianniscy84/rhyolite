import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VaultSwitcher } from './VaultSwitcher';

describe('VaultSwitcher', () => {
  it('opens dropdown, switches vaults, triggers hover actions, and reopens closed vaults', () => {
    const onSelect = vi.fn();
    const onCreate = vi.fn();
    const onRename = vi.fn();
    const onClose = vi.fn();
    const onReopen = vi.fn();
    const onDelete = vi.fn();

    render(
      <VaultSwitcher
        activeVault="Sample"
        vaults={[
          { name: 'Sample', active: true, note_count: 20 },
          { name: 'Work', active: false, note_count: 5 },
        ]}
        hiddenVaults={['Archive']}
        multiVault
        readOnly={false}
        dropUp
        onSelect={onSelect}
        onCreate={onCreate}
        onRename={onRename}
        onClose={onClose}
        onReopen={onReopen}
        onDelete={onDelete}
      />,
    );

    // Open dropdown
    fireEvent.click(screen.getByRole('button', { name: /Sample/i }));
    expect(screen.getByText('Work')).toBeInTheDocument();
    expect(screen.getByText('Closed (1)')).toBeInTheDocument();

    // Switch to Work
    fireEvent.click(screen.getByText('Work'));
    expect(onSelect).toHaveBeenCalledWith('Work');

    // Reopen dropdown and trigger Rename on Work
    fireEvent.click(screen.getByRole('button', { name: /Sample/i }));
    fireEvent.click(screen.getByTitle('Rename Work'));
    expect(onRename).toHaveBeenCalledWith('Work');

    // Trigger Close on Work
    fireEvent.click(screen.getByRole('button', { name: /Sample/i }));
    fireEvent.click(screen.getByTitle('Close Work (hide without deleting)'));
    expect(onClose).toHaveBeenCalledWith('Work');

    // Trigger Delete on Sample
    fireEvent.click(screen.getByRole('button', { name: /Sample/i }));
    fireEvent.click(screen.getByTitle('Delete Sample'));
    expect(onDelete).toHaveBeenCalledWith('Sample');

    // Reopen closed vault
    fireEvent.click(screen.getByRole('button', { name: /Sample/i }));
    fireEvent.click(screen.getByTitle('Reopen Archive'));
    expect(onReopen).toHaveBeenCalledWith('Archive');

    // Create new vault
    fireEvent.click(screen.getByRole('button', { name: /Sample/i }));
    fireEvent.click(screen.getByText('New vault'));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('closes dropdown on Escape', () => {
    render(
      <VaultSwitcher
        activeVault="Sample"
        vaults={[{ name: 'Sample', active: true, note_count: 1 }]}
        multiVault={false}
        readOnly={false}
        onSelect={vi.fn()}
        onCreate={vi.fn()}
        onRename={vi.fn()}
        onClose={vi.fn()}
        onReopen={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Sample/i }));
    expect(screen.getByText('Vaults')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('Vaults')).not.toBeInTheDocument();
  });

  it('displays vault nicknames with folder tooltip while preserving canonical name callbacks', () => {
    const onSelect = vi.fn();
    render(
      <VaultSwitcher
        activeVault="Vault"
        vaults={[
          { name: 'Vault', nickname: 'My Notes', active: true, note_count: 10 },
          { name: 'WorkDir', nickname: 'Work', active: false, note_count: 4 },
        ]}
        multiVault
        readOnly={false}
        onSelect={onSelect}
        onCreate={vi.fn()}
        onRename={vi.fn()}
        onClose={vi.fn()}
        onReopen={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'My Notes' });
    expect(trigger).toHaveAttribute('title', 'My Notes (Vault)');

    fireEvent.click(trigger);
    const workBtn = screen.getByRole('button', { name: 'Work' });
    expect(workBtn).toHaveAttribute('title', 'Work (WorkDir)');
    fireEvent.click(workBtn);
    expect(onSelect).toHaveBeenCalledWith('WorkDir');
  });
});
