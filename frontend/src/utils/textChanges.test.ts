import { describe, expect, it } from 'vitest';
import { formatMarkdownTables } from './markdownTable';
import { computeTextChanges, type TextChange } from './textChanges';

function applyChanges(text: string, changes: TextChange[]): string {
  let result = '';
  let cursor = 0;
  for (const change of changes) {
    result += text.slice(cursor, change.from) + change.insert;
    cursor = change.to;
  }
  result += text.slice(cursor);
  return result;
}

describe('computeTextChanges', () => {
  it('returns no changes for equal text', () => {
    expect(computeTextChanges('same', 'same')).toEqual([]);
  });

  it('reconstructs changed text for insertions and deletions', () => {
    const before = 'alpha beta gamma';
    const after = 'alpha BETA gamma!';
    const changes = computeTextChanges(before, after);
    expect(applyChanges(before, changes)).toBe(after);
  });

  it('reconstructs text when the line count changes', () => {
    const before = 'one\ntwo\nthree';
    const after = 'one\ninserted\nthree\nfour';
    const changes = computeTextChanges(before, after);
    expect(applyChanges(before, changes)).toBe(after);
  });

  it('keeps table formatting changes away from cell text', () => {
    const before = [
      '# Title',
      '',
      '| Name | Score |',
      '| --- | --- |',
      '| Beta | 2 |',
      '| Alpha | 10 |',
    ].join('\n');
    const after = formatMarkdownTables(before);
    const changes = computeTextChanges(before, after);
    expect(changes.length).toBeGreaterThan(0);
    expect(applyChanges(before, changes)).toBe(after);

    const alphaStart = before.indexOf('Alpha');
    const alphaEnd = alphaStart + 'Alpha'.length;
    for (const change of changes) {
      const coversAlpha = change.from < alphaEnd && change.to > alphaStart;
      expect(coversAlpha).toBe(false);
    }
  });
});
