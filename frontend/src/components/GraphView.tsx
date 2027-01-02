import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import {
  ChevronDown,
  ChevronRight,
  Globe,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Search,
  Settings2,
  Target,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { GraphData } from '../types';
import { nodeMatchesGraphFilter, parseGraphFilterQuery } from '../utils/graphFilter';

interface SimNode extends SimulationNodeDatum {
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

interface SimEdge extends SimulationLinkDatum<SimNode> {
  source: SimNode;
  target: SimNode;
}

interface GraphViewProps {
  activePath: string | null;
  dailyFolder?: string;
  onSelectNote: (path: string, inBackground?: boolean) => void;
  theme: 'dark' | 'light';
}

interface GraphPrefs {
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

const DEFAULT_GRAPH_PREFS: GraphPrefs = {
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

function loadGraphPrefs(): GraphPrefs {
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

function saveGraphPrefs(prefs: GraphPrefs): void {
  try {
    localStorage.setItem(GRAPH_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

const GROUP_COLORS_DARK = [
  '#818CF8',
  '#34D399',
  '#FBBF24',
  '#38BDF8',
  '#FB7185',
  '#A78BFA',
  '#2DD4BF',
  '#F97316',
];

const GROUP_COLORS_LIGHT = [
  '#4F46E5',
  '#059669',
  '#D97706',
  '#0284C7',
  '#E11D48',
  '#7C3AED',
  '#0D9488',
  '#EA580C',
];

function topFolder(folder: string): string {
  if (!folder) return 'Root';
  return folder.split('/')[0] || 'Root';
}

function formatDate(unixSec: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return '';
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
        <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
          {step >= 1 ? Math.round(value) : value.toFixed(2)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
      />
    </label>
  );
}

function SwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between py-0.5 text-[12px]">
      <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent)]"
      />
    </label>
  );
}

export function GraphView({ activePath, dailyFolder = 'Daily', onSelectNote, theme }: GraphViewProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fitViewRef = useRef<(() => void) | null>(null);
  const focusNodeRef = useRef<((nodeId: string) => void) | null>(null);
  const drawRef = useRef<(() => void) | null>(null);
  const simRef = useRef<Simulation<SimNode, SimulationLinkDatum<SimNode>> | null>(null);
  const onSelectNoteRef = useRef(onSelectNote);
  const activePathRef = useRef(activePath);

  const [prefs, setPrefs] = useState<GraphPrefs>(() => loadGraphPrefs());
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const [scope, setScope] = useState<'global' | 'local'>('global');
  const [depth, setDepth] = useState(1);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [graphQuery, setGraphQuery] = useState('');
  const [data, setData] = useState<GraphData>({ nodes: [], edges: [] });

  // Drawer section collapse states
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(true);
  const [forcesOpen, setForcesOpen] = useState(true);

  // Timelapse state
  const [timelapseActive, setTimelapseActive] = useState(false);
  const [timelapsePlaying, setTimelapsePlaying] = useState(false);
  const [timelapseSpeed, setTimelapseSpeed] = useState<1 | 2>(1);
  const [timelapseTime, setTimelapseTime] = useState<number>(Infinity);
  const timelapseTimeRef = useRef<number>(Infinity);
  timelapseTimeRef.current = timelapseActive ? timelapseTime : Infinity;

  onSelectNoteRef.current = onSelectNote;
  activePathRef.current = activePath;

  const updatePrefs = (patch: Partial<GraphPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveGraphPrefs(next);
      return next;
    });
  };

  const resetPrefs = () => {
    setSelectedGroup(null);
    setSelectedTag(null);
    const next = { ...DEFAULT_GRAPH_PREFS, drawerOpen: prefs.drawerOpen };
    saveGraphPrefs(next);
    setPrefs(next);
  };

  useEffect(() => {
    let cancelled = false;
    const center = scope === 'local' && activePath ? activePath : undefined;
    api
      .graph(center, depth)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData({ nodes: [], edges: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [scope, activePath, depth]);

  const { groups, colorMap, allTags, minMtime, maxMtime } = useMemo(() => {
    const palette = theme === 'dark' ? GROUP_COLORS_DARK : GROUP_COLORS_LIGHT;
    const counts = new Map<string, number>();
    const tagSet = new Set<string>();
    let minT = Infinity;
    let maxT = -Infinity;
    for (const n of data.nodes) {
      const g = topFolder(n.folder);
      counts.set(g, (counts.get(g) ?? 0) + 1);
      for (const tg of n.tags ?? []) {
        if (tg) tagSet.add(tg);
      }
      if (typeof n.mtime === 'number' && n.mtime > 0) {
        if (n.mtime < minT) minT = n.mtime;
        if (n.mtime > maxT) maxT = n.mtime;
      }
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));
    const map = new Map<string, string>();
    sorted.forEach((g, idx) => {
      map.set(g.name, palette[idx % palette.length]);
    });
    return {
      groups: sorted.slice(0, 12),
      colorMap: map,
      allTags: Array.from(tagSet).sort().slice(0, 40),
      minMtime: Number.isFinite(minT) ? minT : 0,
      maxMtime: Number.isFinite(maxT) ? maxT : 0,
    };
  }, [data.nodes, theme]);

  const filteredData = useMemo(() => {
    const terms = parseGraphFilterQuery(prefs.filterQuery);
    const dailyPrefix = dailyFolder.replace(/\/+$/, '').toLowerCase();
    const nodes = data.nodes.filter((n) => {
      if (!prefs.showOrphans && n.degree === 0) return false;
      if (prefs.hideDailyNotes && dailyPrefix) {
        const lowerPath = n.id.toLowerCase();
        if (lowerPath === dailyPrefix || lowerPath.startsWith(`${dailyPrefix}/`)) return false;
      }
      if (selectedTag && !(n.tags ?? []).some((tg) => tg.toLowerCase() === selectedTag.toLowerCase())) {
        return false;
      }
      if (!nodeMatchesGraphFilter(n, terms)) return false;
      return true;
    });
    const allowedIds = new Set(nodes.map((n) => n.id));
    const edges = data.edges.filter((e) => allowedIds.has(e.source) && allowedIds.has(e.target));
    return { nodes, edges };
  }, [data, prefs.showOrphans, prefs.hideDailyNotes, prefs.filterQuery, dailyFolder, selectedTag]);

  const matchedNodes = useMemo(() => {
    const q = graphQuery.trim().toLowerCase();
    if (!q) return [];
    return filteredData.nodes.filter((n) => n.title.toLowerCase().includes(q)).slice(0, 6);
  }, [filteredData.nodes, graphQuery]);

  const activeFilterCount =
    (prefs.showOrphans ? 0 : 1) +
    (prefs.hideDailyNotes ? 1 : 0) +
    (prefs.filterQuery.trim() ? 1 : 0) +
    (selectedTag ? 1 : 0) +
    (selectedGroup ? 1 : 0);

  // Timelapse animation loop
  useEffect(() => {
    if (!timelapseActive || !timelapsePlaying || maxMtime <= minMtime) return;
    let rafId = 0;
    let lastTs = performance.now();
    const span = maxMtime - minMtime;
    const durationMs = 7000 / timelapseSpeed;

    const step = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      setTimelapseTime((prev) => {
        const next = prev + (dt / durationMs) * span;
        if (next >= maxMtime) {
          setTimelapsePlaying(false);
          return maxMtime;
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [timelapseActive, timelapsePlaying, timelapseSpeed, minMtime, maxMtime]);

  // Redraw when display/timelapse settings change without rebuilding simulation
  useEffect(() => {
    drawRef.current?.();
  }, [
    timelapseActive,
    timelapseTime,
    prefs.arrows,
    prefs.textFade,
    prefs.nodeSize,
    prefs.linkThickness,
    selectedGroup,
  ]);

  // Live-update forces on the running simulation
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    const charge = sim.force('charge') as ReturnType<typeof forceManyBody<SimNode>> | undefined;
    if (charge) {
      charge.strength(-prefs.repelForce * 28);
    }
    const link = sim.force('link') as ReturnType<typeof forceLink<SimNode, SimulationLinkDatum<SimNode>>> | undefined;
    if (link) {
      link.distance(prefs.linkDistance);
      link.strength(prefs.linkForce);
    }
    const fx = sim.force('x') as ReturnType<typeof forceX<SimNode>> | undefined;
    const fy = sim.force('y') as ReturnType<typeof forceY<SimNode>> | undefined;
    if (fx) fx.strength(prefs.centerForce * 0.1);
    if (fy) fy.strength(prefs.centerForce * 0.1);
    sim.alpha(0.35).restart();
  }, [prefs.centerForce, prefs.repelForce, prefs.linkForce, prefs.linkDistance]);

  const startTimelapse = () => {
    if (maxMtime <= minMtime) {
      setTimelapseActive(true);
      setTimelapseTime(maxMtime || Date.now() / 1000);
      setTimelapsePlaying(false);
      return;
    }
    setTimelapseActive(true);
    setTimelapseTime(minMtime);
    setTimelapsePlaying(true);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || filteredData.nodes.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    let width = Math.max(container.clientWidth, 1);
    let height = Math.max(container.clientHeight, 1);

    const nodeRadius = (n: SimNode) =>
      (4 + Math.sqrt(Math.max(n.degree, 0)) * 1.55) * prefsRef.current.nodeSize;

    const groupNames = Array.from(new Set(filteredData.nodes.map((n) => topFolder(n.folder))));
    const groupAngle = new Map<string, number>();
    groupNames.forEach((g, i) => {
      groupAngle.set(g, (i / Math.max(groupNames.length, 1)) * Math.PI * 2);
    });

    const isDense = filteredData.nodes.length > 60;
    const ringRadius = isDense ? 240 : 120;

    const nodes: SimNode[] = filteredData.nodes.map((n, i) => {
      const group = topFolder(n.folder);
      const baseAngle = groupAngle.get(group) ?? 0;
      const jitterAngle = baseAngle + ((i * 2.39996) % 1.4) - 0.7;
      const r = ringRadius * (0.45 + ((i * 0.37) % 0.9));
      return {
        id: n.id,
        title: n.title,
        folder: n.folder,
        tags: n.tags ?? [],
        group,
        color: colorMap.get(group) ?? (theme === 'dark' ? '#818CF8' : '#4F46E5'),
        degree: n.degree,
        mtime: n.mtime ?? 0,
        x: Math.cos(jitterAngle) * r,
        y: Math.sin(jitterAngle) * r,
      };
    });

    const edges = filteredData.edges.map((e) => ({ source: e.source, target: e.target }));

    const linkForce = forceLink<SimNode, SimulationLinkDatum<SimNode>>(edges)
      .id((d) => d.id)
      .distance(prefsRef.current.linkDistance)
      .strength(prefsRef.current.linkForce);

    const simulation = forceSimulation<SimNode>(nodes)
      .force('link', linkForce)
      .force(
        'charge',
        forceManyBody<SimNode>()
          .strength(-prefsRef.current.repelForce * 28)
          .distanceMax(isDense ? 820 : 520),
      )
      .force(
        'collide',
        forceCollide<SimNode>()
          .radius((d) => nodeRadius(d) + (isDense ? 16 : 22))
          .iterations(2),
      )
      .force('x', forceX<SimNode>(0).strength(prefsRef.current.centerForce * 0.1))
      .force('y', forceY<SimNode>(0).strength(prefsRef.current.centerForce * 0.1))
      .force('center', forceCenter(0, 0))
      .alphaDecay(0.03)
      .velocityDecay(0.38)
      .stop();
    simRef.current = simulation;

    const warmupTicks = isDense ? 180 : 120;
    for (let i = 0; i < warmupTicks; i += 1) {
      simulation.tick();
    }

    let camX = 0;
    let camY = 0;
    let zoom = 1;

    const fitToView = () => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const n of nodes) {
        minX = Math.min(minX, n.x);
        maxX = Math.max(maxX, n.x);
        minY = Math.min(minY, n.y);
        maxY = Math.max(maxY, n.y);
      }
      const spanX = Math.max(maxX - minX + 160, 220);
      const spanY = Math.max(maxY - minY + 160, 220);
      camX = -(minX + maxX) / 2;
      camY = -(minY + maxY) / 2;
      zoom = Math.max(0.18, Math.min(1.35, Math.min(width / spanX, height / spanY) * 0.9));
      draw();
    };
    fitViewRef.current = fitToView;

    let hovered: SimNode | null = null;
    let dragged: SimNode | null = null;
    let panning = false;
    let pointerMoved = false;
    let lastX = 0;
    let lastY = 0;

    focusNodeRef.current = (nodeId: string) => {
      const target = nodes.find((n) => n.id === nodeId);
      if (!target) return;
      camX = -target.x;
      camY = -target.y;
      zoom = Math.max(zoom, 1.35);
      hovered = target;
      draw();
    };

    const resolvedEdges = linkForce.links() as SimEdge[];
    const isDark = theme === 'dark';
    const colors = {
      edge: isDark ? 'rgba(148, 163, 184, 0.42)' : 'rgba(71, 85, 105, 0.4)',
      edgeHover: isDark ? 'rgba(165, 180, 252, 0.95)' : 'rgba(79, 70, 229, 0.9)',
      ring: isDark ? '#0C0D12' : '#F8F9FB',
      label: isDark ? '#E8EAF2' : '#0F172A',
      labelBg: isDark ? 'rgba(12, 13, 18, 0.72)' : 'rgba(248, 249, 251, 0.82)',
    };

    const draw = () => {
      const p = prefsRef.current;
      const cutoff = timelapseTimeRef.current;
      const isVisible = (n: SimNode) => cutoff === Infinity || n.mtime <= cutoff;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);
      ctx.translate(width / 2, height / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(camX, camY);

      const neighbors = new Set<string>();
      if (hovered) {
        neighbors.add(hovered.id);
        for (const e of resolvedEdges) {
          if (!isVisible(e.source) || !isVisible(e.target)) continue;
          if (e.source.id === hovered.id) neighbors.add(e.target.id);
          if (e.target.id === hovered.id) neighbors.add(e.source.id);
        }
      }

      const activeGroup = selectedGroup;

      for (const e of resolvedEdges) {
        if (!isVisible(e.source) || !isVisible(e.target)) continue;
        const isHoveredEdge =
          hovered !== null && (e.source.id === hovered.id || e.target.id === hovered.id);
        const inSelectedGroup =
          !activeGroup || e.source.group === activeGroup || e.target.group === activeGroup;

        if (hovered && !isHoveredEdge) continue;
        if (!hovered && activeGroup && !inSelectedGroup) continue;

        ctx.beginPath();
        ctx.moveTo(e.source.x, e.source.y);
        ctx.lineTo(e.target.x, e.target.y);
        ctx.strokeStyle = isHoveredEdge ? colors.edgeHover : colors.edge;
        ctx.lineWidth = ((isHoveredEdge ? 2.1 : 1.1) * p.linkThickness) / zoom;
        ctx.stroke();

        if (p.arrows) {
          const dx = e.target.x - e.source.x;
          const dy = e.target.y - e.source.y;
          const len = Math.hypot(dx, dy);
          const targetR = nodeRadius(e.target);
          if (len > targetR + 6) {
            const angle = Math.atan2(dy, dx);
            const arrowLen = (6 * Math.min(1.4, p.linkThickness)) / zoom;
            const ax = e.target.x - Math.cos(angle) * (targetR + 2 / zoom);
            const ay = e.target.y - Math.sin(angle) * (targetR + 2 / zoom);
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(
              ax - arrowLen * Math.cos(angle - Math.PI / 6),
              ay - arrowLen * Math.sin(angle - Math.PI / 6),
            );
            ctx.lineTo(
              ax - arrowLen * Math.cos(angle + Math.PI / 6),
              ay - arrowLen * Math.sin(angle + Math.PI / 6),
            );
            ctx.closePath();
            ctx.fillStyle = isHoveredEdge ? colors.edgeHover : colors.edge;
            ctx.fill();
          }
        }
      }

      const currentActive = activePathRef.current;
      const fontSize = Math.max(9.5, Math.min(12.5, 11 / zoom));
      ctx.font = `500 ${fontSize}px 'Geist', -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      for (const n of nodes) {
        if (!isVisible(n)) continue;
        const r = nodeRadius(n);
        const isCurrent = n.id === currentActive;
        const isHovered = hovered?.id === n.id;
        const matchesHover = !hovered || neighbors.has(n.id);
        const matchesGroup = !activeGroup || n.group === activeGroup;
        const dimmed = !matchesHover || !matchesGroup;

        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.globalAlpha = dimmed ? 0.14 : isCurrent || isHovered ? 1 : 0.9;
        ctx.fill();

        if (!dimmed || isCurrent || isHovered) {
          ctx.lineWidth = (isCurrent || isHovered ? 2.2 : 1.1) / zoom;
          ctx.strokeStyle = isCurrent || isHovered ? (isDark ? '#FFFFFF' : '#0F172A') : colors.ring;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // Fade labels smoothly based on zoom & textFade threshold slider
      const fadeThreshold = 0.7 + p.textFade * 0.45;
      const labelAlpha = Math.max(0, Math.min(1, (zoom - fadeThreshold + 0.5) / 0.5));

      for (const n of nodes) {
        if (!isVisible(n)) continue;
        const r = nodeRadius(n);
        const isCurrent = n.id === currentActive;
        const isHovered = hovered?.id === n.id;
        const matchesHover = !hovered || neighbors.has(n.id);
        const matchesGroup = !activeGroup || n.group === activeGroup;
        const alpha = isHovered || isCurrent ? 1 : matchesHover && matchesGroup ? labelAlpha : 0;
        if (alpha <= 0.04) continue;

        const label = n.title.length > 28 ? `${n.title.slice(0, 26)}...` : n.title;
        const y = n.y + r + 5 / zoom;
        ctx.globalAlpha = alpha;
        if (isHovered || isCurrent) {
          const w = ctx.measureText(label).width + 8 / zoom;
          const h = fontSize + 4 / zoom;
          ctx.fillStyle = colors.labelBg;
          ctx.fillRect(n.x - w / 2, y - 2 / zoom, w, h);
        }
        ctx.fillStyle = colors.label;
        ctx.fillText(label, n.x, y);
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    };
    drawRef.current = draw;

    const resize = () => {
      width = Math.max(container.clientWidth, 1);
      height = Math.max(container.clientHeight, 1);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      draw();
    };

    const toWorld = (sx: number, sy: number) => ({
      x: (sx - width / 2) / zoom - camX,
      y: (sy - height / 2) / zoom - camY,
    });

    const findNode = (wx: number, wy: number): SimNode | null => {
      const cutoff = timelapseTimeRef.current;
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const n = nodes[i];
        if (cutoff !== Infinity && n.mtime > cutoff) continue;
        const r = nodeRadius(n) + 5 / zoom;
        const dx = wx - n.x;
        const dy = wy - n.y;
        if (dx * dx + dy * dy <= r * r) return n;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const w = toWorld(sx, sy);
      const hit = findNode(w.x, w.y);
      lastX = sx;
      lastY = sy;
      pointerMoved = false;
      if (hit) {
        dragged = hit;
        dragged.fx = dragged.x;
        dragged.fy = dragged.y;
        simulation.alphaTarget(0.18).restart();
      } else {
        panning = true;
      }
      canvas.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const dx = sx - lastX;
      const dy = sy - lastY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) pointerMoved = true;

      if (dragged) {
        const w = toWorld(sx, sy);
        dragged.fx = w.x;
        dragged.fy = w.y;
        draw();
      } else if (panning) {
        camX += dx / zoom;
        camY += dy / zoom;
        draw();
      } else {
        const w = toWorld(sx, sy);
        const nextHover = findNode(w.x, w.y);
        if (nextHover !== hovered) {
          hovered = nextHover;
          canvas.style.cursor = hovered ? 'pointer' : 'grab';
          draw();
        }
      }
      lastX = sx;
      lastY = sy;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (dragged) {
        if (!pointerMoved) {
          onSelectNoteRef.current(dragged.id, e.ctrlKey || e.metaKey);
        }
        dragged.fx = null;
        dragged.fy = null;
        simulation.alphaTarget(0);
      }
      dragged = null;
      panning = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      zoom = Math.max(0.15, Math.min(3.5, zoom * factor));
      draw();
    };

    simulation.on('tick', draw);
    resize();
    fitToView();

    const ro = new ResizeObserver(resize);
    ro.observe(container);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      simRef.current = null;
      drawRef.current = null;
      simulation.stop();
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [filteredData, theme, selectedGroup, colorMap]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      {/* Compact top-left bar: scope, fit, node search */}
      <div
        className="absolute left-4 top-4 z-10 flex items-center gap-1 rounded-xl border p-1 text-xs shadow-sm"
        style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
      >
        <button
          type="button"
          onClick={() => setScope('global')}
          className="flex items-center gap-1 rounded-lg px-2 py-1 transition-colors"
          style={{
            background: scope === 'global' ? 'var(--accent-surface)' : undefined,
            color: scope === 'global' ? 'var(--accent-fg)' : 'var(--text-secondary)',
          }}
        >
          <Globe size={12} /> {t('graphView.global')}
        </button>
        <button
          type="button"
          disabled={!activePath}
          onClick={() => setScope('local')}
          className="flex items-center gap-1 rounded-lg px-2 py-1 transition-colors disabled:opacity-40"
          style={{
            background: scope === 'local' ? 'var(--accent-surface)' : undefined,
            color: scope === 'local' ? 'var(--accent-fg)' : 'var(--text-secondary)',
          }}
        >
          <Target size={12} /> {t('graphView.local')}
        </button>
        {scope === 'local' && (
          <select
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            aria-label={t('graphView.hops', { count: depth })}
            className="rounded-lg border px-1.5 py-1 text-xs outline-none"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            {[1, 2, 3].map((d) => (
              <option key={d} value={d}>
                {t('graphView.hops', { count: d })}
              </option>
            ))}
          </select>
        )}
        <span className="mx-0.5 h-4 w-px" style={{ background: 'var(--border)' }} />
        <button
          type="button"
          title={t('graphView.fitToView')}
          aria-label={t('graphView.fitToView')}
          onClick={() => fitViewRef.current?.()}
          className="rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Maximize2 size={12} />
        </button>
        <div
          className="flex items-center gap-1 rounded-lg border px-2 py-0.5 focus-within:border-[var(--accent)]"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
        >
          <Search size={11} style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={graphQuery}
            onChange={(e) => setGraphQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matchedNodes[0]) {
                e.preventDefault();
                onSelectNote(matchedNodes[0].id, e.ctrlKey || e.metaKey);
              }
            }}
            placeholder={t('graphView.searchPlaceholder')}
            aria-label={t('graphView.searchPlaceholder')}
            className="w-24 bg-transparent text-[11px] outline-none sm:w-32"
            style={{ color: 'var(--text-primary)' }}
          />
          {graphQuery && (
            <button
              type="button"
              aria-label={t('graphView.clearSearch')}
              onClick={() => setGraphQuery('')}
              style={{ color: 'var(--text-muted)' }}
            >
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      {/* Search matches */}
      {matchedNodes.length > 0 && (
        <div
          className="absolute left-4 top-16 z-10 flex max-w-md flex-wrap gap-1 rounded-xl border p-1.5 text-[11px] shadow-md"
          style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          {matchedNodes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => focusNodeRef.current?.(n.id)}
              onDoubleClick={() => onSelectNote(n.id)}
              title={n.title}
              className="rounded-md border px-2 py-0.5 transition-colors hover:border-[var(--accent)]"
              style={{
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {n.title}
            </button>
          ))}
        </div>
      )}

      {/* Top-right Obsidian-style settings drawer */}
      <div className="absolute right-4 top-4 z-20 flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={() => updatePrefs({ drawerOpen: !prefs.drawerOpen })}
          aria-expanded={prefs.drawerOpen}
          aria-label={t('graphView.filters')}
          className="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-sm transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            background: prefs.drawerOpen ? 'var(--accent-surface)' : 'var(--bg-sidebar)',
            borderColor: prefs.drawerOpen ? 'var(--accent)' : 'var(--border)',
            color: prefs.drawerOpen ? 'var(--accent-fg)' : 'var(--text-secondary)',
          }}
        >
          <Settings2 size={13} />
          <span>{t('graphView.filters')}</span>
          {activeFilterCount > 0 && (
            <span
              className="rounded-full px-1.5 py-0 text-[10px] font-semibold"
              style={{ background: 'var(--accent)', color: '#fff' }}
            >
              {activeFilterCount}
            </span>
          )}
        </button>

        {prefs.drawerOpen && (
          <div
            className="max-h-[calc(100vh-12rem)] w-64 overflow-y-auto rounded-xl border shadow-xl"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between border-b px-3 py-2 text-xs font-semibold"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span>{t('graphView.filters')}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={resetPrefs}
                  title={t('graphView.resetFilters')}
                  aria-label={t('graphView.resetFilters')}
                  className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <RotateCcw size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => updatePrefs({ drawerOpen: false })}
                  aria-label={t('settings.close')}
                  className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            {/* Filters section */}
            <div className="border-b px-3 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                className="mb-1.5 flex w-full items-center gap-1 text-[11px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {filtersOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                {t('graphView.filters')}
              </button>
              {filtersOpen && (
                <div className="space-y-2">
                  <div
                    className="flex items-center gap-1.5 rounded-lg border px-2 py-1 focus-within:border-[var(--accent)]"
                    style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
                  >
                    <Search size={11} style={{ color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      value={prefs.filterQuery}
                      onChange={(e) => updatePrefs({ filterQuery: e.target.value })}
                      placeholder={t('graphView.filterQueryPlaceholder')}
                      aria-label={t('graphView.filterQueryPlaceholder')}
                      className="w-full bg-transparent text-[11px] outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                    {prefs.filterQuery && (
                      <button
                        type="button"
                        onClick={() => updatePrefs({ filterQuery: '' })}
                        aria-label={t('graphView.clearSearch')}
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                  <SwitchRow
                    label={t('graphView.orphans')}
                    checked={prefs.showOrphans}
                    onChange={(v) => updatePrefs({ showOrphans: v })}
                  />
                  <SwitchRow
                    label={t('graphView.hideDailyNotes')}
                    checked={prefs.hideDailyNotes}
                    onChange={(v) => updatePrefs({ hideDailyNotes: v })}
                  />
                  {allTags.length > 0 && (
                    <div className="pt-1">
                      <select
                        value={selectedTag ?? ''}
                        onChange={(e) => setSelectedTag(e.target.value || null)}
                        aria-label={t('graphView.tagFilter')}
                        className="w-full rounded-lg border px-2 py-1 text-[11px] outline-none"
                        style={{
                          background: 'var(--bg-base)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <option value="">{t('graphView.allTags')}</option>
                        {allTags.map((tg) => (
                          <option key={tg} value={tg}>
                            #{tg}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Groups section */}
            {groups.length > 0 && (
              <div className="border-b px-3 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setGroupsOpen((v) => !v)}
                  className="flex w-full items-center gap-1 text-[11px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {groupsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  {t('graphView.groups')}
                </button>
                {groupsOpen && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {groups.map((g) => {
                      const active = selectedGroup === g.name;
                      const color = colorMap.get(g.name) ?? 'var(--accent)';
                      return (
                        <button
                          key={g.name}
                          type="button"
                          onClick={() => setSelectedGroup(active ? null : g.name)}
                          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                          style={{
                            background: active ? 'var(--accent-surface)' : undefined,
                            color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                          }}
                        >
                          <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                          <span>{g.name}</span>
                          <span className="opacity-60">{g.count}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Display section */}
            <div className="border-b px-3 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => setDisplayOpen((v) => !v)}
                className="mb-1.5 flex w-full items-center gap-1 text-[11px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {displayOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                {t('graphView.display')}
              </button>
              {displayOpen && (
                <div className="space-y-2.5">
                  <SwitchRow
                    label={t('graphView.arrows')}
                    checked={prefs.arrows}
                    onChange={(v) => updatePrefs({ arrows: v })}
                  />
                  <SliderRow
                    label={t('graphView.textFade')}
                    value={prefs.textFade}
                    min={-2}
                    max={2}
                    step={0.1}
                    onChange={(v) => updatePrefs({ textFade: v })}
                  />
                  <SliderRow
                    label={t('graphView.nodeSize')}
                    value={prefs.nodeSize}
                    min={0.5}
                    max={2}
                    step={0.05}
                    onChange={(v) => updatePrefs({ nodeSize: v })}
                  />
                  <SliderRow
                    label={t('graphView.linkThickness')}
                    value={prefs.linkThickness}
                    min={0.5}
                    max={3}
                    step={0.1}
                    onChange={(v) => updatePrefs({ linkThickness: v })}
                  />
                  <button
                    type="button"
                    onClick={startTimelapse}
                    className="w-full rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    style={{
                      background: 'var(--bg-base)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {t('graphView.animate')}
                  </button>
                </div>
              )}
            </div>

            {/* Forces section */}
            <div className="px-3 py-2">
              <button
                type="button"
                onClick={() => setForcesOpen((v) => !v)}
                className="mb-1.5 flex w-full items-center gap-1 text-[11px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {forcesOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                {t('graphView.forces')}
              </button>
              {forcesOpen && (
                <div className="space-y-2.5">
                  <SliderRow
                    label={t('graphView.centerForce')}
                    value={prefs.centerForce}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => updatePrefs({ centerForce: v })}
                  />
                  <SliderRow
                    label={t('graphView.repelForce')}
                    value={prefs.repelForce}
                    min={1}
                    max={20}
                    step={0.5}
                    onChange={(v) => updatePrefs({ repelForce: v })}
                  />
                  <SliderRow
                    label={t('graphView.linkForce')}
                    value={prefs.linkForce}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(v) => updatePrefs({ linkForce: v })}
                  />
                  <SliderRow
                    label={t('graphView.linkDistance')}
                    value={prefs.linkDistance}
                    min={30}
                    max={300}
                    step={5}
                    onChange={(v) => updatePrefs({ linkDistance: v })}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Timelapse playback bar */}
      {timelapseActive && (
        <div
          className="absolute bottom-4 left-1/2 z-20 flex w-[min(90%,420px)] -translate-x-1/2 items-center gap-2.5 rounded-xl border px-3 py-2 text-xs shadow-xl"
          style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          <button
            type="button"
            onClick={() => {
              if (timelapseTime >= maxMtime) setTimelapseTime(minMtime);
              setTimelapsePlaying((v) => !v);
            }}
            aria-label={timelapsePlaying ? t('graphView.pause') : t('graphView.play')}
            className="rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--accent)' }}
          >
            {timelapsePlaying ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <input
            type="range"
            min={minMtime}
            max={Math.max(minMtime + 1, maxMtime)}
            value={Math.max(minMtime, Math.min(maxMtime, timelapseTime))}
            onChange={(e) => {
              setTimelapsePlaying(false);
              setTimelapseTime(Number(e.target.value));
            }}
            aria-label={t('graphView.timelapse')}
            className="min-w-0 flex-1 cursor-pointer accent-[var(--accent)]"
          />
          <span
            className="shrink-0 font-mono text-[10px]"
            style={{ color: 'var(--text-muted)' }}
          >
            {formatDate(timelapseTime)}
          </span>
          <button
            type="button"
            onClick={() => setTimelapseSpeed((s) => (s === 1 ? 2 : 1))}
            className="shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            {timelapseSpeed}x
          </button>
          <button
            type="button"
            onClick={() => {
              setTimelapsePlaying(false);
              setTimelapseActive(false);
              setTimelapseTime(Infinity);
            }}
            aria-label={t('graphView.closeTimelapse')}
            className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {filteredData.nodes.length === 0 ? (
        <div
          className="flex h-full items-center justify-center text-sm"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('graphView.empty')}
        </div>
      ) : (
        <canvas ref={canvasRef} className="block h-full w-full" />
      )}
    </div>
  );
}
