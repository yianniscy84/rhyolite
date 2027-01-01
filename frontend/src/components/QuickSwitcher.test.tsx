import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QuickSwitcher } from './QuickSwitcher';
import type { NoteSummary } from '../types';

const note = (title: string): NoteSummary => ({
  path: `${title}.md`,
  title,
  folder: '',
  tags: [],
  mtime: 1,
});

const NOTES: NoteSummary[] = [note('Alpha'), note('Beta'), note('Gamma'), note('Delta')];

function renderSwitcher(overrides: Partial<Parameters<typeof QuickSwitcher>[0]> = {}) {
  const props = {
    open: true,
    notes: NOTES,
    actions: [],
    recentPaths: [] as string[],
    onClose: vi.fn(),
    onSelectNote: vi.fn(),
    onCreateNote: vi.fn(),
    onClearRecent: vi.fn(),
    ...overrides,
  };
  render(<QuickSwitcher {...props} />);
  return props;
}

describe('QuickSwitcher', () => {
  it('shows recent notes first on an empty query and skips missing paths', () => {
    renderSwitcher({ recentPaths: ['Gamma.md', 'Missing.md', 'Alpha.md'] });

    expect(screen.getByText('Recent')).toBeInTheDocument();
    expect(screen.getByText('All notes')).toBeInTheDocument();
    const labels = screen
      .getAllByRole('button')
      .map((btn) => btn.textContent ?? '')
      .map((text) => text.replace(/root$/, ''))
      .filter((text) => ['Alpha', 'Beta', 'Gamma', 'Delta'].includes(text));
    expect(labels).toEqual(['Gamma', 'Alpha', 'Beta', 'Delta']);
    expect(screen.queryByRole('button', { name: 'Missing' })).toBeNull();
  });

  it('does not show section headers when there are no recent notes', () => {
    renderSwitcher({ recentPaths: [] });
    expect(screen.queryByText('Recent')).toBeNull();
    expect(screen.queryByText('All notes')).toBeNull();
  });

  it('filters notes by query and drops recent ordering', () => {
    renderSwitcher({ recentPaths: ['Gamma.md'] });
    expect(screen.getByText('Recent')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Find a note or run a command' }), {
      target: { value: 'bet' },
    });

    expect(screen.getByRole('button', { name: /Beta/ })).toBeInTheDocument();
    expect(screen.queryByText('Gamma')).toBeNull();
    expect(screen.queryByText('Recent')).toBeNull();
  });

  it('clears recent notes and selects a note', () => {
    const props = renderSwitcher({ recentPaths: ['Gamma.md'] });

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(props.onClearRecent).toHaveBeenCalledTimes(1);
    expect(props.onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Gamma/ }));
    expect(props.onSelectNote).toHaveBeenCalledWith('Gamma.md');
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('finds notes by alias and shows the matched alias', () => {
    const withAlias: NoteSummary[] = [
      ...NOTES,
      {
        path: 'Projects/Alpha.md',
        title: 'Alpha',
        folder: 'Projects',
        tags: [],
        aliases: ['First Project'],
        mtime: 1,
      },
    ];
    const props = renderSwitcher({ notes: withAlias });

    fireEvent.change(screen.getByRole('textbox', { name: 'Find a note or run a command' }), {
      target: { value: 'First Project' },
    });

    const result = screen.getByRole('button', { name: /Alpha/ });
    expect(result.textContent).toContain('Alias: First Project');
    expect(screen.queryByRole('button', { name: /Create/ })).toBeNull();
    fireEvent.click(result);
    expect(props.onSelectNote).toHaveBeenCalledWith('Projects/Alpha.md');
  });
});
