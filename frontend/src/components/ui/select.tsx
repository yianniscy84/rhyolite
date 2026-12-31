import type { SelectHTMLAttributes } from 'react';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  surface?: 'base' | 'sidebar';
}

export function Select({
  surface = 'base',
  className = '',
  style,
  ...props
}: SelectProps) {
  return (
    <select
      {...props}
      className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)] disabled:opacity-50 ${className}`}
      style={{
        background: surface === 'sidebar' ? 'var(--bg-sidebar)' : 'var(--bg-base)',
        borderColor: 'var(--border)',
        color: 'var(--text-primary)',
        ...style,
      }}
    />
  );
}
