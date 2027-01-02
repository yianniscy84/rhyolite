import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import { ChevronDown, ChevronRight, Maximize2, Network, Settings2 } from 'lucide-react';
import { api } from '../api';
import type { GraphData } from '../types';

export const LOCAL_GRAPH_STORAGE_KEY = 'rhyolite_local_graph';

export interface LocalGraphPrefs {
  open: boolean;
  depth: 1 | 2 | 3;
  incoming: boolean;
  outgoing: boolean;
}

const DEFAULT_PREFS: LocalGraphPrefs = {
  open: true,
  depth: 1,
  incoming: true,
  outgoing: true,
};

export function loadLocalGraphPrefs(): LocalGraphPrefs {
  try {
    const raw = localStorage.getItem(LOCAL_GRAPH_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<LocalGraphPrefs>;
    const depth =
      parsed.depth === 1 || parsed.depth === 2 || parsed.depth === 3
        ? parsed.depth
        : DEFAULT_PREFS.depth;
    return {
      open: typeof parsed.open === 'boolean' ? parsed.open : DEFAULT_PREFS.open,
      depth,
      incoming: typeof parsed.incoming === 'boolean' ? parsed.incoming : DEFAULT_PREFS.incoming,
      outgoing: typeof parsed.outgoing === 'boolean' ? parsed.outgoing : DEFAULT_PREFS.outgoing,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveLocalGraphPrefs(prefs: LocalGraphPrefs): void {
  try {
    localStorage.setItem(LOCAL_GRAPH_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

interface MiniNode extends SimulationNodeDatum {
  id: string;
  title: string;
  isCenter: boolean;
  x: number;
  y: number;
}

interface MiniEdge extends SimulationLinkDatum<MiniNode> {
  source: MiniNode;
  target: MiniNode;
}

export interface LocalGraphPanelProps {
  activePath: string | null;
  refreshKey?: number;
  theme: 'dark' | 'light';
  onSelectNote: (path: string) => void;
  onOpenFullGraph?: () => void;
}

function filterNeighborhood(
  data: GraphData,
  centerId: string,
  depth: number,
  incoming: boolean,
  outgoing: boolean,
): GraphData {
  if (incoming && outgoing) return data;
  const adj = new Map<string, Set<string>>();
  for (const edge of data.edges) {
    if (outgoing) {
      if (!adj.has(edge.source)) adj.set(edge.source, new Set());
      adj.get(edge.source)!.add(edge.target);
    }
    if (incoming) {
      if (!adj.has(edge.target)) adj.set(edge.target, new Set());
      adj.get(edge.target)!.add(edge.source);
    }
  }

  const included = new Set<string>([centerId]);
  let frontier = new Set<string>([centerId]);
  for (let d = 0; d < depth; d += 1) {
    const next = new Set<string>();
    for (const id of frontier) {
      for (const neighbor of adj.get(id) ?? []) {
        if (!included.has(neighbor)) {
          included.add(neighbor);
          next.add(neighbor);
        }
      }
    }
    frontier = next;
    if (frontier.size === 0) break;
  }

  return {
    nodes: data.nodes.filter((n) => included.has(n.id)),
    edges: data.edges.filter((e) => included.has(e.source) && included.has(e.target)),
  };
}

function cssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

export function LocalGraphPanel({
  activePath,
  refreshKey = 0,
  theme,
  onSelectNote,
  onOpenFullGraph,
}: LocalGraphPanelProps) {
  const { t } = useTranslation();
  const [prefs, setPrefs] = useState<LocalGraphPrefs>(() => loadLocalGraphPrefs());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rawData, setRawData] = useState<GraphData>({ nodes: [], edges: [] });
  const [hoveredNode, setHoveredNode] = useState<{ title: string; x: number; y: number } | null>(
    null,
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const simNodesRef = useRef<MiniNode[]>([]);
  const hoveredIdRef = useRef<string | null>(null);
  const onSelectNoteRef = useRef(onSelectNote);
  onSelectNoteRef.current = onSelectNote;

  const updatePrefs = (patch: Partial<LocalGraphPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveLocalGraphPrefs(next);
      return next;
    });
  };

  // Close settings popover on outside click or Escape
  useEffect(() => {
    if (!settingsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!popoverRef.current?.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [settingsOpen]);

  // Fetch local neighborhood when open & active note changes
  useEffect(() => {
    if (!prefs.open || !activePath) {
      setRawData({ nodes: [], edges: [] });
      return;
    }
    let cancelled = false;
    api
      .graph(activePath, prefs.depth)
      .then((res) => {
        if (!cancelled) setRawData(res);
      })
      .catch(() => {
        if (!cancelled) setRawData({ nodes: [], edges: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [activePath, prefs.depth, prefs.open, refreshKey]);

  const filtered = useMemo(() => {
    if (!activePath) return { nodes: [], edges: [] };
    return filterNeighborhood(rawData, activePath, prefs.depth, prefs.incoming, prefs.outgoing);
  }, [activePath, prefs.depth, prefs.incoming, prefs.outgoing, rawData]);

  // Run d3-force simulation & draw onto canvas
  useEffect(() => {
    if (!prefs.open || !activePath) return;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = wrap.clientWidth || 260;
    let height = wrap.clientHeight || 190;
    let dpr = window.devicePixelRatio || 1;

    const resizeCanvas = () => {
      width = Math.max(120, wrap.clientWidth || 260);
      height = Math.max(120, wrap.clientHeight || 190);
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resizeCanvas();

    const accentColor = cssVar('--accent', theme === 'dark' ? '#a78bfa' : '#6366f1');
    const neighborColor =
      theme === 'dark' ? 'rgba(203, 213, 225, 0.72)' : 'rgba(71, 85, 105, 0.7)';
    const edgeColor =
      theme === 'dark' ? 'rgba(148, 163, 184, 0.28)' : 'rgba(100, 116, 139, 0.3)';
    const edgeHighlight = accentColor;

    const cx = width / 2;
    const cy = height / 2;
    const radiusInit = Math.min(width, height) * 0.3;

    const nodes: MiniNode[] = filtered.nodes.map((n, idx) => {
      const isCenter = n.id === activePath;
      const angle = (idx / Math.max(filtered.nodes.length, 1)) * Math.PI * 2;
      return {
        id: n.id,
        title: n.title,
        isCenter,
        x: isCenter ? cx : cx + Math.cos(angle) * radiusInit,
        y: isCenter ? cy : cy + Math.sin(angle) * radiusInit,
        fx: isCenter ? cx : undefined,
        fy: isCenter ? cy : undefined,
      };
    });
    simNodesRef.current = nodes;

    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    const edges: MiniEdge[] = filtered.edges
      .map((e) => {
        const s = nodeById.get(e.source);
        const tNode = nodeById.get(e.target);
        if (!s || !tNode) return null;
        return { source: s, target: tNode };
      })
      .filter((e): e is MiniEdge => e !== null);

    const draw = () => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const hoveredId = hoveredIdRef.current;

      // Edges
      for (const edge of edges) {
        const incident =
          hoveredId !== null && (edge.source.id === hoveredId || edge.target.id === hoveredId);
        ctx.beginPath();
        ctx.moveTo(edge.source.x, edge.source.y);
        ctx.lineTo(edge.target.x, edge.target.y);
        ctx.strokeStyle = incident ? edgeHighlight : edgeColor;
        ctx.globalAlpha = hoveredId && !incident ? 0.25 : 1;
        ctx.lineWidth = incident ? 1.5 : 1;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Nodes
      for (const node of nodes) {
        const isHovered = hoveredId === node.id;
        const r = node.isCenter ? 7.5 : isHovered ? 5.5 : 4;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
        ctx.fillStyle = node.isCenter || isHovered ? accentColor : neighborColor;
        ctx.fill();
      }

      ctx.restore();
    };

    const sim = forceSimulation<MiniNode>(nodes)
      .force(
        'link',
        forceLink<MiniNode, MiniEdge>(edges)
          .id((d) => d.id)
          .distance(prefs.depth === 1 ? Math.min(width, height) * 0.28 : 44)
          .strength(0.65),
      )
      .force('charge', forceManyBody().strength(nodes.length > 20 ? -90 : -150))
      .force('collide', forceCollide<MiniNode>().radius((d) => (d.isCenter ? 14 : 9)))
      .force('center', forceCenter(cx, cy).strength(0.15))
      .on('tick', () => {
        // Keep nodes comfortably inside the mini viewport
        const pad = 14;
        for (const n of nodes) {
          if (n.isCenter) continue;
          n.x = Math.max(pad, Math.min(width - pad, n.x));
          n.y = Math.max(pad, Math.min(height - pad, n.y));
        }
        draw();
      });

    const pickNode = (clientX: number, clientY: number): MiniNode | null => {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      let best: MiniNode | null = null;
      let bestDist = 11;
      for (const node of simNodesRef.current) {
        const dist = Math.hypot(node.x - x, node.y - y);
        if (dist < bestDist) {
          bestDist = dist;
          best = node;
        }
      }
      return best;
    };

    const onMouseMove = (e: MouseEvent) => {
      const hit = pickNode(e.clientX, e.clientY);
      const nextId = hit?.id ?? null;
      if (hoveredIdRef.current !== nextId) {
        hoveredIdRef.current = nextId;
        canvas.style.cursor = hit && !hit.isCenter ? 'pointer' : 'default';
        draw();
      }
      if (hit) {
        setHoveredNode({ title: hit.title, x: hit.x, y: hit.y });
      } else {
        setHoveredNode(null);
      }
    };

    const onMouseLeave = () => {
      if (hoveredIdRef.current !== null) {
        hoveredIdRef.current = null;
        canvas.style.cursor = 'default';
        draw();
      }
      setHoveredNode(null);
    };

    const onClick = (e: MouseEvent) => {
      const hit = pickNode(e.clientX, e.clientY);
      if (hit && !hit.isCenter) {
        onSelectNoteRef.current(hit.id);
      }
    };

    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mouseleave', onMouseLeave);
    canvas.addEventListener('click', onClick);

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resizeCanvas();
            const ncx = width / 2;
            const ncy = height / 2;
            for (const n of nodes) {
              if (n.isCenter) {
                n.fx = ncx;
                n.fy = ncy;
              }
            }
            sim.force('center', forceCenter(ncx, ncy).strength(0.15));
            sim.alpha(0.3).restart();
          })
        : null;
    observer?.observe(wrap);

    return () => {
      sim.stop();
      observer?.disconnect();
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mouseleave', onMouseLeave);
      canvas.removeEventListener('click', onClick);
    };
  }, [activePath, filtered, prefs.depth, prefs.open, theme]);

  const hasNeighbors = filtered.nodes.length > 1;

  return (
    <div
      className="shrink-0 border-t"
      style={{
        borderColor: 'var(--border)',
        background: 'var(--bg-sidebar)',
      }}
    >
      {/* Compact header bar */}
      <div
        className="flex h-8 items-center justify-between px-2.5"
        style={{
          borderBottom: prefs.open ? '1px solid var(--border-subtle)' : undefined,
        }}
      >
        <button
          type="button"
          onClick={() => updatePrefs({ open: !prefs.open })}
          aria-expanded={prefs.open}
          aria-label={t('localGraph.toggle')}
          className="inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          style={{ color: 'var(--text-muted)' }}
        >
          {prefs.open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          <Network size={12} />
          <span>{t('localGraph.title')}</span>
        </button>

        {onOpenFullGraph && (
          <button
            type="button"
            onClick={onOpenFullGraph}
            title={t('localGraph.openFullGraph')}
            aria-label={t('localGraph.openFullGraph')}
            className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <Maximize2 size={12} />
          </button>
        )}
      </div>

      {/* Collapsible canvas body */}
      {prefs.open && (
        <div
          ref={wrapRef}
          className="relative h-48 w-full overflow-hidden"
          style={{ background: 'var(--bg-base)' }}
        >
          {!activePath ? (
            <div
              className="flex h-full items-center justify-center px-4 text-center text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('localGraph.selectNote')}
            </div>
          ) : (
            <>
              <canvas ref={canvasRef} className="block h-full w-full" />

              {/* Hover tooltip */}
              {hoveredNode && (
                <div
                  className="pointer-events-none absolute z-10 max-w-[180px] -translate-x-1/2 -translate-y-full truncate rounded-md border px-2 py-0.5 text-[11px] font-medium shadow-md"
                  style={{
                    left: Math.max(48, Math.min(hoveredNode.x, (wrapRef.current?.clientWidth ?? 240) - 48)),
                    top: Math.max(22, hoveredNode.y - 10),
                    background: 'var(--bg-sidebar)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {hoveredNode.title}
                </div>
              )}

              {/* Subtle empty-links caption */}
              {!hasNeighbors && (
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-[10px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t('localGraph.noLinks')}
                </div>
              )}

              {/* Top-right settings gear & popover */}
              <div ref={popoverRef} className="absolute right-2 top-2 z-20">
                <button
                  type="button"
                  onClick={() => setSettingsOpen((v) => !v)}
                  title={t('localGraph.settings')}
                  aria-label={t('localGraph.settings')}
                  aria-expanded={settingsOpen}
                  className="rounded-md p-1 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  style={{
                    color: settingsOpen ? 'var(--accent)' : 'var(--text-muted)',
                    background: settingsOpen ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <Settings2 size={13} />
                </button>

                {settingsOpen && (
                  <div
                    className="absolute right-0 top-7 w-44 rounded-lg border p-2.5 text-[11px] shadow-xl"
                    style={{
                      background: 'var(--bg-sidebar)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div className="mb-2">
                      <div
                        className="mb-1 text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {t('localGraph.depth')}
                      </div>
                      <div
                        className="grid grid-cols-3 gap-0.5 rounded-md border p-0.5"
                        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-base)' }}
                      >
                        {([1, 2, 3] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            aria-pressed={prefs.depth === d}
                            onClick={() => updatePrefs({ depth: d })}
                            className="rounded py-0.5 font-medium transition-colors"
                            style={{
                              background: prefs.depth === d ? 'var(--accent-soft)' : undefined,
                              color: prefs.depth === d ? 'var(--accent)' : 'var(--text-muted)',
                            }}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center justify-between py-1">
                      <span>{t('localGraph.incoming')}</span>
                      <input
                        type="checkbox"
                        checked={prefs.incoming}
                        onChange={(e) => updatePrefs({ incoming: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[var(--accent)]"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between py-1">
                      <span>{t('localGraph.outgoing')}</span>
                      <input
                        type="checkbox"
                        checked={prefs.outgoing}
                        onChange={(e) => updatePrefs({ outgoing: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[var(--accent)]"
                      />
                    </label>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
