import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RightInspector } from './RightInspector';
import type { NoteDetail } from '../types';

const NOTE_CONTENT = [
  '---',
  'status: active',
  'tags:',
  '- project',
  '- alpha',
  '---',
  '',
  '# Alpha',
  '',
  '## Goals',
  '',
  'See [[Welcome]].',
  '',
].join('\n');

const NOTE: NoteDetail = {
  path: 'Projects/Alpha.md',
  title: 'Alpha',
  folder: 'Projects',
  content: NOTE_CONTENT,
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

  it('switches to Outline and Info tabs and renders properties', () => {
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
    expect(screen.getByLabelText('status value')).toHaveValue('active');
    expect(screen.queryByText('project, alpha')).not.toBeInTheDocument();
  });

  it('edits typed frontmatter properties', () => {
    const onSetProperty = vi.fn();
    const content = [
      '---',
      'tags: [project]',
      'aliases: [Alpha]',
      'status: active',
      'date: 2027-01-01',
      'pinned: true',
      'summary: hello',
      '---',
      '',
      '# Alpha',
    ].join('\n');
    render(
      <RightInspector
        note={{ ...NOTE, content, frontmatter: {} }}
        draft={content}
        onSelectNote={vi.fn()}
        onOpenWikilink={vi.fn()}
        onSelectTag={vi.fn()}
        onSetProperty={onSetProperty}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Info/i }));

    fireEvent.change(screen.getByLabelText('status value'), { target: { value: 'done' } });
    expect(onSetProperty).toHaveBeenLastCalledWith('status', 'done');

    fireEvent.change(screen.getByLabelText('date value'), { target: { value: '2027-02-03' } });
    expect(onSetProperty).toHaveBeenLastCalledWith('date', '2027-02-03');

    fireEvent.click(screen.getByLabelText('pinned value'));
    expect(onSetProperty).toHaveBeenLastCalledWith('pinned', false);

    fireEvent.change(screen.getByLabelText('summary value'), { target: { value: 'updated' } });
    expect(onSetProperty).toHaveBeenLastCalledWith('summary', 'updated');

    fireEvent.change(screen.getByLabelText('Add aliases'), { target: { value: 'Beta' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add aliases item' }));
    expect(onSetProperty).toHaveBeenLastCalledWith('aliases', ['Alpha', 'Beta']);

    fireEvent.click(screen.getByRole('button', { name: 'Remove project' }));
    expect(onSetProperty).toHaveBeenLastCalledWith('tags', []);
  });

  it('offers quick-add for missing standard properties and custom keys', () => {
    const onSetProperty = vi.fn();
    const content = '---\ntitle: Alpha\n---\n# Alpha\n';
    render(
      <RightInspector
        note={{ ...NOTE, content, frontmatter: { title: 'Alpha' } }}
        draft={content}
        onSelectNote={vi.fn()}
        onOpenWikilink={vi.fn()}
        onSelectTag={vi.fn()}
        onSetProperty={onSetProperty}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Info/i }));

    fireEvent.click(screen.getByRole('button', { name: 'Add Aliases' }));
    expect(onSetProperty).toHaveBeenLastCalledWith('aliases', []);

    fireEvent.click(screen.getByRole('button', { name: 'Add Status' }));
    expect(onSetProperty).toHaveBeenLastCalledWith('status', 'draft');

    fireEvent.change(screen.getByLabelText('Property name'), { target: { value: 'priority' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onSetProperty).toHaveBeenLastCalledWith('priority', '');
  });

  it('keeps properties read-only when editing is disabled', () => {
    render(
      <RightInspector
        note={NOTE}
        draft={NOTE.content}
        readOnly
        onSelectNote={vi.fn()}
        onOpenWikilink={vi.fn()}
        onSelectTag={vi.fn()}
        onSetProperty={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Info/i }));
    expect(screen.getByLabelText('status value')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
    expect(screen.queryByLabelText('Property name')).toBeNull();
  });
});
