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

interface FileTreeProps {
  nodes: TreeNode[];
  activePath: string | null;
  readOnly?: boolean;
  expandSignal?: { mode: 'expand' | 'collapse'; seq: number } | null;
  onSelectNote: (path: string) => void;
  onOpenAttachment?: (node: TreeNode) => void;
  onCreateNote: (folder?: string) => void;
  onCreateFolder: (parent?: string) => void;
  onRename: (node: TreeNode) => void;
  onDelete: (node: TreeNode) => void;
  onIgnoreFolder?: (path: string) => void;
  onMove: (sourcePath: string, targetFolder: string) => void;
}

export function FileTree({
  nodes,
  activePath,
  readOnly = false,
  expandSignal = null,
  onSelectNote,
  onOpenAttachment,
  onCreateNote,
  onCreateFolder,
  onRename,
  onDelete,
  onIgnoreFolder,
  onMove,
}: FileTreeProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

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

  const handleDragStart = (e: React.DragEvent, path: string) => {
    if (readOnly) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/rhyolite-path', path);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropOnFolder = (e: React.DragEvent, targetFolder: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverFolder(null);
    if (readOnly) return;
    const sourcePath = e.dataTransfer.getData('text/rhyolite-path');
    if (!sourcePath) return;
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
              draggable={!readOnly}
              onDragStart={(e) => handleDragStart(e, node.path)}
              onDragOver={(e) => {
                if (readOnly) return;
                if (e.dataTransfer.types.includes('text/rhyolite-path')) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDragOverFolder(node.path);
                }
              }}
              onDragLeave={() => {
                if (dragOverFolder === node.path) setDragOverFolder(null);
              }}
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
        return (
          <div
            key={node.path}
            draggable={!readOnly}
            onDragStart={(e) => handleDragStart(e, node.path)}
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
      return (
        <div
          key={node.path}
          draggable={!readOnly}
          onDragStart={(e) => handleDragStart(e, node.path)}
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
    <div
      className="min-h-full space-y-0.5 px-1.5 py-1"
      onDragOver={(e) => {
        if (readOnly) return;
        if (e.dataTransfer.types.includes('text/rhyolite-path')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setDragOverFolder('');
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target && dragOverFolder === '') {
          setDragOverFolder(null);
        }
      }}
      onDrop={(e) => handleDropOnFolder(e, '')}
      style={{
        outline: dragOverFolder === '' ? '1px dashed var(--accent)' : undefined,
        outlineOffset: '-2px',
      }}
    >
      {renderNodes(nodes, 0)}
    </div>
  );
}
