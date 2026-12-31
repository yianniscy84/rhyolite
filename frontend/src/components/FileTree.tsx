import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  ChevronRight,
  EyeOff,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Paperclip,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { TreeNode } from '../types';
import { TREE_DRAG_TYPE } from '../utils/dropLink';

interface FileTreeProps {
  nodes: TreeNode[];
  activePath: string | null;
  readOnly?: boolean;
  expandSignal?: { mode: 'expand' | 'collapse'; seq: number } | null;
  revealFolder?: { path: string; seq: number } | null;
  onSelectNote: (path: string) => void;
  onOpenAttachment?: (node: TreeNode) => void;
  onCreateNote: (folder?: string) => void;
  onCreateFolder: (parent?: string) => void;
  onRename: (node: TreeNode) => void;
  onDelete: (node: TreeNode) => void;
  onIgnoreFolder?: (path: string) => void;
  onMove: (sourcePath: string, targetFolder: string) => void;
  onImportFiles?: (files: File[], targetFolder: string) => void;
}

export function FileTree({
  nodes,
  activePath,
  readOnly = false,
  expandSignal = null,
  revealFolder = null,
  onSelectNote,
  onOpenAttachment,
  onCreateNote,
  onCreateFolder,
  onRename,
  onDelete,
  onIgnoreFolder,
  onMove,
  onImportFiles,
}: FileTreeProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [dragPill, setDragPill] = useState<{
    label: string;
    left: number;
    top: number;
  } | null>(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const expandTimerRef = useRef<number | null>(null);
  const expandTargetRef = useRef<string | null>(null);

  useEffect(() => {
    if (!revealFolder || !revealFolder.path) return;
    const parts = revealFolder.path.split('/').filter(Boolean);
    const next: Record<string, boolean> = {};
    let prefix = '';
    for (const part of parts) {
      prefix = prefix ? `${prefix}/${part}` : part;
      next[prefix] = true;
    }
    setExpanded((prev) => ({ ...prev, ...next }));
    const timer = window.setTimeout(() => {
      const row = document.querySelector(
        `[data-node-path="${revealFolder.path.replace(/"/g, '\\"')}"]`,
      ) as HTMLElement | null;
      row?.scrollIntoView?.({ block: 'nearest' });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [revealFolder]);

  useEffect(() => {
    if (!expandSignal) return;
    if (expandSignal.mode === 'expand') {
      setExpanded({});
      return;
    }
    const next: Record<string, boolean> = {};
    const walk = (items: TreeNode[]) => {
      for (const n of items) {
        if (n.type === 'folder') {
          next[n.path] = false;
          if (n.children) walk(n.children);
        }
      }
    };
    walk(nodesRef.current);
    setExpanded(next);
  }, [expandSignal]);

  const isExpanded = (path: string) => expanded[path] !== false;
  const toggleFolder = (path: string) => {
    setExpanded((prev) => ({ ...prev, [path]: !isExpanded(path) }));
  };

  const clearExpandTimer = () => {
    if (expandTimerRef.current !== null) {
      window.clearTimeout(expandTimerRef.current);
      expandTimerRef.current = null;
    }
    expandTargetRef.current = null;
  };

  const clearDragState = () => {
    clearExpandTimer();
    setDragOverFolder(null);
    setDragPill(null);
  };

  const scheduleExpand = (folder: string) => {
    if (!folder) return;
    if (expandTargetRef.current === folder) return;
    clearExpandTimer();
    expandTargetRef.current = folder;
    expandTimerRef.current = window.setTimeout(() => {
      expandTimerRef.current = null;
      expandTargetRef.current = null;
      setExpanded((prev) => (prev[folder] === false ? { ...prev, [folder]: true } : prev));
    }, 600);
  };

  const parentFolder = (path: string) => {
    const idx = path.lastIndexOf('/');
    return idx === -1 ? '' : path.slice(0, idx);
  };

  const showDragTarget = (e: React.DragEvent, folder: string) => {
    setDragOverFolder(folder);
    scheduleExpand(folder);
    setDragPill({
      label: folder || t('sidebarPanels.root'),
      left: e.clientX + 12,
      top: e.clientY + 16,
    });
  };

  const handleDragStart = (e: React.DragEvent, path: string) => {
    if (readOnly) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData(TREE_DRAG_TYPE, path);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOverTarget = (e: React.DragEvent, folder: string) => {
    if (readOnly) return;
    const types = Array.from(e.dataTransfer.types ?? []);
    const isTreeDrag = types.includes(TREE_DRAG_TYPE);
    const isFileDrag = types.includes('Files');
    if (!isTreeDrag && !isFileDrag) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = isFileDrag ? 'copy' : 'move';
    showDragTarget(e, folder);
  };

  const handleDragLeaveTarget = (e: React.DragEvent, folder: string) => {
    const next = e.relatedTarget as Node | null;
    if (next && e.currentTarget.contains(next)) return;
    if (dragOverFolder === folder) clearDragState();
  };

  const handleDropOnFolder = (e: React.DragEvent, targetFolder: string) => {
    e.preventDefault();
    e.stopPropagation();
    clearDragState();
    if (readOnly) return;
    const sourcePath = e.dataTransfer.getData(TREE_DRAG_TYPE);
    if (!sourcePath) {
      const files = Array.from(e.dataTransfer.files ?? []);
      if (files.length > 0) {
        onImportFiles?.(files, targetFolder);
      }
      return;
    }
    // Prevent dropping folder into itself or a descendant
    if (targetFolder && (targetFolder === sourcePath || targetFolder.startsWith(`${sourcePath}/`))) {
      return;
    }
    // Skip if already in that folder
    const lastSlash = sourcePath.lastIndexOf('/');
    const currentFolder = lastSlash === -1 ? '' : sourcePath.slice(0, lastSlash);
    if (currentFolder === targetFolder) return;
    if (targetFolder) {
      setExpanded((prev) => ({ ...prev, [targetFolder]: true }));
    }
    onMove(sourcePath, targetFolder);
  };

  const renderNodes = (items: TreeNode[], depth: number) =>
    items.map((node) => {
      const paddingLeft = 10 + depth * 14;
      if (node.type === 'folder') {
        const open = isExpanded(node.path);
        const isDropTarget = dragOverFolder === node.path;
        return (
          <div key={node.path}>
            <div
              data-node-path={node.path}
              draggable={!readOnly}
              onDragStart={(e) => handleDragStart(e, node.path)}
              onDragEnd={clearDragState}
              onDragOver={(e) => handleDragOverTarget(e, node.path)}
              onDragLeave={(e) => handleDragLeaveTarget(e, node.path)}
              onDrop={(e) => handleDropOnFolder(e, node.path)}
              className="group flex cursor-pointer items-center gap-1 rounded-md py-1 pr-1.5 text-[13px] transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                paddingLeft,
                color: 'var(--text-secondary)',
                background: isDropTarget ? 'var(--bg-active)' : undefined,
                outline: isDropTarget ? '1px dashed var(--accent)' : undefined,
              }}
              onClick={() => toggleFolder(node.path)}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center opacity-70">
                {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </span>
              {open ? (
                <FolderOpen size={14} className="shrink-0 opacity-80" />
              ) : (
                <Folder size={14} className="shrink-0 opacity-80" />
              )}
              <span className="min-w-0 flex-1 truncate font-medium">{node.name}</span>
              {!readOnly && (
                <div className="hidden items-center gap-0.5 group-hover:flex">
                  <button
                    type="button"
                    title={t('fileTree.newNoteInFolder')}
                    className="rounded p-0.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpanded((prev) => ({ ...prev, [node.path]: true }));
                      onCreateNote(node.path);
                    }}
                  >
                    <FilePlus size={12} />
                  </button>
                  <button
                    type="button"
                    title={t('fileTree.newSubfolder')}
                    className="rounded p-0.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpanded((prev) => ({ ...prev, [node.path]: true }));
                      onCreateFolder(node.path);
                    }}
                  >
                    <FolderPlus size={12} />
                  </button>
                  <button
                    type="button"
                    title={t('fileTree.renameFolder')}
                    className="rounded p-0.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRename(node);
                    }}
                  >
                    <Pencil size={12} />
                  </button>
                  {onIgnoreFolder && (
                    <button
                      type="button"
                      title={t('fileTree.hideFolder')}
                      aria-label={t('fileTree.hideFolderAria', { name: node.name })}
                      className="rounded p-0.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      onClick={(e) => {
                        e.stopPropagation();
                        onIgnoreFolder(node.path);
                      }}
                    >
                      <EyeOff size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    title={t('fileTree.deleteFolder')}
                    className="rounded p-0.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--danger)]"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(node);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              )}
            </div>
            {open && node.children && node.children.length > 0 && (
              <div>{renderNodes(node.children, depth + 1)}</div>
            )}
          </div>
        );
      }

      if (node.type === 'attachment') {
        const isImg = Boolean(node.is_image);
        const targetFolder = parentFolder(node.path);
        return (
          <div
            key={node.path}
            draggable={!readOnly}
            onDragStart={(e) => handleDragStart(e, node.path)}
            onDragEnd={clearDragState}
            onDragOver={(e) => handleDragOverTarget(e, targetFolder)}
            onDragLeave={(e) => handleDragLeaveTarget(e, targetFolder)}
            onDrop={(e) => handleDropOnFolder(e, targetFolder)}
            className="group flex cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-1.5 text-[13px] transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              paddingLeft: paddingLeft + 16,
              color: 'var(--text-muted)',
            }}
            onClick={() => {
              if (onOpenAttachment) {
                onOpenAttachment(node);
              } else {
                window.open(`/api/attachment?path=${encodeURIComponent(node.path)}`, '_blank', 'noreferrer');
              }
            }}
          >
            {isImg ? (
              <ImageIcon size={14} className="shrink-0 opacity-80" />
            ) : (
              <Paperclip size={13} className="shrink-0 opacity-75" />
            )}
            <span className="min-w-0 flex-1 truncate">{node.name}</span>
          </div>
        );
      }

      const active = node.path === activePath;
      const targetFolder = parentFolder(node.path);
      return (
        <div
          key={node.path}
          draggable={!readOnly}
          onDragStart={(e) => handleDragStart(e, node.path)}
          onDragEnd={clearDragState}
          onDragOver={(e) => handleDragOverTarget(e, targetFolder)}
          onDragLeave={(e) => handleDragLeaveTarget(e, targetFolder)}
          onDrop={(e) => handleDropOnFolder(e, targetFolder)}
          className="group flex cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-1.5 text-[13px] transition-colors"
          style={{
            paddingLeft: paddingLeft + 16,
            background: active ? 'var(--accent-surface)' : undefined,
            color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
          }}
          onMouseEnter={(e) => {
            if (!active) e.currentTarget.style.background = 'var(--bg-hover)';
          }}
          onMouseLeave={(e) => {
            if (!active) e.currentTarget.style.background = '';
          }}
          onClick={() => onSelectNote(node.path)}
        >
          <FileText
            size={14}
            className="shrink-0"
            style={{ color: active ? 'var(--accent-fg)' : 'var(--text-muted)' }}
          />
          <span className={`min-w-0 flex-1 truncate ${active ? 'font-medium' : ''}`}>
            {node.name}
          </span>
          {!readOnly && (
            <div className="hidden items-center gap-0.5 group-hover:flex">
              <button
                type="button"
                title={t('fileTree.renameNote')}
                className="rounded p-0.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                onClick={(e) => {
                  e.stopPropagation();
                  onRename(node);
                }}
              >
                <Pencil size={12} />
              </button>
              <button
                type="button"
                title={t('fileTree.deleteNote')}
                className="rounded p-0.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--danger)]"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(node);
                }}
              >
                <Trash2 size={12} />
              </button>
            </div>
          )}
        </div>
      );
    });

  if (nodes.length === 0) {
    return (
      <div className="px-3 py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
        {t('fileTree.empty')}
      </div>
    );
  }

  return (
    <>
      <div
        className="min-h-full space-y-0.5 px-1.5 py-1"
        onDragOver={(e) => handleDragOverTarget(e, '')}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target && dragOverFolder === '') clearDragState();
        }}
        onDrop={(e) => handleDropOnFolder(e, '')}
        style={{
          outline: dragOverFolder === '' ? '1px dashed var(--accent)' : undefined,
          outlineOffset: '-2px',
        }}
      >
        {renderNodes(nodes, 0)}
      </div>
      {dragPill && (
        <div
          data-testid="drag-target-pill"
          className="pointer-events-none fixed z-50 rounded-full px-2 py-0.5 text-[11px] font-semibold"
          style={{
            left: dragPill.left,
            top: dragPill.top,
            background: 'var(--accent)',
            color: 'var(--accent-fg, #fff)',
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          {dragPill.label}
        </div>
      )}
    </>
  );
}
