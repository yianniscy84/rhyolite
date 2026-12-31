import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n, { setAppLanguage } from '../i18n';
import { ShortcutHelpModal } from './ShortcutHelpModal';

describe('ShortcutHelpModal', () => {
  afterEach(async () => {
    await act(async () => {
      setAppLanguage('en');
      await i18n.changeLanguage('en');
    });
  });

  it('does not render when closed', () => {
    render(<ShortcutHelpModal open={false} onClose={vi.fn()} />);
    expect(screen.queryByTestId('shortcut-help-modal')).toBeNull();
  });

  it('shows grouped shortcuts and closes on Escape', async () => {
    const onClose = vi.fn();
    render(<ShortcutHelpModal open onClose={onClose} />);
    expect(screen.getByTestId('shortcut-help-modal')).toBeInTheDocument();
    expect(screen.getByText('Navigation')).toBeInTheDocument();
    expect(screen.getByText('Editing')).toBeInTheDocument();
    expect(screen.getByText('View')).toBeInTheDocument();
    expect(screen.getByText('Open Quick Switcher')).toBeInTheDocument();
    expect(screen.getByText('Save current note immediately')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
