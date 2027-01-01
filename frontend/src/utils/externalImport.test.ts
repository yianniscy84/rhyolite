import { describe, expect, it } from 'vitest';
import { importKind } from './externalImport';

describe('importKind', () => {
  it('accepts markdown notes and images and skips other types', () => {
    expect(importKind('Note.md')).toBe('note');
    expect(importKind('NOTE.MD')).toBe('note');
    expect(importKind('photo.JPG')).toBe('image');
    expect(importKind('diagram.svg')).toBe('image');
    expect(importKind('archive.zip')).toBe('unsupported');
    expect(importKind('script.exe')).toBe('unsupported');
    expect(importKind('noext')).toBe('unsupported');
  });
});
