import { describe, expect, it } from 'vitest';
import { nodeMatchesGraphFilter, parseGraphFilterQuery } from './graphFilter';
import type { GraphNode } from '../types';

const NODES: GraphNode[] = [
  { id: '99 - Meta/Template.md', title: 'Template', folder: '99 - Meta', tags: ['meta'], degree: 0 },
  { id: '01 - Projects/App.md', title: 'App', folder: '01 - Projects', tags: ['project', 'android'], degree: 2 },
  { id: '02 - Areas/Notes.md', title: 'Notes', folder: '02 - Areas', tags: ['archive/old'], degree: 1 },
];

describe('graphFilter', () => {
  it('supports quoted -path exclusions and tag filters', () => {
    const excludeMeta = parseGraphFilterQuery('-path:"99 - Meta"');
    expect(NODES.filter((n) => nodeMatchesGraphFilter(n, excludeMeta)).map((n) => n.title)).toEqual([
      'App',
      'Notes',
    ]);

    const onlyProject = parseGraphFilterQuery('tag:#project');
    expect(NODES.filter((n) => nodeMatchesGraphFilter(n, onlyProject)).map((n) => n.title)).toEqual([
      'App',
    ]);

    const excludeArchive = parseGraphFilterQuery('-tag:archive');
    expect(NODES.filter((n) => nodeMatchesGraphFilter(n, excludeArchive)).map((n) => n.title)).toEqual([
      'Template',
      'App',
    ]);
  });
});
