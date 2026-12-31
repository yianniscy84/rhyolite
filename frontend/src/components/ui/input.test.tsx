import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Input } from './input';

describe('Input', () => {
  it('renders and fires onChange', () => {
    const onChange = vi.fn();
    render(<Input aria-label="Vault name" surface="sidebar" defaultValue="Alpha" onChange={onChange} />);
    const input = screen.getByLabelText('Vault name');
    expect(input).toHaveValue('Alpha');
    fireEvent.change(input, { target: { value: 'Beta' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
