import { describe, expect, it } from 'vitest';
import {
  CALENDAR_TAB_ID,
  GRAPH_TAB_ID,
  isCalendarTab,
  isGraphTab,
  isNoteTab,
  isSpecialTab,
} from './specialTabs';

describe('specialTabs', () => {
  it('distinguishes graph, calendar, and note tabs', () => {
    expect(isGraphTab(GRAPH_TAB_ID)).toBe(true);
    expect(isCalendarTab(GRAPH_TAB_ID)).toBe(false);
    expect(isSpecialTab(GRAPH_TAB_ID)).toBe(true);
    expect(isNoteTab(GRAPH_TAB_ID)).toBe(false);

    expect(isCalendarTab(CALENDAR_TAB_ID)).toBe(true);
    expect(isGraphTab(CALENDAR_TAB_ID)).toBe(false);
    expect(isSpecialTab(CALENDAR_TAB_ID)).toBe(true);
    expect(isNoteTab(CALENDAR_TAB_ID)).toBe(false);

    expect(isSpecialTab('Welcome.md')).toBe(false);
    expect(isNoteTab('Welcome.md')).toBe(true);
    expect(isSpecialTab(null)).toBe(false);
    expect(isSpecialTab(undefined)).toBe(false);
  });
});
