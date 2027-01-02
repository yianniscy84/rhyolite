/** Pure JSON Canvas 1.0 types, parser, color resolver, and edge geometry helpers. */

export type CanvasSide = 'top' | 'right' | 'bottom' | 'left';
export type CanvasNodeType = 'text' | 'file' | 'link' | 'group';

export interface CanvasNode {
  id: string;
  type: CanvasNodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  text?: string;
  file?: string;
  subpath?: string;
  url?: string;
  label?: string;
  background?: string;
  backgroundStyle?: 'cover' | 'ratio' | 'repeat';
}

export interface CanvasEdge {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: CanvasSide;
  toSide?: CanvasSide;
  fromEnd?: 'none' | 'arrow';
  toEnd?: 'none' | 'arrow';
  color?: string;
  label?: string;
}

export interface CanvasFile {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export interface CanvasBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export const OBSIDIAN_CANVAS_COLORS: ReadonlyArray<{
  code: string;
  hexDark: string;
  hexLight: string;
  label: string;
}> = [
  { code: '1', hexDark: '#FB464C', hexLight: '#E93147', label: 'Red' },
  { code: '2', hexDark: '#E9973F', hexLight: '#EC7500', label: 'Orange' },
  { code: '3', hexDark: '#E0DE71', hexLight: '#E0AC00', label: 'Yellow' },
  { code: '4', hexDark: '#44CF6E', hexLight: '#08B94E', label: 'Green' },
  { code: '5', hexDark: '#53DFDD', hexLight: '#00BFBC', label: 'Cyan' },
  { code: '6', hexDark: '#A882FF', hexLight: '#7852EE', label: 'Purple' },
];

export function isCanvasPath(path: string | null | undefined): boolean {
  return Boolean(path && path.toLowerCase().endsWith('.canvas'));
}

export function generateCanvasId(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const VALID_SIDES = new Set<CanvasSide>(['top', 'right', 'bottom', 'left']);
const VALID_NODE_TYPES = new Set<CanvasNodeType>(['text', 'file', 'link', 'group']);

function toFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function parseCanvas(raw: unknown): CanvasFile {
  if (!raw || typeof raw !== 'object') {
    return { nodes: [], edges: [] };
  }
  const obj = raw as Record<string, unknown>;
  const rawNodes = Array.isArray(obj.nodes) ? obj.nodes : [];
  const rawEdges = Array.isArray(obj.edges) ? obj.edges : [];

  const nodes: CanvasNode[] = [];
  for (const item of rawNodes) {
    if (!item || typeof item !== 'object') continue;
    const n = item as Record<string, unknown>;
    const id = typeof n.id === 'string' && n.id.trim() ? n.id.trim() : generateCanvasId();
    const type: CanvasNodeType =
      typeof n.type === 'string' && VALID_NODE_TYPES.has(n.type as CanvasNodeType)
        ? (n.type as CanvasNodeType)
        : 'text';
    const node: CanvasNode = {
      id,
      type,
      x: toFiniteNumber(n.x, 0),
      y: toFiniteNumber(n.y, 0),
      width: Math.max(80, toFiniteNumber(n.width, type === 'group' ? 420 : 260)),
      height: Math.max(50, toFiniteNumber(n.height, type === 'group' ? 280 : 120)),
    };
    if (typeof n.color === 'string' && n.color.trim()) node.color = n.color.trim();
    if (typeof n.text === 'string') node.text = n.text;
    if (typeof n.file === 'string') node.file = n.file;
    if (typeof n.subpath === 'string') node.subpath = n.subpath;
    if (typeof n.url === 'string') node.url = n.url;
    if (typeof n.label === 'string') node.label = n.label;
    if (typeof n.background === 'string') node.background = n.background;
    if (n.backgroundStyle === 'cover' || n.backgroundStyle === 'ratio' || n.backgroundStyle === 'repeat') {
      node.backgroundStyle = n.backgroundStyle;
    }
    nodes.push(node);
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges: CanvasEdge[] = [];
  for (const item of rawEdges) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    if (typeof e.fromNode !== 'string' || typeof e.toNode !== 'string') continue;
    if (!nodeIds.has(e.fromNode) || !nodeIds.has(e.toNode)) continue;
    const edge: CanvasEdge = {
      id: typeof e.id === 'string' && e.id.trim() ? e.id.trim() : generateCanvasId(),
      fromNode: e.fromNode,
      toNode: e.toNode,
    };
    if (typeof e.fromSide === 'string' && VALID_SIDES.has(e.fromSide as CanvasSide)) {
      edge.fromSide = e.fromSide as CanvasSide;
    }
    if (typeof e.toSide === 'string' && VALID_SIDES.has(e.toSide as CanvasSide)) {
      edge.toSide = e.toSide as CanvasSide;
    }
    if (e.fromEnd === 'none' || e.fromEnd === 'arrow') edge.fromEnd = e.fromEnd;
    if (e.toEnd === 'none' || e.toEnd === 'arrow') edge.toEnd = e.toEnd;
    if (typeof e.color === 'string' && e.color.trim()) edge.color = e.color.trim();
    if (typeof e.label === 'string') edge.label = e.label;
    edges.push(edge);
  }

  return { nodes, edges };
}

export function serializeCanvas(data: CanvasFile): string {
  return JSON.stringify(data, null, 2) + '\n';
}

export function resolveCanvasColor(color: string | undefined, isDark: boolean): string | null {
  if (!color) return null;
  const trimmed = color.trim();
  const preset = OBSIDIAN_CANVAS_COLORS.find((c) => c.code === trimmed);
  if (preset) return isDark ? preset.hexDark : preset.hexLight;
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) return trimmed;
  return null;
}

export function computeCanvasBounds(nodes: CanvasNode[]): CanvasBounds | null {
  if (nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + n.width > maxX) maxX = n.x + n.width;
    if (n.y + n.height > maxY) maxY = n.y + n.height;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export function nodeAnchor(node: CanvasNode, side: CanvasSide): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: node.x + node.width / 2, y: node.y };
    case 'right':
      return { x: node.x + node.width, y: node.y + node.height / 2 };
    case 'bottom':
      return { x: node.x + node.width / 2, y: node.y + node.height };
    case 'left':
      return { x: node.x, y: node.y + node.height / 2 };
  }
}

