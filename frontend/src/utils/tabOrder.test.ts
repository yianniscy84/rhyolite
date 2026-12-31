import { describe, expect, it } from 'vitest';
import { pushClosedTab, reorderTabs } from './tabOrder';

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
});
