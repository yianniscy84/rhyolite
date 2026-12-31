import { afterEach, describe, expect, it } from 'vitest';
import i18n, { resources, setAppLanguage } from './index';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...flattenKeys(value as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe('i18n', () => {
  afterEach(() => {
    setAppLanguage('en');
  });

  it('keeps 100% key parity across all locales', () => {
    const baseKeys = flattenKeys(resources.en.translation as unknown as Record<string, unknown>);
    for (const [lng, bundle] of Object.entries(resources)) {
      if (lng === 'en') continue;
      const lngKeys = flattenKeys(bundle.translation as unknown as Record<string, unknown>);
      expect(lngKeys, `Locale '${lng}' keys do not match 'en'`).toEqual(baseKeys);
    }
  });

  it('switches language and updates document.documentElement.lang', () => {
    setAppLanguage('el');
    expect(i18n.language).toBe('el');
    expect(document.documentElement.lang).toBe('el');
    expect(i18n.t('settings.title')).toBe('Ρυθμίσεις');

    setAppLanguage('en');
    expect(i18n.language).toBe('en');
    expect(i18n.t('settings.title')).toBe('Settings');
  });

  it('falls back to English for unsupported language codes', () => {
    setAppLanguage('zz');
    expect(i18n.language).toBe('en');
    expect(i18n.t('settings.title')).toBe('Settings');
  });
});
