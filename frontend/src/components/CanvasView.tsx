import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ExternalLink,
  FileText,
  Grid3x3,
  Link2,
  Lock,
  Magnet,
  Maximize2,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  Settings,
  Square,
  StickyNote,
  Trash2,
  Undo2,
  X,
  Check,
} from 'lucide-react';
import { api } from '../api';
import type { NoteSummary } from '../types';
import {
  OBSIDIAN_CANVAS_COLORS,
  computeCanvasBounds,
  computeEdgePath,
  generateCanvasId,
  inferClosestSides,
  isSafeHttpUrl,
  nodeAnchor,
  parseCanvas,
  resolveCanvasColor,
  type CanvasEdge,
  type CanvasFile,
  type CanvasNode,
  type CanvasSide,
} from '../utils/canvas';
import { MarkdownPreview } from './MarkdownPreview';
import { CanvasNoteCard } from './canvas/CanvasNoteCard';

interface CanvasViewProps {
  path: string;
  notes: NoteSummary[];
  theme: 'dark' | 'light';
  readOnly: boolean;
  onOpenNote: (path: string) => void;
  onOpenImage?: (src: string, alt: string) => void;
}

type Selection = { kind: 'node'; id: string } | { kind: 'edge'; id: string } | null;

interface DragState {
  kind: 'pan' | 'move' | 'resize' | 'edge';
  startClientX: number;
  startClientY: number;
  origPanX?: number;
  origPanY?: number;
  nodeId?: string;
  origX?: number;
  origY?: number;
  origW?: number;
  origH?: number;
  fromNodeId?: string;
  fromSide?: CanvasSide;
  curWorldX?: number;
  curWorldY?: number;
}

const SIDES: CanvasSide[] = ['top', 'right', 'bottom', 'left'];
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 3;
const HISTORY_LIMIT = 40;
const GRID_STEP = 20;
const SNAP_THRESHOLD = 8;

function loadBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw === 'true';
  } catch {
    return fallback;
  }
}

