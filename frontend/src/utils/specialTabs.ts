export const GRAPH_TAB_ID = '__rhyolite_graph__';
export const CALENDAR_TAB_ID = '__rhyolite_calendar__';

export function isGraphTab(tabId: string | null | undefined): boolean {
  return tabId === GRAPH_TAB_ID;
}

export function isCalendarTab(tabId: string | null | undefined): boolean {
  return tabId === CALENDAR_TAB_ID;
}

export function isSpecialTab(tabId: string | null | undefined): boolean {
  return tabId === GRAPH_TAB_ID || tabId === CALENDAR_TAB_ID;
}

export function isNoteTab(tabId: string): boolean {
  return !isSpecialTab(tabId);
}

export function isPdfPath(path: string | null | undefined): boolean {
  return Boolean(path && path.toLowerCase().endsWith('.pdf'));
}
