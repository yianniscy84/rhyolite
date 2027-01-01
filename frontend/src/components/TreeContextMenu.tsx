import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export interface ContextMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
}

interface TreeContextMenuProps {
  x: number;
  y: number;
  label: string;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function TreeContextMenu({ x, y, label, items, onClose }: TreeContextMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [active, setActive] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const left = Math.max(4, Math.min(x, window.innerWidth - rect.width - 4));
    const top = Math.max(4, Math.min(y, window.innerHeight - rect.height - 4));
    setPos({ left, top });
  }, [x, y, items.length]);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const close = () => onClose();
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [onClose]);

  const run = (item: ContextMenuItem) => {
    onClose();
    item.onSelect();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(items.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      run(items[active]);
    } else if (e.key === 'Tab') {
      e.preventDefault();
    }
  };

  return (
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      aria-activedescendant={`tree-ctx-${items[active]?.key}`}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 min-w-[11rem] rounded-lg border py-1 text-[13px] outline-none"
      style={{
        left: pos.left,
        top: pos.top,
        background: 'var(--bg-sidebar)',
        borderColor: 'var(--border)',
        boxShadow: 'var(--shadow-modal)',
      }}
    >
      {items.map((item, i) => (
        <div key={item.key}>
          {item.separatorBefore && (
            <div
              role="separator"
              className="my-1 border-t"
              style={{ borderColor: 'var(--border-subtle)' }}
            />
          )}
          <div
            id={`tree-ctx-${item.key}`}
            role="menuitem"
            aria-disabled={false}
            onMouseEnter={() => setActive(i)}
            onClick={() => run(item)}
            className="flex cursor-pointer items-center gap-2 px-3 py-1.5"
            style={{
              background: i === active ? 'var(--bg-hover)' : undefined,
              color: item.danger ? 'var(--danger)' : 'var(--text-secondary)',
            }}
          >
            <span className="flex w-4 shrink-0 items-center justify-center opacity-80">
              {item.icon}
            </span>
            <span className="min-w-0 truncate">{item.label}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
