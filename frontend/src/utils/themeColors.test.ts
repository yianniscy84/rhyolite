import { describe, expect, it } from 'vitest';
import {
  applyCustomThemeVars,
  deriveAccentVars,
  deriveSurfaceVars,
  hexLuminance,
  isValidHex,
  normalizeHex,
} from './themeColors';

describe('themeColors', () => {
  it('validates and normalizes hex values', () => {
    expect(isValidHex('#abc')).toBe(true);
    expect(isValidHex('#1a2b3c')).toBe(true);
    expect(isValidHex('nope')).toBe(false);
    expect(normalizeHex('#abc', '#000000')).toBe('#AABBCC');
    expect(normalizeHex('bad', '#123456')).toBe('#123456');
  });

  it('derives dark text on light surfaces and light text on dark surfaces', () => {
    expect(hexLuminance('#000000')).toBeLessThan(0.1);
    expect(hexLuminance('#FFFFFF')).toBeGreaterThan(0.9);
    const dark = deriveSurfaceVars('#2B211B');
    const light = deriveSurfaceVars('#F5EFE6');
    expect(dark['--bg-base']).toBe('#2B211B');
    expect(hexLuminance(dark['--text-primary'])).toBeGreaterThan(0.5);
    expect(hexLuminance(light['--text-primary'])).toBeLessThan(0.2);
  });

  it('applies custom vars and clears them when switching back to presets', () => {
    const el = document.createElement('div');
    const accent = deriveAccentVars('#FF5500', true);
    expect(accent['--accent']).toBe('#FF5500');

    applyCustomThemeVars(
      {
        surface: 'custom',
        palette: 'custom',
        customSurfaceColor: '#2B211B',
        customAccentColor: '#FF5500',
      },
      'dark',
      el,
    );
    expect(el.style.getPropertyValue('--bg-base')).toBe('#2B211B');
    expect(el.style.getPropertyValue('--accent')).toBe('#FF5500');

    applyCustomThemeVars(
      {
        surface: 'default',
        palette: 'indigo',
        customSurfaceColor: '#2B211B',
        customAccentColor: '#FF5500',
      },
      'dark',
      el,
    );
    expect(el.style.getPropertyValue('--bg-base')).toBe('');
    expect(el.style.getPropertyValue('--accent')).toBe('');
  });
});
