import { describe, expect, it } from 'vitest';
import { treeDropLink } from './dropLink';

describe('treeDropLink', () => {
  it('turns a note path into a wikilink without the .md extension', () => {
    expect(treeDropLink('Notes/Plan.md')).toBe('[[Notes/Plan]]');
    expect(treeDropLink('Welcome.MD')).toBe('[[Welcome]]');
  });

  it('embeds attachments', () => {
    expect(treeDropLink('Attachments/photo.jpg')).toBe('![[Attachments/photo.jpg]]');
    expect(treeDropLink('Files/report.pdf')).toBe('![[Files/report.pdf]]');
  });

  it('ignores folders and empty paths', () => {
    expect(treeDropLink('Projects')).toBeNull();
    expect(treeDropLink('Projects/Sub')).toBeNull();
    expect(treeDropLink('  ')).toBeNull();
  });
});
