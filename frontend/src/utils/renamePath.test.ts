import { describe, expect, it } from 'vitest';
import { renameDefaultName, resolveRenamePath } from './renamePath';

describe('rename helper', () => {
  it('prefills only the note or folder name', () => {
    expect(
      renameDefaultName('01 - Projects/Live Projects - Apps/Koinon/Koinon.md', true),
    ).toBe('Koinon');
    expect(renameDefaultName('01 - Projects/Apps', false)).toBe('Apps');
    expect(renameDefaultName('Welcome.md', true)).toBe('Welcome');
  });

  it('keeps the current folder for a bare new name', () => {
    const original = '01 - Projects/Apps/Koinon.md';
    expect(resolveRenamePath(original, 'Koinon 2')).toBe('01 - Projects/Apps/Koinon 2');
    expect(resolveRenamePath(original, '  Koinon 2  ')).toBe('01 - Projects/Apps/Koinon 2');
    expect(resolveRenamePath('Welcome.md', 'Home')).toBe('Home');
  });

  it('uses a path with a slash as typed', () => {
    expect(resolveRenamePath('01 - Projects/Apps/Koinon.md', '02 - Areas/Koinon')).toBe(
      '02 - Areas/Koinon',
    );
  });

  it('returns an empty value for blank input', () => {
    expect(resolveRenamePath('Welcome.md', '   ')).toBe('');
  });
});
