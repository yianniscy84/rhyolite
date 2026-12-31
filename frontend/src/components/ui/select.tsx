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
  const widthClass = /\bw-\S+/.test(className) ? '' : 'w-full';
  return (
    <select
      {...props}
      className={`${widthClass} rounded-lg border px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50 ${className}`}
      style={{
        background: surface === 'sidebar' ? 'var(--bg-sidebar)' : 'var(--bg-base)',
        borderColor: 'var(--border)',
        color: 'var(--text-primary)',
        ...style,
      }}
    />
  );
}
