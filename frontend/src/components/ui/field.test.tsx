import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Field, SwitchRow } from './field';

describe('Field and SwitchRow', () => {
  it('renders Field with label and hint', () => {
    render(
      <Field htmlFor="name" label="Name" hint="Shown in sidebar">
        <input id="name" defaultValue="Test" />
      </Field>,
    );
    expect(screen.getByLabelText('Name')).toHaveValue('Test');
    expect(screen.getByText('Shown in sidebar')).toBeInTheDocument();
  });

  it('toggles SwitchRow when clicking the label text', () => {
    const onCheckedChange = vi.fn();
    render(
      <SwitchRow
        label="Spellcheck"
        description="Enable browser spellcheck"
        checked={false}
        onCheckedChange={onCheckedChange}
      />,
    );
    fireEvent.click(screen.getByText('Spellcheck'));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });
});
