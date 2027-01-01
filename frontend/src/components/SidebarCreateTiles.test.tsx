import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n, { setAppLanguage } from '../i18n';
import type { TemplateItem } from '../types';
import { SidebarCreateTiles } from './SidebarCreateTiles';

const TEMPLATES: TemplateItem[] = [
  { title: 'Meeting', path: 'Templates/Meeting.md' },
  { title: 'Daily', path: 'Templates/Daily.md' },
];

function setup(readOnly = false, templates = TEMPLATES) {
  const handlers = {
    onCreateNote: vi.fn(),
    onCreateFolder: vi.fn(),
    onCreateFromTemplate: vi.fn(),
    onOpenDailyNote: vi.fn(),
    onAction: vi.fn(),
  };
  render(
    <SidebarCreateTiles
      readOnly={readOnly}
      templates={templates}
      {...handlers}
    />,
  );
  return handlers;
}

describe('SidebarCreateTiles', () => {
  afterEach(async () => {
    await act(async () => {
      setAppLanguage('en');
      await i18n.changeLanguage('en');
    });
  });

  it('shows large create tiles and runs their actions', () => {
    const h = setup();
    expect(screen.getByRole('group', { name: 'Create' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Today's daily note" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'New note' }));
    expect(h.onAction).toHaveBeenCalledTimes(1);
    expect(h.onCreateNote).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
    expect(h.onCreateFolder).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: "Today's daily note" }));
    expect(h.onOpenDailyNote).toHaveBeenCalledTimes(1);
  });

  it('opens the template list and creates from a template', () => {
    const h = setup();
    const templateTile = screen.getByRole('button', { name: 'New note from template' });
    expect(templateTile).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(templateTile);
    expect(templateTile).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('group', { name: 'Templates' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Meeting' }));
    expect(h.onAction).toHaveBeenCalledTimes(1);
    expect(h.onCreateFromTemplate).toHaveBeenCalledWith(TEMPLATES[0]);
  });

  it('shows the empty template hint', () => {
    setup(false, []);
    fireEvent.click(screen.getByRole('button', { name: 'New note from template' }));
    expect(screen.getByText('Add .md files to a Templates/ folder.')).toBeInTheDocument();
  });

  it('only offers the daily note in read-only mode', () => {
    setup(true);
    expect(screen.queryByRole('button', { name: 'New note' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New folder' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New note from template' })).toBeNull();
    expect(screen.getByRole('button', { name: "Today's daily note" })).toBeInTheDocument();
  });
});
