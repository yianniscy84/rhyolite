import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { IconToggle } from './icon-toggle';

describe('IconToggle', () => {
  it('exposes aria-label, aria-pressed, title, and toggles state', () => {
    const onPressedChange = vi.fn();
    const { rerender } = render(
      <IconToggle pressed={false} onPressedChange={onPressedChange} label="Toggle left sidebar" shortcut={'Ctrl+\\'}>
        <span>icon</span>
      </IconToggle>,
    );
    const btn = screen.getByRole('button', { name: 'Toggle left sidebar' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(btn).toHaveAttribute('title', 'Toggle left sidebar (Ctrl+\\)');

    fireEvent.click(btn);
    expect(onPressedChange).toHaveBeenCalledWith(true);

    rerender(
      <IconToggle pressed onPressedChange={onPressedChange} label="Toggle left sidebar" disabled>
        <span>icon</span>
      </IconToggle>,
    );
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(btn).toHaveAttribute('title', 'Toggle left sidebar');
    fireEvent.click(btn);
    expect(onPressedChange).toHaveBeenCalledTimes(1);
  });
});
