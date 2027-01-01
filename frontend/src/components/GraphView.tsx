import { useEffect, useMemo, useRef, useState } from 'react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import { Globe, Maximize2, Search, Tag, Target, X } from 'lucide-react';
import { api } from '../api';
import type { GraphData } from '../types';

interface SimNode extends SimulationNodeDatum {
  id: string;
  title: string;
  folder: string;
  group: string;
  color: string;
  degree: number;
  x: number;
  y: number;
}

interface SimEdge extends SimulationLinkDatum<SimNode> {
  source: SimNode;
  target: SimNode;
}

interface GraphViewProps {
  activePath: string | null;
  onSelectNote: (path: string) => void;
  theme: 'dark' | 'light';
}

const GROUP_COLORS_DARK = [
  '#818CF8', // indigo
  '#34D399', // emerald
  '#FBBF24', // amber
  '#38BDF8', // sky
  '#FB7185', // rose
  '#A78BFA', // violet
  '#2DD4BF', // teal
  '#F97316', // orange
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

export function GraphView({ activePath, onSelectNote, theme }: GraphViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fitViewRef = useRef<(() => void) | null>(null);
  const onSelectNoteRef = useRef(onSelectNote);
  const activePathRef = useRef(activePath);

  const [scope, setScope] = useState<'global' | 'local'>('global');
  const [depth, setDepth] = useState(1);
  const [showOrphans, setShowOrphans] = useState(true);
  const [showLabels, setShowLabels] = useState<'auto' | 'all' | 'off'>('auto');
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [graphQuery, setGraphQuery] = useState('');
  const [data, setData] = useState<GraphData>({ nodes: [], edges: [] });

  const matchedNodes = useMemo(() => {
    const q = graphQuery.trim().toLowerCase();
    if (!q) return [];
    return data.nodes.filter((n) => n.title.toLowerCase().includes(q)).slice(0, 6);
  }, [data.nodes, graphQuery]);

  onSelectNoteRef.current = onSelectNote;
  activePathRef.current = activePath;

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

  const { groups, colorMap } = useMemo(() => {
    const palette = theme === 'dark' ? GROUP_COLORS_DARK : GROUP_COLORS_LIGHT;
    const counts = new Map<string, number>();
    for (const n of data.nodes) {
      const g = topFolder(n.folder);
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));
    const map = new Map<string, string>();
    sorted.forEach((g, idx) => {
      map.set(g.name, palette[idx % palette.length]);
    });
    return { groups: sorted.slice(0, 8), colorMap: map };
  }, [data.nodes, theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || data.nodes.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const filteredNodes = showOrphans
      ? data.nodes
      : data.nodes.filter((n) => n.degree > 0);
    const allowedIds = new Set(filteredNodes.map((n) => n.id));
    const filteredEdges = data.edges.filter(
      (e) => allowedIds.has(e.source) && allowedIds.has(e.target),
    );
    if (filteredNodes.length === 0) return;

    const dpr = window.devicePixelRatio || 1;
    let width = Math.max(container.clientWidth, 1);
    let height = Math.max(container.clientHeight, 1);

    const nodeRadius = (n: SimNode) => 4 + Math.sqrt(Math.max(n.degree, 0)) * 1.55;

    // Seed positions grouped radially by top-level folder so clusters form immediately
    const groupNames = Array.from(new Set(filteredNodes.map((n) => topFolder(n.folder))));
    const groupAngle = new Map<string, number>();
    groupNames.forEach((g, i) => {
      groupAngle.set(g, (i / Math.max(groupNames.length, 1)) * Math.PI * 2);
    });

    const isDense = filteredNodes.length > 60;
    const ringRadius = isDense ? 240 : 120;

    const nodes: SimNode[] = filteredNodes.map((n, i) => {
      const group = topFolder(n.folder);
      const baseAngle = groupAngle.get(group) ?? 0;
      const jitterAngle = baseAngle + ((i * 2.39996) % 1.4) - 0.7;
      const r = ringRadius * (0.45 + ((i * 0.37) % 0.9));
      return {
        id: n.id,
        title: n.title,
        folder: n.folder,
        group,
        color: colorMap.get(group) ?? (theme === 'dark' ? '#818CF8' : '#4F46E5'),
        degree: n.degree,
        x: Math.cos(jitterAngle) * r,
        y: Math.sin(jitterAngle) * r,
      };
    });

    const edges = filteredEdges.map((e) => ({ source: e.source, target: e.target }));

    // Degree-weighted link strength prevents mega-hubs (like Home) from collapsing everything into a hairball
    const linkForce = forceLink<SimNode, SimulationLinkDatum<SimNode>>(edges)
      .id((d) => d.id)
      .distance(isDense ? 135 : 95)
      .strength((link) => {
        const s = link.source as SimNode;
        const t = link.target as SimNode;
        const minDeg = Math.max(1, Math.min(s.degree || 1, t.degree || 1));
        return Math.min(0.6, 1 / Math.sqrt(minDeg * 2.2));
      });

    const simulation = forceSimulation<SimNode>(nodes)
      .force('link', linkForce)
      .force(
        'charge',
        forceManyBody<SimNode>()
          .strength(isDense ? -380 : -260)
          .distanceMax(isDense ? 820 : 500),
      )
      .force(
        'collide',
        forceCollide<SimNode>()
          .radius((d) => nodeRadius(d) + (isDense ? 18 : 24))
          .iterations(2),
      )
      .force('x', forceX<SimNode>(0).strength(isDense ? 0.045 : 0.03))
      .force('y', forceY<SimNode>(0).strength(isDense ? 0.045 : 0.03))
      .force('center', forceCenter(0, 0))
      .alphaDecay(0.03)
      .velocityDecay(0.38)
      .stop();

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
      zoom = Math.max(
        0.18,
        Math.min(1.35, Math.min(width / spanX, height / spanY) * 0.9),
      );
      draw();
    };
    fitViewRef.current = fitToView;

    let hovered: SimNode | null = null;
    let dragged: SimNode | null = null;
    let panning = false;
    let pointerMoved = false;
    let lastX = 0;
    let lastY = 0;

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
          if (e.source.id === hovered.id) neighbors.add(e.target.id);
          if (e.target.id === hovered.id) neighbors.add(e.source.id);
        }
      }

      const activeGroup = selectedGroup;

      // Edges: clearly visible at rest, stronger on hover
      for (const e of resolvedEdges) {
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
        ctx.lineWidth = (isHoveredEdge ? 2.1 : 1.15) / zoom;
        ctx.stroke();
      }

      const currentActive = activePathRef.current;
      const fontSize = Math.max(9.5, Math.min(12.5, 11 / zoom));
      ctx.font = `500 ${fontSize}px 'Geist', -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      // Draw nodes with clean surface halo so overlapping circles stay legible
      for (const n of nodes) {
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

      // Labels drawn in a second pass so they always sit above nodes/edges
      for (const n of nodes) {
        const r = nodeRadius(n);
        const isCurrent = n.id === currentActive;
        const isHovered = hovered?.id === n.id;
        const matchesHover = !hovered || neighbors.has(n.id);
        const matchesGroup = !activeGroup || n.group === activeGroup;
        const shouldDrawLabel =
          isHovered ||
          isCurrent ||
          (showLabels === 'all' && matchesHover && matchesGroup) ||
          (showLabels === 'auto' &&
            matchesHover &&
            matchesGroup &&
            (hovered !== null || !isDense || zoom >= 1.15 || n.degree >= 24));

        if (!shouldDrawLabel) continue;
        const label = n.title.length > 28 ? `${n.title.slice(0, 26)}...` : n.title;
        const y = n.y + r + 5 / zoom;
        if (isHovered || isCurrent) {
          const w = ctx.measureText(label).width + 8 / zoom;
          const h = fontSize + 4 / zoom;
          ctx.fillStyle = colors.labelBg;
          ctx.fillRect(n.x - w / 2, y - 2 / zoom, w, h);
        }
        ctx.fillStyle = colors.label;
        ctx.fillText(label, n.x, y);
      }

      ctx.restore();
    };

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
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const n = nodes[i];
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
          onSelectNoteRef.current(dragged.id);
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
      simulation.stop();
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [data, theme, showOrphans, showLabels, selectedGroup, colorMap]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      {/* Controls */}
      <div
        className="absolute left-4 top-4 z-10 flex flex-wrap items-center gap-1 rounded-xl border p-1 text-xs"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
        }}
      >
        <button
          type="button"
          onClick={() => setScope('global')}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 transition-colors"
          style={{
            background: scope === 'global' ? 'var(--accent-surface)' : undefined,
            color: scope === 'global' ? 'var(--accent-fg)' : 'var(--text-secondary)',
          }}
        >
          <Globe size={12} /> Global
        </button>
        <button
          type="button"
          disabled={!activePath}
          onClick={() => setScope('local')}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 transition-colors disabled:opacity-40"
          style={{
            background: scope === 'local' ? 'var(--accent-surface)' : undefined,
            color: scope === 'local' ? 'var(--accent-fg)' : 'var(--text-secondary)',
          }}
        >
          <Target size={12} /> Local
        </button>
        {scope === 'local' && (
          <select
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            className="rounded-lg border px-1.5 py-1 text-xs outline-none"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <option value={1}>1 hop</option>
            <option value={2}>2 hops</option>
            <option value={3}>3 hops</option>
          </select>
        )}
        <span className="mx-0.5 h-4 w-px" style={{ background: 'var(--border)' }} />
        <button
          type="button"
          onClick={() => setShowOrphans((v) => !v)}
          className="rounded-lg px-2 py-1 transition-colors"
          style={{
            background: showOrphans ? undefined : 'var(--accent-surface)',
            color: showOrphans ? 'var(--text-muted)' : 'var(--accent-fg)',
          }}
        >
          {showOrphans ? 'Orphans: on' : 'Orphans: off'}
        </button>
        <button
          type="button"
          onClick={() =>
            setShowLabels((prev) => (prev === 'auto' ? 'all' : prev === 'all' ? 'off' : 'auto'))
          }
          className="flex items-center gap-1 rounded-lg px-2 py-1 transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Tag size={11} /> Labels: {showLabels}
        </button>
        <button
          type="button"
          title="Fit graph to view"
          onClick={() => fitViewRef.current?.()}
          className="rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Maximize2 size={12} />
        </button>
        <span className="mx-0.5 h-4 w-px" style={{ background: 'var(--border)' }} />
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
                onSelectNote(matchedNodes[0].id);
              }
            }}
            placeholder="Find node..."
            className="w-24 bg-transparent text-[11px] outline-none sm:w-32"
            style={{ color: 'var(--text-primary)' }}
          />
          {graphQuery && (
            <button
              type="button"
              aria-label="Clear graph search"
              onClick={() => setGraphQuery('')}
              style={{ color: 'var(--text-muted)' }}
            >
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      {matchedNodes.length > 0 && (
        <div
          className="absolute left-4 top-16 z-10 flex flex-wrap gap-1 rounded-xl border p-1.5 text-[11px]"
          style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          {matchedNodes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => onSelectNote(n.id)}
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

      {/* Folder color legend */}
      {groups.length > 1 && (
        <div
          className="absolute bottom-4 left-4 z-10 flex max-w-[90%] flex-wrap items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px]"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          {groups.map((g) => {
            const active = selectedGroup === g.name;
            const color = colorMap.get(g.name) ?? 'var(--accent)';
            return (
              <button
                key={g.name}
                type="button"
                onClick={() => setSelectedGroup(active ? null : g.name)}
                className="flex items-center gap-1.5 rounded-md px-1.5 py-0.5 transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  background: active ? 'var(--accent-surface)' : undefined,
                  color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: color }}
                />
                <span>{g.name}</span>
                <span className="opacity-60">{g.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {data.nodes.length === 0 ? (
        <div
          className="flex h-full items-center justify-center text-sm"
          style={{ color: 'var(--text-muted)' }}
        >
          No notes to display in the graph yet.
        </div>
      ) : (
        <canvas ref={canvasRef} className="block h-full w-full" />
      )}
    </div>
  );
}
