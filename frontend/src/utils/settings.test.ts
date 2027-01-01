import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  mergeVaultSettings,
  nextThemePref,
  splitSettings,
} from './settings';

describe('settings utilities', () => {
  it('returns defaults when input is empty or invalid', () => {
    expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(mergeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it('merges valid values and falls back for out-of-range numbers', () => {
    const merged = mergeSettings({
      theme: 'light',
      editorFontSize: 16,
      dailyFolder: '/Journal/',
      leftWidth: 9999,
      rightWidth: 50,
    });
    expect(merged.theme).toBe('light');
    expect(merged.editorFontSize).toBe(16);
    expect(merged.dailyFolder).toBe('Journal');
    expect(merged.leftWidth).toBe(DEFAULT_SETTINGS.leftWidth);
    expect(merged.rightWidth).toBe(DEFAULT_SETTINGS.rightWidth);
  });

  it('cycles theme preferences dark -> light -> system -> dark', () => {
    expect(nextThemePref('dark')).toBe('light');
    expect(nextThemePref('light')).toBe('system');
    expect(nextThemePref('system')).toBe('dark');
  });

  it('validates color palette and falls back to indigo for unknown values', () => {
    expect(mergeSettings({ palette: 'emerald' }).palette).toBe('emerald');
    expect(mergeSettings({ palette: 'rose' }).palette).toBe('rose');
    expect(mergeSettings({ palette: 'unknown' }).palette).toBe('indigo');
  });

  it('preserves optional displayName and caps length', () => {
    expect(mergeSettings({ displayName: 'Yiannis' }).displayName).toBe('Yiannis');
    expect(mergeSettings({ displayName: 'x'.repeat(100) }).displayName.length).toBe(48);
  });

  it('merges folder notes settings with safe defaults', () => {
    expect(DEFAULT_SETTINGS.folderNotesEnabled).toBe(false);
    expect(DEFAULT_SETTINGS.folderNotesHideInTree).toBe(true);
    expect(DEFAULT_SETTINGS.folderNotesAutoCreate).toBe(false);
    const merged = mergeSettings({ folderNotesEnabled: true, folderNotesHideInTree: 'no' });
    expect(merged.folderNotesEnabled).toBe(true);
    expect(merged.folderNotesHideInTree).toBe(true);
  });

  it('merges hideAttachmentsFolder boolean and defaults to false', () => {
    expect(DEFAULT_SETTINGS.hideAttachmentsFolder).toBe(false);
    expect(mergeSettings({ hideAttachmentsFolder: true }).hideAttachmentsFolder).toBe(true);
    expect(mergeSettings({ hideAttachmentsFolder: 'yes' }).hideAttachmentsFolder).toBe(false);
  });

  it('normalizes and deduplicates ignoredFolders', () => {
    expect(DEFAULT_SETTINGS.ignoredFolders).toEqual([]);
    expect(
      mergeSettings({
        ignoredFolders: ['/_gsdata_/', '  Archive\\Old  ', '_GSDATA_', '..', '', 42],
      }).ignoredFolders,
    ).toEqual(['_gsdata_', 'Archive/Old']);
    expect(mergeSettings({ ignoredFolders: '_gsdata_' }).ignoredFolders).toEqual([]);
  });

  it('merges vaultNickname and caps length at 48 chars', () => {
    expect(DEFAULT_SETTINGS.vaultNickname).toBe('');
    expect(mergeSettings({ vaultNickname: 'My Notes' }).vaultNickname).toBe('My Notes');
    expect(mergeSettings({ vaultNickname: 'n'.repeat(80) }).vaultNickname.length).toBe(48);
    expect(mergeSettings({ vaultNickname: 123 }).vaultNickname).toBe('');
  });

  it('splits device-local and vault-synced settings cleanly', () => {
    const custom = mergeSettings({
      theme: 'light',
      palette: 'rose',
      editorFontSize: 16,
      dailyFolder: 'Journal',
      editorFontFamily: 'serif',
      lineHeight: 'relaxed',
      lineNumbers: true,
      tabSize: 4,
    });
    const { device, vault } = splitSettings(custom);
    expect(device.theme).toBe('light');
    expect(device.editorFontSize).toBe(16);
    expect('dailyFolder' in device).toBe(false);
    expect('theme' in vault).toBe(false);
    expect(vault.dailyFolder).toBe('Journal');
    expect(vault.editorFontFamily).toBe('serif');
    expect(vault.lineHeight).toBe('relaxed');
    expect(vault.lineNumbers).toBe(true);
    expect(vault.tabSize).toBe(4);
  });

  it('defaults table auto-format on and keeps it vault-synced', () => {
    expect(DEFAULT_SETTINGS.tableAutoFormat).toBe(true);
    expect(mergeSettings({ tableAutoFormat: false }).tableAutoFormat).toBe(false);
    expect(mergeSettings({ tableAutoFormat: 'no' }).tableAutoFormat).toBe(true);
    const { device, vault } = splitSettings(mergeSettings({ tableAutoFormat: false }));
    expect('tableAutoFormat' in device).toBe(false);
    expect(vault.tableAutoFormat).toBe(false);
  });

  it('keeps showStatusBar device-local and defaults to true', () => {
    expect(DEFAULT_SETTINGS.showStatusBar).toBe(true);
    expect(mergeSettings({ showStatusBar: false }).showStatusBar).toBe(false);
    expect(mergeSettings({ showStatusBar: 'no' }).showStatusBar).toBe(true);
    const { device, vault } = splitSettings(mergeSettings({ showStatusBar: false }));
    expect(device.showStatusBar).toBe(false);
    expect('showStatusBar' in vault).toBe(false);
  });

  it('merges vault settings without overwriting device-local keys', () => {
    const local = mergeSettings({ theme: 'light', editorFontSize: 17.5, dailyFolder: 'Daily' });
    const merged = mergeVaultSettings(local, {
      theme: 'dark',
      editorFontSize: 12,
      dailyFolder: 'Logs',
      templatesFolder: 'MyTemplates',
    });
    expect(merged.theme).toBe('light');
    expect(merged.editorFontSize).toBe(17.5);
    expect(merged.dailyFolder).toBe('Logs');
    expect(merged.templatesFolder).toBe('MyTemplates');
  });
});
