import { describe, expect, it } from 'vitest';
import { lintAndFormatMarkdown } from './markdownFormat';

describe('lintAndFormatMarkdown', () => {
  it('fixes trailing spaces, heading spacing, list spacing, and excess blank lines', () => {
    const input = [
      '---',
      'title: Demo  ',
      '---',
      '##  First heading   ',
      'Line one.   ',
      '',
      '',
      '',
      '-   item a',
      '1.   item b',
      '## Second heading',
      '```js',
      'const a = 1;   ',
      '',
      '',
      'const b = 2;',
      '```',
      '',
      '',
    ].join('\n');

    const expected = [
      '---',
      'title: Demo  ',
      '---',
      '## First heading',
      '',
      'Line one.',
      '',
      '- item a',
      '1. item b',
      '',
      '## Second heading',
      '',
      '```js',
      'const a = 1;   ',
      '',
      '',
      'const b = 2;',
      '```',
      '',
    ].join('\n');

    expect(lintAndFormatMarkdown(input)).toBe(expected);
  });

  it('returns empty string for empty input', () => {
    expect(lintAndFormatMarkdown('')).toBe('');
  });
});