export function CanvasView({
  path,
  notes,
  theme,
  readOnly,
  onOpenNote,
  onOpenImage,
}: CanvasViewProps) {
  const { t } = useTranslation();
  const isDark = theme === 'dark';
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [canvas, setCanvas] = useState<CanvasFile>({ nodes: [], edges: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(() =>
    loadBoolPref('rhyolite_canvas_snap_grid', true),
  );
  const [snapToObjects, setSnapToObjects] = useState(() =>
    loadBoolPref('rhyolite_canvas_snap_objects', true),
  );
  const [canvasLocked, setCanvasLocked] = useState(false);
  const effectiveReadOnly = readOnly || canvasLocked;

  const [pan, setPan] = useState({ x: 80, y: 80 });
  const [zoom, setZoom] = useState(1);
  const [selection, setSelection] = useState<Selection>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [notePickerOpen, setNotePickerOpen] = useState(false);
  const [noteQuery, setNoteQuery] = useState('');
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrlDraft, setLinkUrlDraft] = useState('https://');
  const [contextMenu, setContextMenu] = useState<{
    screenX: number;
    screenY: number;
    worldX: number;
    worldY: number;
  } | null>(null);
  const [spawnPoint, setSpawnPoint] = useState<{ x: number; y: number } | null>(null);
  const [connectPreview, setConnectPreview] = useState<{
    from: { x: number; y: number };
    to: { x: number; y: number };
  } | null>(null);

  const [past, setPast] = useState<CanvasFile[]>([]);
  const [future, setFuture] = useState<CanvasFile[]>([]);

  const dragRef = useRef<DragState | null>(null);
  const canvasRef = useRef<CanvasFile>(canvas);
  const saveTimerRef = useRef<number | null>(null);
  const loadedPathRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const pendingFitRef = useRef(false);

  useEffect(() => {
    canvasRef.current = canvas;
  }, [canvas]);

  useEffect(() => {
    try {
      localStorage.setItem('rhyolite_canvas_snap_grid', String(snapToGrid));
    } catch {
      // ignore storage errors
    }
  }, [snapToGrid]);

  useEffect(() => {
    try {
      localStorage.setItem('rhyolite_canvas_snap_objects', String(snapToObjects));
    } catch {
      // ignore storage errors
    }
  }, [snapToObjects]);

  const flushSave = useCallback(
    async (data: CanvasFile) => {
      if (readOnly) return;
      setSaveState('saving');
      try {
        await api.saveCanvas(path, data);
        dirtyRef.current = false;
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    },
    [path, readOnly],
  );

  const scheduleSave = useCallback(
    (data: CanvasFile) => {
      if (readOnly) return;
      dirtyRef.current = true;
      setSaveState('saving');
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void flushSave(data);
      }, 450);
    },
    [flushSave, readOnly],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        if (dirtyRef.current && !readOnly) {
          void api.saveCanvas(path, canvasRef.current).catch(() => undefined);
        }
      }
    };
  }, [path, readOnly]);

  const fitToView = useCallback((nodes: CanvasNode[]) => {
    const el = containerRef.current;
    const bounds = computeCanvasBounds(nodes);
    if (!el || !bounds) {
      setZoom(1);
      setPan({ x: 80, y: 80 });
      return;
    }
    const pad = 64;
    const vw = Math.max(200, el.clientWidth - pad * 2);
    const vh = Math.max(200, el.clientHeight - pad * 2);
    const nextZoom = Math.max(
      MIN_ZOOM,
      Math.min(1.2, Math.min(vw / bounds.width, vh / bounds.height)),
    );
    const cx = bounds.minX + bounds.width / 2;
    const cy = bounds.minY + bounds.height / 2;
    setZoom(nextZoom);
    setPan({
      x: el.clientWidth / 2 - cx * nextZoom,
      y: el.clientHeight / 2 - cy * nextZoom,
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setSelection(null);
    setEditingNodeId(null);
    setPast([]);
    setFuture([]);
    setSaveState('idle');
    loadedPathRef.current = null;
    api
      .getCanvas(path)
      .then((res) => {
        if (cancelled) return;
        const parsed = parseCanvas({ nodes: res.nodes, edges: res.edges });
        setCanvas(parsed);
        loadedPathRef.current = path;
        pendingFitRef.current = true;
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : t('canvasView.loadError'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, t]);

  useEffect(() => {
    if (loading || loadError || !pendingFitRef.current) return;
    const el = containerRef.current;
    if (!el) return;
    pendingFitRef.current = false;
    fitToView(canvasRef.current.nodes);
  }, [loading, loadError, canvas, fitToView]);

  const commit = useCallback(
    (updater: (prev: CanvasFile) => CanvasFile, recordHistory = true) => {
      setCanvas((prev) => {
        const next = updater(prev);
        if (recordHistory) {
          setPast((p) => [...p.slice(-(HISTORY_LIMIT - 1)), prev]);
          setFuture([]);
        }
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave],
  );

  const undo = useCallback(() => {
    if (readOnly || past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [canvasRef.current, ...f.slice(0, HISTORY_LIMIT - 1)]);
    setCanvas(previous);
    scheduleSave(previous);
  }, [past, readOnly, scheduleSave]);

  const redo = useCallback(() => {
    if (readOnly || future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-(HISTORY_LIMIT - 1)), canvasRef.current]);
    setCanvas(next);
    scheduleSave(next);
  }, [future, readOnly, scheduleSave]);

  const deleteSelection = useCallback(() => {
    if (readOnly || !selection) return;
    if (selection.kind === 'node') {
      const id = selection.id;
      commit((prev) => ({
        nodes: prev.nodes.filter((n) => n.id !== id),
        edges: prev.edges.filter((e) => e.fromNode !== id && e.toNode !== id),
      }));
    } else {
      const id = selection.id;
      commit((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => e.id !== id),
      }));
    }
    setSelection(null);
  }, [commit, readOnly, selection]);

  const applyColor = useCallback(
    (color: string | undefined) => {
      if (readOnly || !selection) return;
      if (selection.kind === 'node') {
        commit((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === selection.id ? { ...n, color } : n)),
        }));
      } else {
        commit((prev) => ({
          ...prev,
          edges: prev.edges.map((e) => (e.id === selection.id ? { ...e, color } : e)),
        }));
      }
    },
    [commit, readOnly, selection],
  );

  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom],
  );

  const centerWorld = useCallback(() => {
    const el = containerRef.current;
    if (!el) return { x: 100, y: 100 };
    return {
      x: (el.clientWidth / 2 - pan.x) / zoom,
      y: (el.clientHeight / 2 - pan.y) / zoom,
    };
  }, [pan, zoom]);

  const addNode = useCallback(
    (partial: Omit<CanvasNode, 'id' | 'x' | 'y'>, atWorld?: { x: number; y: number }) => {
      if (effectiveReadOnly) return;
      const c = atWorld ?? centerWorld();
      const offset = atWorld ? 0 : (canvasRef.current.nodes.length % 5) * 18;
      const node: CanvasNode = {
        ...partial,
        id: generateCanvasId(),
        x: Math.round(c.x - partial.width / 2 + offset),
        y: Math.round(c.y - partial.height / 2 + offset),
      };
      commit((prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
      setSelection({ kind: 'node', id: node.id });
      if (node.type === 'text') setEditingNodeId(node.id);
    },
    [centerWorld, commit, effectiveReadOnly],
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * factor));
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const wx = (mx - pan.x) / zoom;
      const wy = (my - pan.y) / zoom;
      setZoom(nextZoom);
      setPan({ x: mx - wx * nextZoom, y: my - wy * nextZoom });
    },
    [pan, zoom],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !inInput) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selection && !inInput) {
        e.preventDefault();
        deleteSelection();
        return;
      }
      if (e.key === 'Escape') {
        setContextMenu(null);
        setNotePickerOpen(false);
        setLinkPromptOpen(false);
        setSettingsOpen(false);
        return;
      }
      if (e.key === '0' && !inInput && !e.ctrlKey && !e.metaKey) {
        fitToView(canvasRef.current.nodes);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteSelection, fitToView, redo, selection, undo]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (d.kind === 'pan') {
        setPan({
          x: (d.origPanX ?? 0) + (e.clientX - d.startClientX),
          y: (d.origPanY ?? 0) + (e.clientY - d.startClientY),
        });
      } else if (d.kind === 'move' && d.nodeId) {
        const dx = (e.clientX - d.startClientX) / zoom;
        const dy = (e.clientY - d.startClientY) / zoom;
        let nextX = (d.origX ?? 0) + dx;
        let nextY = (d.origY ?? 0) + dy;
        const moving = canvasRef.current.nodes.find((n) => n.id === d.nodeId);
        if (snapToObjects && moving) {
          for (const other of canvasRef.current.nodes) {
            if (other.id === d.nodeId) continue;
            if (Math.abs(nextX - other.x) <= SNAP_THRESHOLD) nextX = other.x;
            else if (Math.abs(nextX + moving.width - (other.x + other.width)) <= SNAP_THRESHOLD) {
              nextX = other.x + other.width - moving.width;
            } else if (
              Math.abs(nextX + moving.width / 2 - (other.x + other.width / 2)) <= SNAP_THRESHOLD
            ) {
              nextX = other.x + other.width / 2 - moving.width / 2;
            }
            if (Math.abs(nextY - other.y) <= SNAP_THRESHOLD) nextY = other.y;
            else if (Math.abs(nextY + moving.height - (other.y + other.height)) <= SNAP_THRESHOLD) {
              nextY = other.y + other.height - moving.height;
            } else if (
              Math.abs(nextY + moving.height / 2 - (other.y + other.height / 2)) <= SNAP_THRESHOLD
            ) {
              nextY = other.y + other.height / 2 - moving.height / 2;
            }
          }
        }
        if (snapToGrid) {
          nextX = Math.round(nextX / GRID_STEP) * GRID_STEP;
          nextY = Math.round(nextY / GRID_STEP) * GRID_STEP;
        }
        setCanvas((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === d.nodeId
              ? { ...n, x: Math.round(nextX), y: Math.round(nextY) }
              : n,
          ),
        }));
      } else if (d.kind === 'resize' && d.nodeId) {
        const dx = (e.clientX - d.startClientX) / zoom;
        const dy = (e.clientY - d.startClientY) / zoom;
        let nextW = Math.max(120, (d.origW ?? 200) + dx);
        let nextH = Math.max(70, (d.origH ?? 100) + dy);
        if (snapToGrid) {
          nextW = Math.max(120, Math.round(nextW / GRID_STEP) * GRID_STEP);
          nextH = Math.max(70, Math.round(nextH / GRID_STEP) * GRID_STEP);
        }
        setCanvas((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === d.nodeId
              ? { ...n, width: Math.round(nextW), height: Math.round(nextH) }
              : n,
          ),
        }));
      } else if (d.kind === 'edge' && d.fromNodeId && d.fromSide) {
        const fromNode = canvasRef.current.nodes.find((n) => n.id === d.fromNodeId);
        if (!fromNode) return;
        const to = clientToWorld(e.clientX, e.clientY);
        setConnectPreview({ from: nodeAnchor(fromNode, d.fromSide), to });
      }
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      dragRef.current = null;
      if (!d) return;
      if (d.kind === 'move' || d.kind === 'resize') {
        scheduleSave(canvasRef.current);
      } else if (d.kind === 'edge' && d.fromNodeId && d.fromSide) {
        const world = clientToWorld(e.clientX, e.clientY);
        const hit = canvasRef.current.nodes
          .slice()
          .reverse()
          .find(
            (n) =>
              n.id !== d.fromNodeId &&
              world.x >= n.x &&
              world.x <= n.x + n.width &&
              world.y >= n.y &&
              world.y <= n.y + n.height,
          );
        if (hit) {
          const fromNode = canvasRef.current.nodes.find((n) => n.id === d.fromNodeId);
          if (fromNode) {
            const [, autoTo] = inferClosestSides(fromNode, hit);
            const newEdge: CanvasEdge = {
              id: generateCanvasId(),
              fromNode: d.fromNodeId,
              toNode: hit.id,
              fromSide: d.fromSide,
              toSide: autoTo,
              toEnd: 'arrow',
            };
            commit((prev) => ({ ...prev, edges: [...prev.edges, newEdge] }));
            setSelection({ kind: 'edge', id: newEdge.id });
          }
        }
        setConnectPreview(null);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [clientToWorld, commit, scheduleSave, snapToGrid, snapToObjects, zoom]);

  const nodeMap = useMemo(() => new Map(canvas.nodes.map((n) => [n.id, n])), [canvas.nodes]);
  const groupNodes = useMemo(() => canvas.nodes.filter((n) => n.type === 'group'), [canvas.nodes]);
  const contentNodes = useMemo(
    () => canvas.nodes.filter((n) => n.type !== 'group'),
    [canvas.nodes],
  );

  const filteredNotes = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    return notes
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.path.toLowerCase().includes(q))
      .slice(0, 30);
  }, [notes, noteQuery]);

  const selectedNode =
    selection?.kind === 'node' ? nodeMap.get(selection.id) ?? null : null;

  if (loading) {
    return (
      <div
        className="flex h-full items-center justify-center text-xs"
        style={{ color: 'var(--text-muted)' }}
      >
        {t('canvasView.loading')}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-xs">
        <div style={{ color: 'var(--danger)' }}>{loadError}</div>
      </div>
    );
  }

  const gridSize = Math.max(12, 24 * zoom);

  const renderPorts = (node: CanvasNode) => {
    if (effectiveReadOnly) return null;
    return SIDES.map((side) => {
      const posClass =
        side === 'top'
          ? 'left-1/2 top-0 -translate-x-1/2 -translate-y-1/2'
          : side === 'right'
            ? 'right-0 top-1/2 translate-x-1/2 -translate-y-1/2'
            : side === 'bottom'
              ? 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2'
              : 'left-0 top-1/2 -translate-x-1/2 -translate-y-1/2';
      return (
        <button
          key={side}
          type="button"
          title={t('canvasView.connectEdge')}
          aria-label={t('canvasView.connectEdge')}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            dragRef.current = {
              kind: 'edge',
              startClientX: e.clientX,
              startClientY: e.clientY,
              fromNodeId: node.id,
              fromSide: side,
            };
          }}
          className={`absolute z-20 h-3 w-3 rounded-full border-2 opacity-0 transition-opacity group-hover:opacity-100 hover:scale-125 ${posClass}`}
          style={{
            background: 'var(--bg-base)',
            borderColor: 'var(--accent)',
          }}
        />
      );
    });
  };

  const renderResizeHandle = (node: CanvasNode) => {
    if (effectiveReadOnly) return null;
    return (
      <div
        role="presentation"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setPast((p) => [...p.slice(-(HISTORY_LIMIT - 1)), canvasRef.current]);
          setFuture([]);
          dragRef.current = {
            kind: 'resize',
            startClientX: e.clientX,
            startClientY: e.clientY,
            nodeId: node.id,
            origW: node.width,
            origH: node.height,
          };
        }}
        className="absolute bottom-0 right-0 z-20 h-3.5 w-3.5 cursor-nwse-resize rounded-br-lg opacity-0 transition-opacity group-hover:opacity-80"
        style={{
          background:
            'linear-gradient(135deg, transparent 50%, var(--text-muted) 50%, var(--text-muted) 65%, transparent 65%, transparent 80%, var(--text-muted) 80%)',
        }}
      />
    );
  };

  const startMove = (e: React.PointerEvent, node: CanvasNode) => {
    if (e.button !== 0 || editingNodeId === node.id) return;
    e.stopPropagation();
    setSelection({ kind: 'node', id: node.id });
    if (effectiveReadOnly) return;
    setPast((p) => [...p.slice(-(HISTORY_LIMIT - 1)), canvasRef.current]);
    setFuture([]);
    dragRef.current = {
      kind: 'move',
      startClientX: e.clientX,
      startClientY: e.clientY,
      nodeId: node.id,
      origX: node.x,
      origY: node.y,
    };
  };

  return (
    <div
      ref={containerRef}
      data-testid="canvas-surface"
      onWheel={handleWheel}
      onContextMenu={(e) => {
        if (effectiveReadOnly) return;
        const el = containerRef.current;
        if (!el) return;
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const menuW = 192;
        const menuH = 160;
        const screenX = Math.max(8, Math.min(e.clientX - rect.left, el.clientWidth - menuW - 8));
        const screenY = Math.max(8, Math.min(e.clientY - rect.top, el.clientHeight - menuH - 8));
        const world = clientToWorld(e.clientX, e.clientY);
        setContextMenu({ screenX, screenY, worldX: world.x, worldY: world.y });
        setNotePickerOpen(false);
        setLinkPromptOpen(false);
        setSettingsOpen(false);
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        setSelection(null);
        setEditingNodeId(null);
        setNotePickerOpen(false);
        setLinkPromptOpen(false);
        setSettingsOpen(false);
        setContextMenu(null);
        dragRef.current = {
          kind: 'pan',
          startClientX: e.clientX,
          startClientY: e.clientY,
          origPanX: pan.x,
          origPanY: pan.y,
        };
      }}
      className="relative h-full w-full cursor-grab overflow-hidden select-none active:cursor-grabbing"
      style={{
        backgroundColor: 'var(--bg-base)',
        backgroundImage: `radial-gradient(${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)'} 1px, transparent 1px)`,
        backgroundSize: `${gridSize}px ${gridSize}px`,
        backgroundPosition: `${pan.x % gridSize}px ${pan.y % gridSize}px`,
      }}
    >
      {/* Transformed world layer */}
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        {/* Groups (underlay) */}
        {groupNodes.map((node) => {
          const isSelected = selection?.kind === 'node' && selection.id === node.id;
          const customColor = resolveCanvasColor(node.color, isDark);
          const borderColor = isSelected
            ? 'var(--accent)'
            : customColor ?? 'var(--border)';
          return (
            <div
              key={node.id}
              onPointerDown={(e) => startMove(e, node)}
              className="group absolute rounded-xl border-2 border-dashed"
              style={{
                left: node.x,
                top: node.y,
                width: node.width,
                height: node.height,
                borderColor,
                background: customColor
                  ? `${customColor}14`
                  : isDark
                    ? 'rgba(255,255,255,0.025)'
                    : 'rgba(15,23,42,0.025)',
              }}
            >
              <div
                onDoubleClick={(e) => {
                  if (effectiveReadOnly) return;
                  e.stopPropagation();
                  setEditingNodeId(node.id);
                }}
                className="px-2.5 py-1 text-xs font-semibold"
                style={{ color: customColor ?? 'var(--text-secondary)' }}
              >
                {editingNodeId === node.id ? (
                  <input
                    autoFocus
                    type="text"
                    value={node.label ?? ''}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      commit(
                        (prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === node.id ? { ...n, label: e.target.value } : n,
                          ),
                        }),
                        false,
                      )
                    }
                    onBlur={() => setEditingNodeId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Escape') setEditingNodeId(null);
                    }}
                    className="w-full rounded border bg-[var(--bg-base)] px-1.5 py-0.5 text-xs outline-none"
                    style={{ borderColor: 'var(--accent)', color: 'var(--text-primary)' }}
                  />
                ) : (
                  node.label || t('canvasView.groupLabel')
                )}
              </div>
              {renderPorts(node)}
              {renderResizeHandle(node)}
            </div>
          );
        })}

        {/* Edges SVG layer */}
        <svg
          className="pointer-events-none absolute left-0 top-0 overflow-visible"
          width={1}
          height={1}
        >
          <defs>
            <marker
              id="canvas-arrow"
              markerWidth="7"
              markerHeight="5"
              refX="6.5"
              refY="2.5"
              orient="auto"
            >
              <polygon points="0 0, 7 2.5, 0 5" fill="var(--text-muted)" />
            </marker>
            <marker
              id="canvas-arrow-selected"
              markerWidth="7"
              markerHeight="5"
              refX="6.5"
              refY="2.5"
              orient="auto"
            >
              <polygon points="0 0, 7 2.5, 0 5" fill="var(--accent)" />
            </marker>
          </defs>
          {canvas.edges.map((edge) => {
            const from = nodeMap.get(edge.fromNode);
            const to = nodeMap.get(edge.toNode);
            if (!from || !to) return null;
            const { d, midX, midY } = computeEdgePath(from, to, edge.fromSide, edge.toSide);
            const isSelected = selection?.kind === 'edge' && selection.id === edge.id;
            const stroke = isSelected
              ? 'var(--accent)'
              : resolveCanvasColor(edge.color, isDark) ?? 'var(--text-muted)';
            return (
              <g key={edge.id} style={{ color: stroke }}>
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  className="pointer-events-auto cursor-pointer"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelection({ kind: 'edge', id: edge.id });
                  }}
                />
                <path
                  d={d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={isSelected ? 2.5 : 1.75}
                  markerEnd={
                    edge.toEnd === 'none'
                      ? undefined
                      : isSelected
                        ? 'url(#canvas-arrow-selected)'
                        : 'url(#canvas-arrow)'
                  }
                />
                {edge.label && (
                  <foreignObject x={midX - 60} y={midY - 12} width={120} height={24}>
                    <div
                      className="truncate rounded px-1.5 py-0.5 text-center text-[10px]"
                      style={{
                        background: 'var(--bg-sidebar)',
                        color: 'var(--text-secondary)',
                        border: `1px solid ${stroke}`,
                      }}
                    >
                      {edge.label}
                    </div>
                  </foreignObject>
                )}
              </g>
            );
          })}
          {connectPreview && (
            <line
              x1={connectPreview.from.x}
              y1={connectPreview.from.y}
              x2={connectPreview.to.x}
              y2={connectPreview.to.y}
              stroke="var(--accent)"
              strokeWidth={2}
              strokeDasharray="6 4"
            />
          )}
        </svg>

        {/* Foreground cards */}
        {contentNodes.map((node) => {
          const isSelected = selection?.kind === 'node' && selection.id === node.id;
          const customColor = resolveCanvasColor(node.color, isDark);
          const borderColor = isSelected
            ? 'var(--accent)'
            : customColor ?? 'var(--border)';

          return (
            <div
              key={node.id}
              data-canvas-node={node.id}
              onPointerDown={(e) => startMove(e, node)}
              onDoubleClick={(e) => {
                if (effectiveReadOnly || node.type !== 'text') return;
                e.stopPropagation();
                setEditingNodeId(node.id);
              }}
              className="group absolute flex flex-col rounded-xl border shadow-sm"
              style={{
                left: node.x,
                top: node.y,
                width: node.width,
                height: node.height,
                borderColor,
                borderWidth: isSelected || customColor ? 2 : 1,
                background: customColor ? `color-mix(in srgb, ${customColor} 8%, var(--bg-sidebar))` : 'var(--bg-sidebar)',
                color: 'var(--text-primary)',
              }}
            >
              {node.type === 'text' &&
                (editingNodeId === node.id ? (
                  <textarea
                    autoFocus
                    value={node.text ?? ''}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      commit(
                        (prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === node.id ? { ...n, text: e.target.value } : n,
                          ),
                        }),
                        false,
                      )
                    }
                    onBlur={() => setEditingNodeId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setEditingNodeId(null);
                    }}
                    className="h-full w-full resize-none rounded-xl bg-transparent p-3 text-xs leading-relaxed outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                ) : (
                  <div className="canvas-card-md h-full w-full overflow-y-auto rounded-xl p-3 text-xs leading-relaxed">
                    {node.text?.trim() ? (
                      <MarkdownPreview
                        content={node.text}
                        frontmatter={{}}
                        notes={notes}
                        notePath={path}
                        theme={theme}
                        readOnly={readOnly}
                        onOpenWikilink={(target) => onOpenNote(target)}
                        onSelectTag={() => undefined}
                        onToggleTask={() => undefined}
                        onOpenImage={onOpenImage}
                      />
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>
                        {readOnly ? '' : t('canvasView.doubleClickEdit')}
                      </span>
                    )}
                  </div>
                ))}

              {node.type === 'file' && node.file && (
                <CanvasNoteCard
                  filePath={node.file}
                  notes={notes}
                  theme={theme}
                  readOnly={effectiveReadOnly}
                  onOpenNote={onOpenNote}
                  onOpenImage={onOpenImage}
                />
              )}

              {node.type === 'link' && (
                <div className="flex h-full flex-col justify-between p-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <Link2 size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
                    <div className="min-w-0 truncate text-xs font-medium">{node.url}</div>
                  </div>
                  {isSafeHttpUrl(node.url) && (
                    <a
                      href={node.url}
                      target="_blank"
                      rel="noreferrer"
                      onPointerDown={(e) => e.stopPropagation()}
                      className="inline-flex w-fit items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border)', color: 'var(--accent)' }}
                    >
                      <ExternalLink size={11} />
                      <span>{t('canvasView.openLink')}</span>
                    </a>
                  )}
                </div>
              )}

              {renderPorts(node)}
              {renderResizeHandle(node)}
            </div>
          );
        })}
      </div>

      {/* Empty canvas hint */}
      {canvas.nodes.length === 0 && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('canvasView.empty')}
        </div>
      )}

      {/* Contextual selection bar */}
      {selection && !effectiveReadOnly && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full border px-2.5 py-1.5 shadow-lg"
          style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          {OBSIDIAN_CANVAS_COLORS.map((c) => {
            const hex = isDark ? c.hexDark : c.hexLight;
            return (
              <button
                key={c.code}
                type="button"
                title={c.label}
                aria-label={c.label}
                onClick={() => applyColor(c.code)}
                className="h-4 w-4 rounded-full border border-white/20 transition-transform hover:scale-110"
                style={{ background: hex }}
              />
            );
          })}
          <button
            type="button"
            title={t('canvasView.clearColor')}
            aria-label={t('canvasView.clearColor')}
            onClick={() => applyColor(undefined)}
            className="rounded-full p-1 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={12} />
          </button>
          <span className="h-4 w-px" style={{ background: 'var(--border)' }} />
          {selectedNode?.type === 'file' && selectedNode.file && (
            <button
              type="button"
              onClick={() => onOpenNote(selectedNode.file!)}
              className="rounded-md px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--accent)' }}
            >
              {t('canvasView.openNote')}
            </button>
          )}
          <button
            type="button"
            title={t('canvasView.deleteSelected')}
            aria-label={t('canvasView.deleteSelected')}
            onClick={deleteSelection}
            className="rounded-full p-1 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--danger)' }}
          >
            <Trash2 size={13} />
          </button>
        </div>
      )}

      {/* Top-right Obsidian-style control rail */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute right-3 top-3 z-30 flex flex-col items-center gap-2"
      >
        <div className="relative">
          <button
            type="button"
            title={t('canvasView.options')}
            aria-label={t('canvasView.options')}
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((v) => !v)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border shadow-md transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              background: settingsOpen ? 'var(--bg-elevated)' : 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <Settings size={14} />
          </button>

          {settingsOpen && (
            <div
              className="absolute right-10 top-0 z-40 w-48 overflow-hidden rounded-xl border p-1 text-xs shadow-2xl"
              style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
            >
              <button
                type="button"
                onClick={() => setSnapToGrid((v) => !v)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
              >
                <span className="flex items-center gap-2">
                  <Grid3x3 size={13} style={{ color: 'var(--text-muted)' }} />
                  <span>{t('canvasView.snapToGrid')}</span>
                </span>
                {snapToGrid && <Check size={13} style={{ color: 'var(--accent)' }} />}
              </button>
              <button
                type="button"
                onClick={() => setSnapToObjects((v) => !v)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
              >
                <span className="flex items-center gap-2">
                  <Magnet size={13} style={{ color: 'var(--text-muted)' }} />
                  <span>{t('canvasView.snapToObjects')}</span>
                </span>
                {snapToObjects && <Check size={13} style={{ color: 'var(--accent)' }} />}
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => setCanvasLocked((v) => !v)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)] disabled:opacity-60"
              >
                <span className="flex items-center gap-2">
                  <Lock size={13} style={{ color: 'var(--text-muted)' }} />
                  <span>{t('canvasView.readOnly')}</span>
                </span>
                {effectiveReadOnly && <Check size={13} style={{ color: 'var(--accent)' }} />}
              </button>
            </div>
          )}
        </div>

        <div
          className="flex flex-col overflow-hidden rounded-lg border shadow-md"
          style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          <button
            type="button"
            title={t('canvasView.zoomIn')}
            aria-label={t('canvasView.zoomIn')}
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z * 1.2))}
            className="flex h-8 w-8 items-center justify-center border-b hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            title={t('canvasView.resetZoom')}
            aria-label={t('canvasView.resetZoom')}
            onClick={() => {
              setZoom(1);
              setPan({ x: 80, y: 80 });
            }}
            className="flex h-8 w-8 items-center justify-center border-b hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <RotateCcw size={13} />
          </button>
          <button
            type="button"
            title={t('canvasView.fitToView')}
            aria-label={t('canvasView.fitToView')}
            onClick={() => fitToView(canvas.nodes)}
            className="flex h-8 w-8 items-center justify-center border-b hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Maximize2 size={13} />
          </button>
          <button
            type="button"
            title={t('canvasView.zoomOut')}
            aria-label={t('canvasView.zoomOut')}
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z / 1.2))}
            className="flex h-8 w-8 items-center justify-center hover:bg-[var(--bg-hover)]"
          >
            <Minus size={14} />
          </button>
        </div>

        {!effectiveReadOnly && (
          <div
            className="flex flex-col overflow-hidden rounded-lg border shadow-md"
            style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <button
              type="button"
              disabled={past.length === 0}
              title={t('canvasView.undo')}
              aria-label={t('canvasView.undo')}
              onClick={undo}
              className="flex h-8 w-8 items-center justify-center border-b hover:bg-[var(--bg-hover)] disabled:opacity-40"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Undo2 size={13} />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              title={t('canvasView.redo')}
              aria-label={t('canvasView.redo')}
              onClick={redo}
              className="flex h-8 w-8 items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-40"
            >
              <Redo2 size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Bottom-left subtle zoom % and save state */}
      <div
        className="pointer-events-none absolute bottom-3 left-3 z-20 flex items-center gap-2 rounded-lg border px-2 py-1 text-[10px]"
        style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
      >
        <span className="font-mono">{Math.round(zoom * 100)}%</span>
        {saveState !== 'idle' && (
          <span style={{ color: saveState === 'error' ? 'var(--danger)' : undefined }}>
            {saveState === 'saving'
              ? t('canvasView.saving')
              : saveState === 'saved'
                ? t('canvasView.saved')
                : t('canvasView.saveError')}
          </span>
        )}
      </div>

      {/* Right-click context menu */}
      {contextMenu && !effectiveReadOnly && (
        <div
          role="menu"
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          className="absolute z-50 w-48 overflow-hidden rounded-xl border p-1 text-xs shadow-2xl"
          style={{
            left: contextMenu.screenX,
            top: contextMenu.screenY,
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              addNode(
                { type: 'text', width: 260, height: 130, text: '' },
                { x: contextMenu.worldX, y: contextMenu.worldY },
              );
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
          >
            <StickyNote size={13} style={{ color: 'var(--text-muted)' }} />
            <span>{t('canvasView.addCard')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setSpawnPoint({ x: contextMenu.worldX, y: contextMenu.worldY });
              setContextMenu(null);
              setNotePickerOpen(true);
              setLinkPromptOpen(false);
              setNoteQuery('');
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
          >
            <FileText size={13} style={{ color: 'var(--text-muted)' }} />
            <span>{t('canvasView.addNote')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setSpawnPoint({ x: contextMenu.worldX, y: contextMenu.worldY });
              setContextMenu(null);
              setLinkPromptOpen(true);
              setNotePickerOpen(false);
              setLinkUrlDraft('https://');
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
          >
            <Link2 size={13} style={{ color: 'var(--text-muted)' }} />
            <span>{t('canvasView.addLink')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              addNode(
                {
                  type: 'group',
                  width: 420,
                  height: 280,
                  label: t('canvasView.groupLabel'),
                },
                { x: contextMenu.worldX, y: contextMenu.worldY },
              );
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
          >
            <Square size={13} style={{ color: 'var(--text-muted)' }} />
            <span>{t('canvasView.addGroup')}</span>
          </button>
        </div>
      )}

      {/* Note picker popover */}
      {notePickerOpen && !effectiveReadOnly && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-1/2 top-1/2 z-40 w-72 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border shadow-2xl"
          style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          <div className="border-b p-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <input
              autoFocus
              type="text"
              value={noteQuery}
              onChange={(e) => setNoteQuery(e.target.value)}
              placeholder={t('canvasView.searchNotes')}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div className="max-h-56 overflow-y-auto p-1">
            {filteredNotes.map((n) => (
              <button
                key={n.path}
                type="button"
                onClick={() => {
                  addNode(
                    { type: 'file', width: 320, height: 260, file: n.path },
                    spawnPoint ?? undefined,
                  );
                  setNotePickerOpen(false);
                  setSpawnPoint(null);
                }}
                className="flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)]"
              >
                <span className="truncate text-xs font-medium">{n.title}</span>
                <span className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {n.path}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Link URL popover */}
      {linkPromptOpen && !effectiveReadOnly && (
        <form
          onPointerDown={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            if (!isSafeHttpUrl(linkUrlDraft.trim())) return;
            addNode(
              { type: 'link', width: 280, height: 100, url: linkUrlDraft.trim() },
              spawnPoint ?? undefined,
            );
            setLinkPromptOpen(false);
            setSpawnPoint(null);
          }}
          className="absolute left-1/2 top-1/2 z-40 flex w-80 -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-xl border p-2 shadow-2xl"
          style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          <input
            autoFocus
            type="url"
            value={linkUrlDraft}
            onChange={(e) => setLinkUrlDraft(e.target.value)}
            placeholder="https://example.com"
            className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
            style={{
              background: 'var(--bg-base)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="submit"
            disabled={!isSafeHttpUrl(linkUrlDraft.trim())}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            style={{ background: 'var(--accent)' }}
          >
            {t('canvasView.add')}
          </button>
        </form>
      )}
    </div>
  );
}
