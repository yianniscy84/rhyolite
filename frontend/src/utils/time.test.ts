import { describe, expect, it } from 'vitest';
import { formatClockTime } from './time';

describe('formatClockTime', () => {
  it('formats a local time as zero-padded HH:MM', () => {
    const ts = new Date(2026, 0, 2, 9, 5, 30).getTime();
    expect(formatClockTime(ts)).toBe('09:05');
  });

  it('formats afternoon times in 24-hour form', () => {
    const ts = new Date(2026, 0, 2, 14, 32, 0).getTime();
    expect(formatClockTime(ts)).toBe('14:32');
  });

  it('returns an empty string for invalid timestamps', () => {
    expect(formatClockTime(Number.NaN)).toBe('');
  });
});
