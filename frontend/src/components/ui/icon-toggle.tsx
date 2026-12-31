import type { ReactNode } from 'react';

export interface IconToggleProps {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  label: string;
  shortcut?: string;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function IconToggle({
  pressed,
  onPressedChange,
  label,
  shortcut,
  children,
  disabled = false,
  className = '',
}: IconToggleProps) {
  const title = shortcut ? `${label} (${shortcut})` : label;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={title}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onPressedChange(!pressed);
      }}
      className={`inline-flex items-center justify-center rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      style={{
        background: pressed ? 'var(--bg-active)' : undefined,
        color: pressed ? 'var(--accent)' : 'var(--text-secondary)',
      }}
    >
      {children}
    </button>
  );
}
