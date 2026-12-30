import { useEffect, useRef, useState } from 'react';
import { Globe, Target } from 'lucide-react';
import { api } from '../api';
import type { GraphData } from '../types';

interface SimNode {
  id: string;
  title: string;
  degree: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface SimEdge {
  source: SimNode;
  target: SimNode;
}

interface GraphViewProps {
  activePath: string | null;
  onSelectNote: (path: string) => void;
  theme: 'dark' | 'light';
}

export function GraphView({ activePath, onSelectNote, theme }: GraphViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scope, setScope] = useState<'global' | 'local'>('global');
  const [depth, setDepth] = useState(1);
  const [data, setData] = useState<GraphData>({ nodes: [], edges: [] });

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

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    let width = container.clientWidth;
    let height = container.clientHeight;
    const resize = () => {
      width = container.clientWidth;
      height = container.clientHeight;
      canvas.width = Math.max(1, width * dpr);
      canvas.height = Math.max(1, height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // Initialize simulation nodes in a circle
    const count = Math.max(data.nodes.length, 1);
    const radius = Math.min(width, height) * 0.28;
    const nodes: SimNode[] = data.nodes.map((n, i) => {
      const angle = (i / count) * Math.PI * 2;
      return {
        id: n.id,
        title: n.title,
        degree: n.degree,
        x: Math.cos(angle) * radius * (0.6 + (i % 3) * 0.2),
        y: Math.sin(angle) * radius * (0.6 + (i % 3) * 0.2),
        vx: 0,
        vy: 0,
      };
    });
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const edges: SimEdge[] = data.edges
      .map((e) => {
        const s = nodeMap.get(e.source);
        const t = nodeMap.get(e.target);
        return s && t ? { source: s, target: t } : null;
      })
      .filter((e): e is SimEdge => e !== null);

    let camX = 0;
    let camY = 0;
    let zoom = 1;
    let hovered: SimNode | null = null;
    let dragged: SimNode | null = null;
    let panning = false;
    let pointerMoved = false;
    let lastX = 0;
    let lastY = 0;

    const toWorld = (sx: number, sy: number) => ({
      x: (sx - width / 2) / zoom - camX,
      y: (sy - height / 2) / zoom - camY,
    });

    const nodeRadius = (n: SimNode) => 5 + Math.min(n.degree, 10) * 1.1;

    const findNode = (wx: number, wy: number): SimNode | null => {
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const n = nodes[i];
        const r = nodeRadius(n) + 6;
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
        dragged.x = w.x;
        dragged.y = w.y;
        dragged.vx = 0;
        dragged.vy = 0;
      } else if (panning) {
        camX += dx / zoom;
        camY += dy / zoom;
      } else {
        const w = toWorld(sx, sy);
        hovered = findNode(w.x, w.y);
        canvas.style.cursor = hovered ? 'pointer' : 'grab';
      }
      lastX = sx;
      lastY = sy;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (dragged && !pointerMoved) {
        onSelectNote(dragged.id);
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
      zoom = Math.max(0.25, Math.min(3.5, zoom * factor));
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    const isDark = theme === 'dark';
    const colors = {
      edge: isDark ? 'rgba(130, 130, 150, 0.28)' : 'rgba(100, 100, 120, 0.26)',
      edgeActive: isDark ? 'rgba(161, 149, 250, 0.85)' : 'rgba(109, 92, 231, 0.85)',
      node: isDark ? '#76768a' : '#858599',
      nodeActive: isDark ? '#8b7cf6' : '#6d5ce7',
      nodeNeighbor: isDark ? '#c4b5fd' : '#8f80ef',
      label: isDark ? '#d4d4dc' : '#2a2a33',
      labelMuted: isDark ? 'rgba(180, 180, 195, 0.45)' : 'rgba(80, 80, 95, 0.4)',
    };

    let raf = 0;
    const step = () => {
      // Force simulation
      const repulsion = 3600;
      const springLen = 110;
      const springK = 0.04;
      const gravity = 0.008;

      for (let i = 0; i < nodes.length; i += 1) {
        const a = nodes[i];
        if (a === dragged) continue;
        a.vx += -a.x * gravity;
        a.vy += -a.y * gravity;
        for (let j = i + 1; j < nodes.length; j += 1) {
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy + 25;
          const dist = Math.sqrt(distSq);
          const force = repulsion / distSq;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          a.vx -= fx;
          a.vy -= fy;
          if (b !== dragged) {
            b.vx += fx;
            b.vy += fy;
          }
        }
      }

      for (const e of edges) {
        const dx = e.target.x - e.source.x;
        const dy = e.target.y - e.source.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const diff = (dist - springLen) * springK;
        const fx = (dx / dist) * diff;
        const fy = (dy / dist) * diff;
        if (e.source !== dragged) {
          e.source.vx += fx;
          e.source.vy += fy;
        }
        if (e.target !== dragged) {
          e.target.vx -= fx;
          e.target.vy -= fy;
        }
      }

      for (const n of nodes) {
        if (n === dragged) continue;
        n.vx *= 0.85;
        n.vy *= 0.85;
        n.x += n.vx;
        n.y += n.vy;
      }

      // Draw
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);
      ctx.translate(width / 2, height / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(camX, camY);

      const neighbors = new Set<string>();
      if (hovered) {
        neighbors.add(hovered.id);
        for (const e of edges) {
          if (e.source.id === hovered.id) neighbors.add(e.target.id);
          if (e.target.id === hovered.id) neighbors.add(e.source.id);
        }
      }

      // Edges
      for (const e of edges) {
        const highlighted =
          hovered && (e.source.id === hovered.id || e.target.id === hovered.id);
        ctx.beginPath();
        ctx.moveTo(e.source.x, e.source.y);
        ctx.lineTo(e.target.x, e.target.y);
        ctx.strokeStyle = highlighted ? colors.edgeActive : colors.edge;
        ctx.lineWidth = highlighted ? 1.8 / zoom : 1 / zoom;
        ctx.stroke();
      }

      // Nodes
      ctx.font = `${Math.max(10, 11.5 / zoom)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      for (const n of nodes) {
        const r = nodeRadius(n);
        const isCurrent = n.id === activePath;
        const isHovered = hovered?.id === n.id;
        const isNeighbor = hovered ? neighbors.has(n.id) : true;

        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        if (isCurrent || isHovered) {
          ctx.fillStyle = colors.nodeActive;
        } else if (hovered && isNeighbor) {
          ctx.fillStyle = colors.nodeNeighbor;
        } else {
          ctx.fillStyle = colors.node;
        }
        ctx.globalAlpha = hovered && !isNeighbor ? 0.35 : 1;
        ctx.fill();

        ctx.fillStyle = hovered && !isNeighbor ? colors.labelMuted : colors.label;
        ctx.fillText(n.title, n.x, n.y + r + 5);
        ctx.globalAlpha = 1;
      }

      ctx.restore();
      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [data, activePath, onSelectNote, theme]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <div
        className="absolute left-4 top-4 z-10 flex items-center gap-1 rounded-lg border p-1 text-xs"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
        }}
      >
        <button
          type="button"
          onClick={() => setScope('global')}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors"
          style={{
            background: scope === 'global' ? 'var(--bg-active)' : undefined,
            color: scope === 'global' ? 'var(--text-primary)' : 'var(--text-secondary)',
          }}
        >
          <Globe size={12} /> Global
        </button>
        <button
          type="button"
          disabled={!activePath}
          onClick={() => setScope('local')}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors disabled:opacity-40"
          style={{
            background: scope === 'local' ? 'var(--bg-active)' : undefined,
            color: scope === 'local' ? 'var(--text-primary)' : 'var(--text-secondary)',
          }}
        >
          <Target size={12} /> Local
        </button>
        {scope === 'local' && (
          <select
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            className="ml-1 rounded-md border px-1.5 py-1 text-xs outline-none"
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
      </div>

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
