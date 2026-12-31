import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RightInspector } from './RightInspector';
import type { NoteDetail } from '../types';

const NOTE: NoteDetail = {
  path: 'Projects/Alpha.md',
  title: 'Alpha',
  folder: 'Projects',
  content: '# Alpha\n\n## Goals\n\nSee [[Welcome]].\n',
  frontmatter: { status: 'active', tags: ['project', 'alpha'] },
  tags: ['project', 'alpha'],
  backlinks: [{ source: 'Welcome.md', title: 'Welcome', snippet: 'Link to Alpha' }],
  outgoing: [{ target: 'Welcome', path: 'Welcome.md', exists: true }],
  unlinked_mentions: [{ source: 'Notes/Log.md', title: 'Log', snippet: 'Mentioned Alpha here' }],
  mtime: 100,
  size: 120,
};

describe('RightInspector', () => {
  it('toggles collapsible backlinks, unlinked mentions, and outgoing links', () => {
    const onLinkMention = vi.fn();
    render(
      <RightInspector
        note={NOTE}
        draft={NOTE.content}
        onSelectNote={vi.fn()}
        onOpenWikilink={vi.fn()}
        onSelectTag={vi.fn()}
        onLinkMention={onLinkMention}
      />,
    );

    expect(screen.getByText('Link to Alpha')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Backlinks/i }));
    expect(screen.queryByText('Link to Alpha')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Outgoing Links/i }));
    expect(screen.queryByText('Welcome')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Link$/i }));
    expect(onLinkMention).toHaveBeenCalledWith('Notes/Log.md', 'Alpha');
  });

  it('switches to Outline and Info tabs and deduplicates tags from properties', () => {
    const onJumpToHeading = vi.fn();
    render(
      <RightInspector
        note={NOTE}
        draft={NOTE.content}
        onSelectNote={vi.fn()}
        onOpenWikilink={vi.fn()}
        onSelectTag={vi.fn()}
        onJumpToHeading={onJumpToHeading}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Outline/i }));
    fireEvent.click(screen.getByText('Goals'));
    expect(onJumpToHeading).toHaveBeenCalledWith('Goals');

    fireEvent.click(screen.getByRole('button', { name: /Info/i }));
    expect(screen.getByText('#project')).toBeInTheDocument();
    expect(screen.getByText('status')).toBeInTheDocument();
    expect(screen.getByText('active')).toBeInTheDocument();
    // "tags" row should not be duplicated inside Properties
    expect(screen.queryByText('project, alpha')).not.toBeInTheDocument();
  });
});
