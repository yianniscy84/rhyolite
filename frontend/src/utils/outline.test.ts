import { describe, expect, it } from 'vitest';
import { extractOutlineSections, reorderOutlineSection } from './outline';

describe('outline helpers', () => {
  it('skips frontmatter and fenced code blocks', () => {
    const doc = [
      '---',
      '# not a heading',
      '---',
      '# Intro',
      'hello',
      '```md',
      '# code heading',
      '```',
      '## Details',
      'more text',
    ].join('\n');

    const sections = extractOutlineSections(doc);
    expect(sections).toEqual([
      { level: 1, text: 'Intro', startLine: 3, endLine: 10 },
      { level: 2, text: 'Details', startLine: 8, endLine: 10 },
    ]);
  });

  it('moves a section down and up with its body', () => {
    const doc = [
      '## First',
      'alpha',
      '## Second',
      'beta',
      '## Third',
      'gamma',
    ].join('\n');

    const movedDown = reorderOutlineSection(doc, 0, 1);
    expect(movedDown).toBe([
      '## Second',
      'beta',
      '## First',
      'alpha',
      '## Third',
      'gamma',
    ].join('\n'));

    const movedUp = reorderOutlineSection(doc, 2, 0);
    expect(movedUp).toBe([
      '## Third',
      'gamma',
      '## First',
      'alpha',
      '## Second',
      'beta',
    ].join('\n'));
  });

  it('refuses to move a parent section into its own descendant', () => {
    const doc = ['# Parent', 'intro', '## Child', 'body'].join('\n');
    expect(reorderOutlineSection(doc, 0, 1)).toBe(doc);
  });
});
