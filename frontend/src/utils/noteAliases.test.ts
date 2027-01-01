import { describe, expect, it } from 'vitest';
import type { NoteSummary } from '../types';
import {
  buildWikilinkCompletions,
  getMatchedAlias,
  noteMatchesQuery,
} from './noteAliases';

const NOTES: NoteSummary[] = [
  {
    path: 'Projects/Alpha.md',
    title: 'Alpha',
    folder: 'Projects',
    tags: ['project'],
    aliases: ['First Project', 'A1'],
    mtime: 1,
  },
  {
    path: 'Beta.md',
    title: 'Beta',
    folder: '',
    tags: [],
    mtime: 1,
  },
];

describe('note alias helpers', () => {
  it('matches notes by alias', () => {
    expect(noteMatchesQuery(NOTES[0], 'first')).toBe(true);
    expect(getMatchedAlias(NOTES[0], 'project')).toBe('First Project');
    expect(noteMatchesQuery(NOTES[1], 'first')).toBe(false);
  });

  it('builds wikilink completions that insert the file name', () => {
    const completions = buildWikilinkCompletions(NOTES, 'first');
    expect(completions).toHaveLength(1);
    expect(completions[0].label).toBe('Alpha');
    expect(completions[0].apply).toBe('Alpha]]');
    expect(completions[0].detail).toContain('alias: First Project');
  });
});
