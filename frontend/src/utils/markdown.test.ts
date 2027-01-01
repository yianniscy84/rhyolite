import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown';
import type { NoteSummary } from '../types';

const NOTES: NoteSummary[] = [
  { path: 'Welcome.md', title: 'Welcome', folder: '', tags: ['home'], mtime: 1 },
];

describe('renderMarkdown', () => {
  it('renders resolved and missing wikilinks', () => {
    const html = renderMarkdown('See [[Welcome|Home]] and [[Missing]].', NOTES);
    expect(html).toContain('data-wikilink="Welcome"');
    expect(html).toContain('data-resolved="Welcome.md"');
    expect(html).toContain('>Home<');
    expect(html).toContain('wikilink-missing');
  });

  it('preserves heading anchors on wikilinks', () => {
    const html = renderMarkdown('Jump to [[Welcome#Setup|Setup Guide]].', NOTES);
    expect(html).toContain('data-wikilink="Welcome"');
    expect(html).toContain('data-heading="Setup"');
    expect(html).toContain('>Setup Guide<');
  });

  it('renders Obsidian image embeds with optional width', () => {
    const html = renderMarkdown('![[Attachments/photo.jpg|320]]', NOTES);
    expect(html).toContain('src="/api/attachment?path=Attachments%2Fphoto.jpg"');
    expect(html).toContain('width="320"');
  });

  it('rewrites standard relative Markdown image paths to /api/attachment', () => {
    const html = renderMarkdown('![Sample](./Attachments/rhyolite.jpg)', NOTES);
    expect(html).toContain('src="/api/attachment?path=Attachments%2Frhyolite.jpg"');
    expect(html).toContain('alt="Sample"');
  });

  it('does not crash on malformed percent-encoding in image paths', () => {
    expect(() => renderMarkdown('![x](100%.jpg)', NOTES)).not.toThrow();
    const html = renderMarkdown('![x](100%.jpg)', NOTES);
    expect(html).toContain('src="/api/attachment?path=100%25.jpg"');
  });

  it('keeps external image URLs untouched', () => {
    const html = renderMarkdown('![Remote](https://example.com/a.jpg)', NOTES);
    expect(html).toContain('src="https://example.com/a.jpg"');
  });

  it('transforms Obsidian callouts', () => {
    const html = renderMarkdown('> [!tip] Heads up\n> Remember to save.', NOTES);
    expect(html).toContain('callout');
    expect(html).toContain('Heads up');
  });

  it('parses a Markdown link on the line immediately after an Obsidian image embed', () => {
    const md =
      '![[shot.png]]\n[r/homeassistant - Caption](https://preview.redd.it/example.png "Caption")';
    const html = renderMarkdown(md, NOTES);
    expect(html).toContain('src="/api/attachment?path=shot.png"');
    expect(html).toContain('<a href="https://preview.redd.it/example.png"');
    expect(html).toContain('>r/homeassistant - Caption</a>');
  });
});
