import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SettingsModal } from './SettingsModal';
import { DEFAULT_SETTINGS } from '../utils/settings';

describe('SettingsModal', () => {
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

  it('renders nothing when closed', () => {
    const { container } = render(
      <SettingsModal
        open={false}
        settings={DEFAULT_SETTINGS}
        noteCount={0}
        authUser={null}
        authRole={null}
        authEnabled={false}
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
