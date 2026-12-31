export const TAB_DRAG_TYPE = 'text/rhyolite-tab';

/** Move a dragged tab to the position of the target tab. */
export function reorderTabs(tabs: string[], dragged: string, target: string): string[] {
  if (dragged === target) return tabs;
  const from = tabs.indexOf(dragged);
  const to = tabs.indexOf(target);
  if (from === -1 || to === -1) return tabs;
  const next = tabs.filter((p) => p !== dragged);
  const insertAt = next.indexOf(target);
  next.splice(insertAt === -1 ? next.length : insertAt, 0, dragged);
  return next;
}

/** Remember a closed tab in a bounded stack (newest last). */
export function pushClosedTab(stack: string[], path: string, max = 10): string[] {
  const next = stack.filter((p) => p !== path);
  next.push(path);
  return next.slice(-max);
}
