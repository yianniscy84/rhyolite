import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  EyeOff,
  FileCode2,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  LayoutDashboard,
  Copy,
  CopyPlus,
  ExternalLink,
  FolderInput,
  Paperclip,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type { TemplateItem, TreeNode } from '../types';
import { TREE_DRAG_TYPE } from '../utils/dropLink';
import { findFolderNote } from '../utils/folderNotes';
import { TreeContextMenu, type ContextMenuItem } from './TreeContextMenu';

interface FileTreeProps {
  nodes: TreeNode[];
  activePath: string | null;
  readOnly?: boolean;
  expandSignal?: { mode: 'expand' | 'collapse'; seq: number } | null;
  revealFolder?: { path: string; seq: number } | null;
  onSelectNote: (path: string) => void;
  onOpenAttachment?: (node: TreeNode) => void;
  onCreateNote: (folder?: string) => void;
  onCreateCanvas?: (folder?: string) => void;
  onCreateFolder: (parent?: string) => void;
  templates?: TemplateItem[];
  onCreateFromTemplate?: (template: TemplateItem, folder?: string) => void;
  onOpenDailyNote?: () => void;
  onCollapseAllFolders?: () => void;
  allFoldersCollapsed?: boolean;
  emptyState?: ReactNode;
  onRename: (node: TreeNode) => void;
  onDuplicate?: (node: TreeNode) => void;
  onDelete: (node: TreeNode) => void;
  onIgnoreFolder?: (path: string) => void;
  onMove: (sourcePath: string, targetFolder: string) => void;
  onImportFiles?: (files: File[], targetFolder: string) => void;
  selectedPaths?: string[];
  onSelectionChange?: (paths: string[]) => void;
  onMoveSelected?: () => void;
  onTrashSelected?: () => void;
  onMoveTo?: (paths: string[]) => void;
  onCopyPath?: (path: string) => void;
  folderNotes?: { enabled: boolean; hideInTree: boolean };
  onCreateFolderNote?: (folderPath: string) => void;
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
  onCreateCanvas,
  onCreateFolder,
  templates = [],
  onCreateFromTemplate,
  onOpenDailyNote,
  onCollapseAllFolders,
  allFoldersCollapsed = false,
  emptyState,
  onRename,
  onDuplicate,
  onDelete,
  onIgnoreFolder,
  onMove,
  onImportFiles,
  selectedPaths = [],
  onSelectionChange,
  onMoveSelected,
  onTrashSelected,
  onMoveTo,
  folderNotes,
  onCreateFolderNote,
  onCopyPath,
}: FileTreeProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [dragPill, setDragPill] = useState<{
    label: string;
    left: number;
    top: number;
  } | null>(null);
  const dragOverFolderRef = useRef<string | null>(null);
  const dragPillRef = useRef<HTMLDivElement | null>(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const expandTimerRef = useRef<number | null>(null);
  const expandTargetRef = useRef<string | null>(null);
  const anchorRef = useRef<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; node: TreeNode | null } | null>(null);
  const [templatePicker, setTemplatePicker] = useState<{
    x: number;
    y: number;
    folder?: string;
  } | null>(null);
  const selectedSet = new Set(selectedPaths);
  const hasSelection = selectedPaths.length > 0;

  useEffect(() => {
    if (!hasSelection || !onSelectionChange) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[role="dialog"]')) return;
      onSelectionChange([]);
      anchorRef.current = null;
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasSelection, onSelectionChange]);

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
    dragOverFolderRef.current = null;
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

  const folderNotesOn = Boolean(folderNotes?.enabled);
  const childrenOf = (node: TreeNode): TreeNode[] => {
    const children = node.children ?? [];
    if (!folderNotesOn || !folderNotes?.hideInTree) return children;
    const fn = findFolderNote(node);
    return fn ? children.filter((c) => c.path !== fn.path) : children;
  };

  const visiblePaths = (): string[] => {
    const out: string[] = [];
    const walk = (items: TreeNode[]) => {
      for (const n of items) {
        if (n.type === 'attachment') continue;
        out.push(n.path);
        if (n.type === 'folder' && n.children && isExpanded(n.path)) walk(childrenOf(n));
      }
    };
    walk(nodes);
    return out;
  };

  /** Returns true when the click was a selection gesture (so the default action is skipped). */
  const handleSelectionClick = (e: React.MouseEvent, node: TreeNode): boolean => {
    if (readOnly || !onSelectionChange || node.type === 'attachment') return false;
    if (e.ctrlKey || e.metaKey) {
      const next = selectedSet.has(node.path)
        ? selectedPaths.filter((p) => p !== node.path)
        : [...selectedPaths, node.path];
      onSelectionChange(next);
      anchorRef.current = node.path;
      return true;
    }
    if (e.shiftKey) {
      const order = visiblePaths();
      const anchor = anchorRef.current && order.includes(anchorRef.current) ? anchorRef.current : null;
      if (!anchor) {
        onSelectionChange([node.path]);
        anchorRef.current = node.path;
        return true;
      }
      const a = order.indexOf(anchor);
      const b = order.indexOf(node.path);
      onSelectionChange(order.slice(Math.min(a, b), Math.max(a, b) + 1));
      return true;
    }
    if (hasSelection) {
      onSelectionChange([]);
      anchorRef.current = null;
    }
    return false;
  };

  const findNode = (path: string, items: TreeNode[] = nodes): TreeNode | null => {
    for (const n of items) {
      if (n.path === path) return n;
      if (n.children) {
        const hit = findNode(path, n.children);
        if (hit) return hit;
      }
    }
    return null;
  };

  const closeMenu = () => setMenu(null);

  const menuHandlers = (node: TreeNode) => ({
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setMenu({ x: e.clientX, y: e.clientY, node });
    },
  });

  const buildEmptyMenuItems = (): ContextMenuItem[] => {
    const items: ContextMenuItem[] = [];
    if (!readOnly) {
      items.push({
        key: 'newNote',
        label: t('app.newNote'),
        icon: <FilePlus size={13} />,
        onSelect: () => onCreateNote(),
      });
      if (onCreateCanvas) {
        items.push({
          key: 'newCanvas',
          label: t('fileTree.menu.newCanvas'),
          icon: <LayoutDashboard size={13} />,
          onSelect: () => onCreateCanvas(),
        });
      }
      items.push({
        key: 'newFolder',
        label: t('app.newFolder'),
        icon: <FolderPlus size={13} />,
        onSelect: () => onCreateFolder(),
      });
      if (onCreateFromTemplate) {
        items.push({
          key: 'newFromTemplate',
          label: t('app.newNoteFromTemplate'),
          icon: <FileCode2 size={13} />,
          onSelect: () => {
            const coords = menu ? { x: menu.x, y: menu.y } : { x: 0, y: 0 };
            setTemplatePicker({ ...coords });
          },
        });
      }
    }
    if (onOpenDailyNote) {
      items.push({
        key: 'daily',
        label: t('app.todaysDailyNote'),
        icon: <CalendarDays size={13} />,
        separatorBefore: !readOnly,
        onSelect: onOpenDailyNote,
      });
    }
    if (onCollapseAllFolders) {
      items.push({
        key: 'collapseAll',
        label: allFoldersCollapsed ? t('app.expandAllFolders') : t('app.collapseAllFolders'),
        icon: allFoldersCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />,
        separatorBefore: !readOnly || Boolean(onOpenDailyNote),
        onSelect: onCollapseAllFolders,
      });
    }
    return items;
  };

  const buildMenuItems = (node: TreeNode): ContextMenuItem[] => {
    const multi = !readOnly && selectedSet.has(node.path) && selectedPaths.length > 1;
    if (multi) {
      return [
        {
          key: 'move',
          label: t('fileTree.menu.moveMany', { count: selectedPaths.length }),
          icon: <FolderInput size={13} />,
          onSelect: () => onMoveTo?.(selectedPaths),
        },
        {
          key: 'trash',
          label: t('fileTree.menu.trashMany', { count: selectedPaths.length }),
          icon: <Trash2 size={13} />,
          danger: true,
          separatorBefore: true,
          onSelect: () => onTrashSelected?.(),
        },
      ];
    }
    const items: ContextMenuItem[] = [];
    if (node.type !== 'folder') {
      items.push({
        key: 'open',
        label: t('fileTree.menu.open'),
        icon: <ExternalLink size={13} />,
        onSelect: () => {
          if (node.type === 'note') onSelectNote(node.path);
          else if (onOpenAttachment) onOpenAttachment(node);
          else
            window.open(
              `/api/attachment?path=${encodeURIComponent(node.path)}`,
              '_blank',
              'noreferrer',
            );
        },
      });
    } else {
      items.push({
        key: 'open',
        label: isExpanded(node.path) ? t('fileTree.menu.collapse') : t('fileTree.menu.expand'),
        icon: <FolderOpen size={13} />,
        onSelect: () => toggleFolder(node.path),
      });
      if (folderNotesOn) {
        const fn = findFolderNote(node);
        if (fn) {
          items.push({
            key: 'openFolderNote',
            label: t('fileTree.menu.openFolderNote'),
            icon: <ExternalLink size={13} />,
            onSelect: () => onSelectNote(fn.path),
          });
        } else if (!readOnly && onCreateFolderNote) {
          items.push({
            key: 'createFolderNote',
            label: t('fileTree.menu.createFolderNote'),
            icon: <FilePlus size={13} />,
            onSelect: () => onCreateFolderNote(node.path),
          });
        }
      }
      if (!readOnly) {
        items.push({
          key: 'newNote',
          label: t('fileTree.menu.newNote'),
          icon: <FilePlus size={13} />,
          onSelect: () => {
            setExpanded((prev) => ({ ...prev, [node.path]: true }));
            onCreateNote(node.path);
          },
        });
        if (onCreateCanvas) {
          items.push({
            key: 'newCanvas',
            label: t('fileTree.menu.newCanvas'),
            icon: <LayoutDashboard size={13} />,
            onSelect: () => {
              setExpanded((prev) => ({ ...prev, [node.path]: true }));
              onCreateCanvas(node.path);
            },
          });
        }
        items.push({
          key: 'newFolder',
          label: t('fileTree.menu.newSubfolder'),
          icon: <FolderPlus size={13} />,
          onSelect: () => {
            setExpanded((prev) => ({ ...prev, [node.path]: true }));
            onCreateFolder(node.path);
          },
        });
        if (onCreateFromTemplate) {
          items.push({
            key: 'newFromTemplate',
            label: t('fileTree.menu.newFromTemplate'),
            icon: <FileCode2 size={13} />,
            onSelect: () => {
              const coords = menu ? { x: menu.x, y: menu.y } : { x: 0, y: 0 };
              setTemplatePicker({ ...coords, folder: node.path });
            },
          });
        }
      }
    }
    if (!readOnly && node.type !== 'attachment') {
      items.push({
        key: 'rename',
        label: t('fileTree.menu.rename'),
        icon: <Pencil size={13} />,
        onSelect: () => onRename(node),
      });
      if (node.type === 'note' && onDuplicate) {
        items.push({
          key: 'duplicate',
          label: t('fileTree.menu.duplicate'),
          icon: <CopyPlus size={13} />,
          onSelect: () => onDuplicate(node),
        });
      }
      items.push({
        key: 'move',
        label: t('fileTree.menu.moveTo'),
        icon: <FolderInput size={13} />,
        onSelect: () => onMoveTo?.([node.path]),
      });
    }
    items.push({
      key: 'copy',
      label: t('fileTree.menu.copyPath'),
      icon: <Copy size={13} />,
      onSelect: () => onCopyPath?.(node.path),
    });
    if (!readOnly && node.type === 'folder' && onIgnoreFolder) {
      items.push({
        key: 'hide',
        label: t('fileTree.menu.hideFolder'),
        icon: <EyeOff size={13} />,
        onSelect: () => onIgnoreFolder(node.path),
      });
    }
    if (!readOnly && node.type !== 'attachment') {
      items.push({
        key: 'trash',
        label: t('fileTree.menu.trash'),
        icon: <Trash2 size={13} />,
        danger: true,
        separatorBefore: true,
        onSelect: () => onDelete(node),
      });
    }
    return items;
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isMenuKey = e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10');
      if (!isMenuKey || !activePath) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.closest('.cm-editor'))
      ) {
        return;
      }
      const node = findNode(activePath);
      if (!node) return;
      e.preventDefault();
      const row = document.querySelector(
        `[data-node-path="${activePath.replace(/"/g, '\\"')}"]`,
      ) as HTMLElement | null;
      const rect = row?.getBoundingClientRect();
      setMenu({ x: (rect?.left ?? 40) + 24, y: (rect?.bottom ?? 40) - 4, node });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const parentFolder = (path: string) => {
    const idx = path.lastIndexOf('/');
    return idx === -1 ? '' : path.slice(0, idx);
  };

  const showDragTarget = (e: React.DragEvent, folder: string) => {
    const hasPoint = Number.isFinite(e.clientX) && Number.isFinite(e.clientY);
    const left = hasPoint ? e.clientX + 12 : 0;
    const top = hasPoint ? e.clientY + 16 : 0;
    // Move the pill directly on pointer moves so the whole tree does not
    // rerender on every dragover event.
    if (dragPillRef.current) {
      dragPillRef.current.style.left = `${left}px`;
      dragPillRef.current.style.top = `${top}px`;
    }
    if (dragOverFolderRef.current === folder) return;
    dragOverFolderRef.current = folder;
    setDragOverFolder(folder);
    scheduleExpand(folder);
    setDragPill({
      label: folder || t('sidebarPanels.root'),
      left,
      top,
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
        const isSelected = selectedSet.has(node.path);
        const folderNote = folderNotesOn ? findFolderNote(node) : undefined;
        const children = childrenOf(node);
        const isActiveFolderNote = Boolean(folderNote && folderNote.path === activePath);
        return (
          <div key={node.path}>
            <div
              data-node-path={node.path}
              data-selected={isSelected || undefined}
              draggable={!readOnly}
              onDragStart={(e) => handleDragStart(e, node.path)}
              {...menuHandlers(node)}
              onDragEnd={clearDragState}
              onDragOver={(e) => handleDragOverTarget(e, node.path)}
              onDragLeave={(e) => handleDragLeaveTarget(e, node.path)}
              onDrop={(e) => handleDropOnFolder(e, node.path)}
              className="group flex cursor-pointer items-center gap-1 rounded-md py-1 pr-1.5 text-[13px] transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                paddingLeft,
                color: 'var(--text-secondary)',
                background:
                  isDropTarget || isSelected || isActiveFolderNote ? 'var(--bg-active)' : undefined,
                outline: isDropTarget ? '1px dashed var(--accent)' : undefined,
              }}
              onClick={(e) => {
                if (handleSelectionClick(e, node)) return;
                if (folderNote) onSelectNote(folderNote.path);
                else toggleFolder(node.path);
              }}
            >
              <span
                role={folderNote ? 'button' : undefined}
                aria-label={folderNote ? t('fileTree.menu.toggleFolder') : undefined}
                aria-expanded={folderNote ? open : undefined}
                className="flex h-4 w-4 shrink-0 items-center justify-center opacity-70"
                onClick={
                  folderNote
                    ? (e) => {
                        e.stopPropagation();
                        toggleFolder(node.path);
                      }
                    : undefined
                }
              >
                {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </span>
              {open ? (
                <FolderOpen size={14} className="shrink-0 opacity-80" />
              ) : (
                <Folder size={14} className="shrink-0 opacity-80" />
              )}
              <span className="min-w-0 flex-1 truncate font-medium">{node.name}</span>
              {folderNote && <FileText size={11} className="shrink-0 opacity-50" />}
            </div>
            {open && children.length > 0 && <div>{renderNodes(children, depth + 1)}</div>}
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
            {...menuHandlers(node)}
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
            {node.path.toLowerCase().endsWith('.canvas') ? (
              <LayoutDashboard size={14} className="shrink-0 opacity-85" />
            ) : node.path.toLowerCase().endsWith('.pdf') ? (
              <FileText size={14} className="shrink-0 opacity-85" />
            ) : isImg ? (
              <ImageIcon size={14} className="shrink-0 opacity-80" />
            ) : (
              <Paperclip size={13} className="shrink-0 opacity-75" />
            )}
            <span className="min-w-0 flex-1 truncate">{node.name}</span>
          </div>
        );
      }

      const active = node.path === activePath;
      const isSelected = selectedSet.has(node.path);
      const targetFolder = parentFolder(node.path);
      return (
        <div
          key={node.path}
          data-node-path={node.path}
          data-selected={isSelected || undefined}
          draggable={!readOnly}
          onDragStart={(e) => handleDragStart(e, node.path)}
          {...menuHandlers(node)}
          onDragEnd={clearDragState}
          onDragOver={(e) => handleDragOverTarget(e, targetFolder)}
          onDragLeave={(e) => handleDragLeaveTarget(e, targetFolder)}
          onDrop={(e) => handleDropOnFolder(e, targetFolder)}
          className="group flex cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-1.5 text-[13px] transition-colors"
          style={{
            paddingLeft: paddingLeft + 16,
            background: active
              ? 'var(--accent-surface)'
              : isSelected
                ? 'var(--bg-active)'
                : undefined,
            color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
          }}
          onMouseEnter={(e) => {
            if (!active && !isSelected) e.currentTarget.style.background = 'var(--bg-hover)';
          }}
          onMouseLeave={(e) => {
            if (!active && !isSelected) e.currentTarget.style.background = '';
          }}
          onClick={(e) => {
            if (!handleSelectionClick(e, node)) onSelectNote(node.path);
          }}
        >
          <FileText
            size={14}
            className="shrink-0"
            style={{ color: active ? 'var(--accent-fg)' : 'var(--text-muted)' }}
          />
          <span className={`min-w-0 flex-1 truncate ${active ? 'font-medium' : ''}`}>
            {node.name}
          </span>
        </div>
      );
    });

  const openEmptyMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, node: null });
  };

  const renderTemplatePicker = () => {
    if (!templatePicker) return null;
    const items: ContextMenuItem[] =
      templates.length === 0
        ? [
            {
              key: 'empty',
              label: t('app.templatesEmpty'),
              onSelect: () => setTemplatePicker(null),
            },
          ]
        : templates.map((tpl) => ({
            key: tpl.path,
            label: tpl.title,
            icon: <FileCode2 size={13} />,
            onSelect: () => {
              const folder = templatePicker.folder;
              setTemplatePicker(null);
              onCreateFromTemplate?.(tpl, folder);
            },
          }));
    return (
      <TreeContextMenu
        x={templatePicker.x}
        y={templatePicker.y}
        label={t('app.templates')}
        items={items}
        onClose={() => setTemplatePicker(null)}
      />
    );
  };

  if (nodes.length === 0) {
    return (
      <>
        <div
          data-testid="file-tree-empty"
          className="px-3 py-6 text-center text-xs"
          style={{ color: 'var(--text-muted)' }}
          onContextMenu={openEmptyMenu}
        >
          {emptyState ?? t('fileTree.empty')}
        </div>
        {menu && (
          <TreeContextMenu
            x={menu.x}
            y={menu.y}
            label={t('fileTree.menu.emptyLabel')}
            items={buildEmptyMenuItems()}
            onClose={closeMenu}
          />
        )}
        {renderTemplatePicker()}
      </>
    );
  }

  return (
    <>
      {hasSelection && !readOnly && (
        <div
          className="sticky top-0 z-10 flex items-center gap-1.5 border-b px-2 py-1.5 text-[11px]"
          style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
        >
          <span
            role="status"
            aria-live="polite"
            className="mr-auto font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t('fileTree.selectedCount', { count: selectedPaths.length })}
          </span>
          <button
            type="button"
            onClick={onMoveSelected}
            className="inline-flex items-center gap-1 rounded px-1.5 py-1 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <FolderInput size={12} /> {t('fileTree.moveSelected')}
          </button>
          <button
            type="button"
            onClick={onTrashSelected}
            className="inline-flex items-center gap-1 rounded px-1.5 py-1 hover:bg-[var(--bg-hover)] hover:text-[var(--danger)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Trash2 size={12} /> {t('fileTree.trashSelected')}
          </button>
          <button
            type="button"
            aria-label={t('fileTree.clearSelection')}
            title={t('fileTree.clearSelection')}
            onClick={() => {
              onSelectionChange?.([]);
              anchorRef.current = null;
            }}
            className="rounded p-1 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={12} />
          </button>
        </div>
      )}
      <div
        data-testid="file-tree"
        className="min-h-full select-none space-y-0.5 px-1.5 py-1"
        onContextMenu={openEmptyMenu}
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
      {menu && (
        <TreeContextMenu
          x={menu.x}
          y={menu.y}
          label={
            menu.node
              ? t('fileTree.menu.label', { name: menu.node.name })
              : t('fileTree.menu.emptyLabel')
          }
          items={menu.node ? buildMenuItems(menu.node) : buildEmptyMenuItems()}
          onClose={closeMenu}
        />
      )}
      {renderTemplatePicker()}
      {dragPill && (
        <div
          ref={dragPillRef}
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
