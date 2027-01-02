/** Pure helpers for validating custom theme hex colors and deriving CSS tokens. */

const HEX_RE = /^#([0-9a-fA-F]{6})$/;
const SHORT_HEX_RE = /^#([0-9a-fA-F]{3})$/;

export const DEFAULT_CUSTOM_SURFACE_COLOR = '#2B211B';
export const DEFAULT_CUSTOM_ACCENT_COLOR = '#6366F1';

const CUSTOM_ACCENT_VARS = ['--accent', '--accent-hover', '--bg-active', '--info'] as const;
const CUSTOM_SURFACE_VARS = [
  '--bg-base',
  '--bg-sidebar',
  '--bg-elevated',
  '--bg-hover',
  '--border',
  '--border-subtle',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--code-bg',
] as const;

export function normalizeHex(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (HEX_RE.test(trimmed)) return trimmed.toUpperCase();
  const short = trimmed.match(SHORT_HEX_RE);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function isValidHex(raw: string): boolean {
  return HEX_RE.test(raw.trim()) || SHORT_HEX_RE.test(raw.trim());
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex, '#000000').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

function mixHex(a: string, b: string, weightB: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(ar + (br - ar) * w, ag + (bg - ag) * w, ab + (bb - ab) * w);
}

/** Relative luminance in [0, 1] per WCAG formula. */
export function hexLuminance(hex: string): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function deriveAccentVars(rawHex: string, isDark: boolean): Record<string, string> {
  const accent = normalizeHex(rawHex, DEFAULT_CUSTOM_ACCENT_COLOR);
  const [r, g, b] = hexToRgb(accent);
  const hover = isDark ? mixHex(accent, '#FFFFFF', 0.16) : mixHex(accent, '#000000', 0.14);
  return {
    '--accent': accent,
    '--accent-hover': hover,
    '--bg-active': `rgba(${r}, ${g}, ${b}, ${isDark ? 0.18 : 0.12})`,
    '--info': accent,
  };
}

export function deriveSurfaceVars(rawHex: string): Record<string, string> {
  const base = normalizeHex(rawHex, DEFAULT_CUSTOM_SURFACE_COLOR);
  const isBaseDark = hexLuminance(base) < 0.42;
  if (isBaseDark) {
    return {
      '--bg-base': base,
      '--bg-sidebar': mixHex(base, '#FFFFFF', 0.045),
      '--bg-elevated': mixHex(base, '#FFFFFF', 0.095),
      '--bg-hover': mixHex(base, '#FFFFFF', 0.13),
      '--border': mixHex(base, '#FFFFFF', 0.18),
      '--border-subtle': mixHex(base, '#FFFFFF', 0.1),
      '--text-primary': mixHex('#F4F4F5', base, 0.06),
      '--text-secondary': mixHex('#D4D4D8', base, 0.14),
      '--text-muted': mixHex('#A1A1AA', base, 0.22),
      '--code-bg': mixHex(base, '#FFFFFF', 0.07),
    };
  }
  return {
    '--bg-base': base,
    '--bg-sidebar': mixHex(base, '#FFFFFF', 0.45),
    '--bg-elevated': mixHex(base, '#000000', 0.045),
    '--bg-hover': mixHex(base, '#000000', 0.08),
    '--border': mixHex(base, '#000000', 0.14),
    '--border-subtle': mixHex(base, '#000000', 0.08),
    '--text-primary': mixHex('#111827', base, 0.08),
    '--text-secondary': mixHex('#374151', base, 0.14),
    '--text-muted': mixHex('#6B7280', base, 0.18),
    '--code-bg': mixHex(base, '#000000', 0.05),
  };
}

export function applyCustomThemeVars(
  settings: {
    surface: string;
    palette: string;
    customSurfaceColor: string;
    customAccentColor: string;
  },
  resolvedTheme: 'dark' | 'light',
  root: HTMLElement = document.documentElement,
): void {
  const isDark = resolvedTheme === 'dark';

  if (settings.surface === 'custom') {
    const vars = deriveSurfaceVars(settings.customSurfaceColor);
    for (const [k, v] of Object.entries(vars)) {
      root.style.setProperty(k, v);
    }
  } else {
    for (const k of CUSTOM_SURFACE_VARS) {
      root.style.removeProperty(k);
    }
  }

  if (settings.palette === 'custom') {
    const vars = deriveAccentVars(settings.customAccentColor, isDark);
    for (const [k, v] of Object.entries(vars)) {
      root.style.setProperty(k, v);
    }
  } else {
    for (const k of CUSTOM_ACCENT_VARS) {
      root.style.removeProperty(k);
    }
  }
}
