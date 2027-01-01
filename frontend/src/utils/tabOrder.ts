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

/** Remember several closed tabs in a bounded stack. */
export function pushClosedTabs(stack: string[], paths: string[], max = 10): string[] {
  return paths.reduce((acc, p) => pushClosedTab(acc, p, max), stack);
}

/** Return the tabs kept and removed when closing every tab except `keepPath`. */
export function closeOtherTabs(tabs: string[], keepPath: string): { kept: string[]; closed: string[] } {
  const kept = tabs.includes(keepPath) ? [keepPath] : tabs;
  const closed = tabs.includes(keepPath) ? tabs.filter((p) => p !== keepPath) : [];
  return { kept, closed };
}

/** Return the tabs kept and removed when closing every tab to the right of `targetPath`. */
export function closeTabsToRight(tabs: string[], targetPath: string): { kept: string[]; closed: string[] } {
  const idx = tabs.indexOf(targetPath);
  if (idx === -1 || idx === tabs.length - 1) return { kept: tabs, closed: [] };
  return { kept: tabs.slice(0, idx + 1), closed: tabs.slice(idx + 1) };
}
