import { describe, expect, it } from 'vitest';
import {
  closeOtherTabs,
  closeTabsToRight,
  pushClosedTab,
  pushClosedTabs,
  reorderTabs,
} from './tabOrder';

describe('tabOrder', () => {
  it('reorders a dragged tab before the target tab', () => {
    expect(reorderTabs(['A.md', 'B.md', 'C.md'], 'C.md', 'A.md')).toEqual(['C.md', 'A.md', 'B.md']);
    expect(reorderTabs(['A.md', 'B.md', 'C.md'], 'A.md', 'C.md')).toEqual(['B.md', 'A.md', 'C.md']);
  });

  it('ignores unknown paths and same-tab drops', () => {
    const tabs = ['A.md', 'B.md'];
    expect(reorderTabs(tabs, 'A.md', 'A.md')).toBe(tabs);
    expect(reorderTabs(tabs, 'X.md', 'A.md')).toBe(tabs);
    expect(reorderTabs(tabs, 'A.md', 'Y.md')).toBe(tabs);
  });

  it('pushes closed tabs to a bounded stack', () => {
    expect(pushClosedTab([], 'A.md')).toEqual(['A.md']);
    expect(pushClosedTab(['A.md', 'B.md'], 'A.md')).toEqual(['B.md', 'A.md']);
    let stack: string[] = [];
    for (let i = 0; i < 12; i += 1) stack = pushClosedTab(stack, `N${i}.md`, 3);
    expect(stack).toEqual(['N9.md', 'N10.md', 'N11.md']);
  });

  it('closes other tabs and tabs to the right', () => {
    expect(closeOtherTabs(['A.md', 'B.md', 'C.md'], 'B.md')).toEqual({
      kept: ['B.md'],
      closed: ['A.md', 'C.md'],
    });
    expect(closeOtherTabs(['A.md', 'B.md'], 'X.md')).toEqual({
      kept: ['A.md', 'B.md'],
      closed: [],
    });
    expect(closeTabsToRight(['A.md', 'B.md', 'C.md'], 'A.md')).toEqual({
      kept: ['A.md'],
      closed: ['B.md', 'C.md'],
    });
    expect(closeTabsToRight(['A.md', 'B.md'], 'B.md')).toEqual({
      kept: ['A.md', 'B.md'],
      closed: [],
    });
    expect(pushClosedTabs([], ['A.md', 'B.md', 'A.md'], 3)).toEqual(['B.md', 'A.md']);
  });
});
