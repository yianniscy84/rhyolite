import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Switch } from './switch';

describe('Switch', () => {
  it('toggles via onCheckedChange and respects disabled', () => {
    const onCheckedChange = vi.fn();
    const { rerender } = render(
      <Switch checked={false} onCheckedChange={onCheckedChange} aria-label="Live Preview" />,
    );
    const btn = screen.getByRole('switch', { name: 'Live Preview' });
    expect(btn).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(btn);
    expect(onCheckedChange).toHaveBeenCalledWith(true);

    rerender(<Switch checked onCheckedChange={onCheckedChange} disabled aria-label="Live Preview" />);
    expect(btn).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(btn);
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
  });
});