export function inferClosestSides(from: CanvasNode, to: CanvasNode): [CanvasSide, CanvasSide] {
  const fcx = from.x + from.width / 2;
  const fcy = from.y + from.height / 2;
  const tcx = to.x + to.width / 2;
  const tcy = to.y + to.height / 2;
  const dx = tcx - fcx;
  const dy = tcy - fcy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? ['right', 'left'] : ['left', 'right'];
  }
  return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom'];
}

function sideOffset(side: CanvasSide, dist: number): { dx: number; dy: number } {
  switch (side) {
    case 'top':
      return { dx: 0, dy: -dist };
    case 'right':
      return { dx: dist, dy: 0 };
    case 'bottom':
      return { dx: 0, dy: dist };
    case 'left':
      return { dx: -dist, dy: 0 };
  }
}

export function computeEdgePath(
  from: CanvasNode,
  to: CanvasNode,
  fromSide?: CanvasSide,
  toSide?: CanvasSide,
): { d: string; midX: number; midY: number; start: { x: number; y: number }; end: { x: number; y: number } } {
  const [autoFrom, autoTo] = inferClosestSides(from, to);
  const fSide = fromSide ?? autoFrom;
  const tSide = toSide ?? autoTo;
  const start = nodeAnchor(from, fSide);
  const end = nodeAnchor(to, tSide);
  const dist = Math.max(40, Math.min(140, Math.hypot(end.x - start.x, end.y - start.y) * 0.45));
  const c1 = sideOffset(fSide, dist);
  const c2 = sideOffset(tSide, dist);
  const cp1x = start.x + c1.dx;
  const cp1y = start.y + c1.dy;
  const cp2x = end.x + c2.dx;
  const cp2y = end.y + c2.dy;
  const d = `M ${start.x} ${start.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${end.x} ${end.y}`;
  // Cubic Bezier midpoint at t = 0.5
  const midX = 0.125 * start.x + 0.375 * cp1x + 0.375 * cp2x + 0.125 * end.x;
  const midY = 0.125 * start.y + 0.375 * cp1y + 0.375 * cp2y + 0.125 * end.y;
  return { d, midX, midY, start, end };
}

export function isSafeHttpUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
