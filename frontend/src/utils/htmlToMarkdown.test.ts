import { describe, expect, it } from 'vitest';
import { hasRichHtml, htmlToMarkdown } from './htmlToMarkdown';

describe('htmlToMarkdown', () => {
  it('detects rich HTML snippets', () => {
    expect(hasRichHtml('<span>plain</span>')).toBe(false);
    expect(hasRichHtml('<p>Hello <strong>world</strong></p>')).toBe(true);
    expect(hasRichHtml('<a href="https://example.com">Link</a>')).toBe(true);
  });

  it('converts headings, emphasis, links, lists, and strips scripts/styles', () => {
    const html = `
      <style>.x{color:red}</style>
      <script>alert(1)</script>
      <h2>Title</h2>
      <p>Hello <strong>bold</strong> and <em>italic</em> with <a href="https://example.com">site</a>.</p>
      <ul><li>One</li><li>Two</li></ul>
    `;
    const md = htmlToMarkdown(html);
    expect(md).not.toContain('alert(1)');
    expect(md).not.toContain('color:red');
    expect(md).toContain('## Title');
    expect(md).toContain('Hello **bold** and *italic* with [site](https://example.com).');
    expect(md).toContain('- One\n- Two');
  });

  it('converts HTML tables into Markdown tables', () => {
    const html = '<table><tr><th>Name</th><th>Val</th></tr><tr><td>A</td><td>1</td></tr></table>';
    expect(htmlToMarkdown(html)).toBe('| Name | Val |\n| --- | --- |\n| A | 1 |');
  });
});
