import { describe, expect, it } from 'vitest';
import {
  computeCanvasBounds,
  computeEdgePath,
  generateCanvasId,
  isCanvasPath,
  isSafeHttpUrl,
  parseCanvas,
  resolveCanvasColor,
  serializeCanvas,
} from './canvas';

describe('canvas utils', () => {
  it('parses valid nodes/edges and drops dangling edges', () => {
    const parsed = parseCanvas({
      nodes: [
        { id: 'a', type: 'text', x: 0, y: 0, width: 200, height: 100, text: 'Hi' },
        { id: 'b', type: 'file', x: 300, y: 40, width: 240, height: 120, file: 'Note.md' },
      ],
      edges: [
        { id: 'e1', fromNode: 'a', toNode: 'b', fromSide: 'right', toSide: 'left', label: 'next' },
        { id: 'e2', fromNode: 'a', toNode: 'missing' },
      ],
    });
    expect(parsed.nodes).toHaveLength(2);
    expect(parsed.edges).toHaveLength(1);
    expect(parsed.edges[0].label).toBe('next');
    expect(JSON.parse(serializeCanvas(parsed)).nodes).toHaveLength(2);
  });

  it('resolves preset color codes and hex colors', () => {
    expect(resolveCanvasColor('1', true)).toBe('#FB464C');
    expect(resolveCanvasColor('6', false)).toBe('#7852EE');
    expect(resolveCanvasColor('#112233', true)).toBe('#112233');
    expect(resolveCanvasColor('invalid', true)).toBeNull();
  });

  it('computes bounds, Bezier edge paths, IDs, and URL safety', () => {
    const parsed = parseCanvas({
      nodes: [
        { id: 'a', type: 'text', x: 10, y: 20, width: 200, height: 100 },
        { id: 'b', type: 'text', x: 310, y: 120, width: 200, height: 100 },
      ],
      edges: [],
    });
    const bounds = computeCanvasBounds(parsed.nodes);
    expect(bounds).toEqual({ minX: 10, minY: 20, maxX: 510, maxY: 220, width: 500, height: 200 });
    const edge = computeEdgePath(parsed.nodes[0], parsed.nodes[1]);
    expect(edge.d.startsWith('M ')).toBe(true);
    expect(edge.midX).toBeGreaterThan(200);
    expect(generateCanvasId()).toMatch(/^[0-9a-f]{16}$/);
    expect(isCanvasPath('Board.canvas')).toBe(true);
    expect(isCanvasPath('Note.md')).toBe(false);
    expect(isSafeHttpUrl('https://example.com')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
  });
});
