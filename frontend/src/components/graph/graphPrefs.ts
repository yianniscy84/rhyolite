import type { SimulationLinkDatum, SimulationNodeDatum } from 'd3-force';

export interface SimNode extends SimulationNodeDatum {
  id: string;
  title: string;
  folder: string;
  tags: string[];
  group: string;
  color: string;
  degree: number;
  mtime: number;
  x: number;
  y: number;
}

export interface SimEdge extends SimulationLinkDatum<SimNode> {
  source: SimNode;
  target: SimNode;
}

export interface GraphPrefs {
  drawerOpen: boolean;
  showOrphans: boolean;
  hideDailyNotes: boolean;
  filterQuery: string;
  arrows: boolean;
  textFade: number; // -2 to 2 (higher fades labels out earlier when zoomed out)
  nodeSize: number; // 0.5 to 2.0
  linkThickness: number; // 0.5 to 3.0
  centerForce: number; // 0 to 1
  repelForce: number; // 1 to 20
  linkForce: number; // 0 to 1
  linkDistance: number; // 30 to 300
}

const GRAPH_PREFS_KEY = 'rhyolite_graph_prefs';

export const DEFAULT_GRAPH_PREFS: GraphPrefs = {
  drawerOpen: false,
  showOrphans: true,
  hideDailyNotes: false,
  filterQuery: '',
  arrows: false,
  textFade: 0,
  nodeSize: 1,
  linkThickness: 1,
  centerForce: 0.52,
  repelForce: 10,
  linkForce: 0.65,
  linkDistance: 120,
};

export function loadGraphPrefs(): GraphPrefs {
  try {
    const raw = localStorage.getItem(GRAPH_PREFS_KEY);
    if (!raw) return { ...DEFAULT_GRAPH_PREFS };
    const p = JSON.parse(raw) as Partial<GraphPrefs>;
    const num = (v: unknown, min: number, max: number, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
    return {
      drawerOpen: typeof p.drawerOpen === 'boolean' ? p.drawerOpen : DEFAULT_GRAPH_PREFS.drawerOpen,
      showOrphans:
        typeof p.showOrphans === 'boolean' ? p.showOrphans : DEFAULT_GRAPH_PREFS.showOrphans,
      hideDailyNotes:
        typeof p.hideDailyNotes === 'boolean'
          ? p.hideDailyNotes
          : DEFAULT_GRAPH_PREFS.hideDailyNotes,
      filterQuery:
        typeof p.filterQuery === 'string' ? p.filterQuery : DEFAULT_GRAPH_PREFS.filterQuery,
      arrows: typeof p.arrows === 'boolean' ? p.arrows : DEFAULT_GRAPH_PREFS.arrows,
      textFade: num(p.textFade, -2, 2, DEFAULT_GRAPH_PREFS.textFade),
      nodeSize: num(p.nodeSize, 0.5, 2, DEFAULT_GRAPH_PREFS.nodeSize),
      linkThickness: num(p.linkThickness, 0.5, 3, DEFAULT_GRAPH_PREFS.linkThickness),
      centerForce: num(p.centerForce, 0, 1, DEFAULT_GRAPH_PREFS.centerForce),
      repelForce: num(p.repelForce, 1, 20, DEFAULT_GRAPH_PREFS.repelForce),
      linkForce: num(p.linkForce, 0, 1, DEFAULT_GRAPH_PREFS.linkForce),
      linkDistance: num(p.linkDistance, 30, 300, DEFAULT_GRAPH_PREFS.linkDistance),
    };
  } catch {
    return { ...DEFAULT_GRAPH_PREFS };
  }
}

export function saveGraphPrefs(prefs: GraphPrefs): void {
  try {
    localStorage.setItem(GRAPH_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export const GROUP_COLORS_DARK = [
  '#818CF8',
  '#34D399',
  '#FBBF24',
  '#38BDF8',
  '#FB7185',
  '#A78BFA',
  '#2DD4BF',
  '#F97316',
];

export const GROUP_COLORS_LIGHT = [
  '#4F46E5',
  '#059669',
  '#D97706',
  '#0284C7',
  '#E11D48',
  '#7C3AED',
  '#0D9488',
  '#EA580C',
];

export function topFolder(folder: string): string {
  if (!folder) return 'Root';
  return folder.split('/')[0] || 'Root';
}

export function formatDate(unixSec: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return '';
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}
