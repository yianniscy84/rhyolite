import { useTranslation } from 'react-i18next';
import { Copy, FolderOpen, Pin, PinOff, RotateCcw, X } from 'lucide-react';
import { isSpecialTab } from '../utils/specialTabs';
import { TreeContextMenu, type ContextMenuItem } from './TreeContextMenu';

interface TabContextMenuProps {
  menu: { path: string; x: number; y: number };
  openTabs: string[];
  pinnedNotes: string[];
  hasClosedTabs: boolean;
  onCloseTab: (path: string) => void;
  onCloseOthers: (path: string) => void;
  onCloseRight: (path: string) => void;
  onCloseAll: () => void;
  onReopenClosed: () => void;
  onTogglePin: (path: string) => void;
  onReveal: (folder: string) => void;
  onCopyPath: (path: string) => void;
  onClose: () => void;
}

export function TabContextMenu({
  menu,
  openTabs,
  pinnedNotes,
  hasClosedTabs,
  onCloseTab,
  onCloseOthers,
  onCloseRight,
  onCloseAll,
  onReopenClosed,
  onTogglePin,
  onReveal,
  onCopyPath,
  onClose,
}: TabContextMenuProps) {
  const { t } = useTranslation();
  const idx = openTabs.indexOf(menu.path);
  const isPinned = pinnedNotes.includes(menu.path);
  const title = menu.path.split('/').pop()?.replace(/\.md$/i, '') ?? menu.path;
  const folder = menu.path.includes('/')
    ? menu.path.slice(0, menu.path.lastIndexOf('/'))
    : '';

  const items: ContextMenuItem[] = [
    {
      key: 'close',
      label: t('tabMenu.close'),
      icon: <X size={13} />,
      onSelect: () => onCloseTab(menu.path),
    },
  ];
  if (openTabs.length > 1) {
    items.push({
      key: 'closeOthers',
      label: t('tabMenu.closeOthers'),
      onSelect: () => onCloseOthers(menu.path),
    });
  }
  if (idx !== -1 && idx < openTabs.length - 1) {
    items.push({
      key: 'closeRight',
      label: t('tabMenu.closeRight'),
      onSelect: () => onCloseRight(menu.path),
    });
  }
  if (openTabs.length > 1) {
    items.push({
      key: 'closeAll',
      label: t('tabMenu.closeAll'),
      onSelect: () => onCloseAll(),
    });
  }
  if (hasClosedTabs) {
    items.push({
      key: 'reopen',
      label: t('tabMenu.reopen'),
      icon: <RotateCcw size={13} />,
      separatorBefore: true,
      onSelect: () => onReopenClosed(),
    });
  }
  if (!isSpecialTab(menu.path)) {
    items.push({
      key: 'pin',
      label: isPinned ? t('tabMenu.unpin') : t('tabMenu.pin'),
      icon: isPinned ? <PinOff size={13} /> : <Pin size={13} />,
      separatorBefore: true,
      onSelect: () => onTogglePin(menu.path),
    });
    items.push({
      key: 'reveal',
      label: t('tabMenu.reveal'),
      icon: <FolderOpen size={13} />,
      onSelect: () => onReveal(folder),
    });
    items.push({
      key: 'copyPath',
      label: t('tabMenu.copyPath'),
      icon: <Copy size={13} />,
      onSelect: () => onCopyPath(menu.path),
    });
  }

  return (
    <TreeContextMenu
      x={menu.x}
      y={menu.y}
      label={t('tabMenu.label', { title })}
      items={items}
      onClose={onClose}
    />
  );
}
