import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './select';

describe('Select', () => {
  it('renders options and fires onChange', () => {
    const onChange = vi.fn();
    render(
      <Select aria-label="Mode" defaultValue="skip" onChange={onChange}>
        <option value="overwrite">Overwrite</option>
        <option value="skip">Skip</option>
      </Select>,
    );
    const select = screen.getByRole('combobox', { name: 'Mode' });
    expect(select).toHaveValue('skip');
    fireEvent.change(select, { target: { value: 'overwrite' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
