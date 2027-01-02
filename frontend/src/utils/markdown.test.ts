import { describe, expect, it } from 'vitest';
import { renderMarkdown, toggleTaskCheckbox } from './markdown';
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

  it('resolves wikilinks through note aliases', () => {
    const notes: NoteSummary[] = [
      ...NOTES,
      { path: 'Projects/Alpha.md', title: 'Alpha', folder: 'Projects', tags: [], aliases: ['Home Page'], mtime: 1 },
    ];
    const html = renderMarkdown('Open [[Home Page]].', notes);
    expect(html).toContain('data-wikilink="Home Page"');
    expect(html).toContain('data-resolved="Projects/Alpha.md"');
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

  it('resolves relative images against the containing note folder', () => {
    const html = renderMarkdown('![photo](photo.png) and ![up](../img/a.jpg)', NOTES, 'Projects/Alpha');
    expect(html).toContain('src="/api/attachment?path=Projects%2FAlpha%2Fphoto.png"');
    expect(html).toContain('src="/api/attachment?path=Projects%2Fimg%2Fa.jpg"');
  });

  it('renders PDF embeds with inline viewer iframe and download link, not broken images', () => {
    const pdf = renderMarkdown('![[docs/manual.pdf]]', NOTES);
    expect(pdf).not.toContain('<img');
    expect(pdf).toContain('pdf-embed-card');
    expect(pdf).toContain('src="/api/attachment?path=docs%2Fmanual.pdf&amp;inline=1"');
    expect(pdf).toContain('href="/api/attachment?path=docs%2Fmanual.pdf"');
    const note = renderMarkdown('![[Welcome]]', NOTES);
    expect(note).not.toContain('<img');
    expect(note).toContain('data-wikilink="Welcome"');
  });

  it('strips unsafe external iframes during sanitization', () => {
    const html = renderMarkdown('<iframe src="https://evil.example/x"></iframe>', NOTES);
    expect(html).not.toContain('<iframe');
  });

  it('parses WxH embed sizes', () => {
    const html = renderMarkdown('![[photo.jpg|400x300]]', NOTES);
    expect(html).toContain('width="400"');
    expect(html).toContain('height="300"');
  });

  it('does not turn link destinations into tags', () => {
    const html = renderMarkdown('See [the section](#setup) for details.', NOTES);
    expect(html).toContain('href="#setup"');
    expect(html).not.toContain('inline-tag');
  });

  it('toggles blockquote tasks and ignores frontmatter tasks', () => {
    const content = '---\ntags: [x]\n- [ ] in frontmatter\n---\n> - [ ] quoted\n- [ ] plain\n';
    const updated = toggleTaskCheckbox(content, 0);
    expect(updated).toContain('> - [x] quoted');
    expect(updated).toContain('- [ ] in frontmatter');
    expect(updated).toContain('- [ ] plain');
  });

  it('marks tables and header cells with sortable data attributes', () => {
    const html = renderMarkdown(
      '| Name | Score |\n| --- | --- |\n| Beta | 2 |\n',
      NOTES,
    );
    expect(html).toContain('data-table-index="0"');
    expect(html).toContain('data-col-index="0"');
    expect(html).toContain('data-col-index="1"');
    expect(html).toContain('table-wrap');
  });

  it('parses a Markdown link on the line immediately after an Obsidian image embed', () => {
    const md =
      '![[shot.png]]\n[r/homeassistant - Caption](https://preview.redd.it/example.png "Caption")';
    const html = renderMarkdown(md, NOTES);
    expect(html).toContain('src="/api/attachment?path=shot.png"');
    expect(html).toContain('<a href="https://preview.redd.it/example.png"');
    expect(html).toContain('>r/homeassistant - Caption</a>');
  });

  it('renders collapsible callouts with toggle button and fold state', () => {
    const html = renderMarkdown('> [!warning]- Watch out\n> Hidden body\n', NOTES);
    expect(html).toContain('callout-collapsible');
    expect(html).toContain('data-callout-collapsed="true"');
    expect(html).toContain('class="callout-title callout-toggle"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Watch out');
  });

  it('renders footnotes with numbered references and back-links', () => {
    const md = 'Some fact[^1] here.\n\n[^1]: Source note.\n';
    const html = renderMarkdown(md, NOTES);
    expect(html).toContain('data-footnote-ref="fn-1"');
    expect(html).toContain('id="fnref-1"');
    expect(html).toContain('id="fn-1"');
    expect(html).toContain('Source note.');
    expect(html).toContain('data-footnote-backref="fnref-1"');
  });
});
