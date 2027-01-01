import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearRecentNotes,
  loadRecentNotes,
  MAX_RECENT_NOTES,
  recentNotesKey,
  recordRecentNote,
} from './recentNotes';

describe('recentNotes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('records newest first, dedupes, and caps the list', () => {
    recordRecentNote('Vault', 'A.md');
    recordRecentNote('Vault', 'B.md');
    recordRecentNote('Vault', 'A.md');
    expect(loadRecentNotes('Vault')).toEqual(['A.md', 'B.md']);

    for (let i = 0; i < 12; i += 1) {
      recordRecentNote('Vault', `Note ${i}.md`);
    }
    const list = loadRecentNotes('Vault');
    expect(list).toHaveLength(MAX_RECENT_NOTES);
    expect(list[0]).toBe('Note 11.md');
  });

  it('keeps lists separate per vault', () => {
    recordRecentNote('One', 'A.md');
    recordRecentNote('Two', 'B.md');
    expect(loadRecentNotes('One')).toEqual(['A.md']);
    expect(loadRecentNotes('Two')).toEqual(['B.md']);
    expect(recentNotesKey('One')).not.toBe(recentNotesKey('Two'));
  });

  it('ignores bad stored data and clears a vault list', () => {
    localStorage.setItem(recentNotesKey('Vault'), '{bad json');
    expect(loadRecentNotes('Vault')).toEqual([]);

    localStorage.setItem(recentNotesKey('Vault'), JSON.stringify(['A.md', 3, 'A.md', null]));
    expect(loadRecentNotes('Vault')).toEqual(['A.md']);

    recordRecentNote('Vault', 'B.md');
    clearRecentNotes('Vault');
    expect(loadRecentNotes('Vault')).toEqual([]);
  });
});
