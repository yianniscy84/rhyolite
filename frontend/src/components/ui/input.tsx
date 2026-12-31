import type { InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  surface?: 'base' | 'sidebar';
}

export function Input({
  surface = 'base',
  className = '',
  style,
  ...props
}: InputProps) {
  return (
    <input
      {...props}
      className={`w-full rounded-lg border px-3 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50 ${className}`}
      style={{
        background: surface === 'sidebar' ? 'var(--bg-sidebar)' : 'var(--bg-base)',
        borderColor: 'var(--border)',
        color: 'var(--text-primary)',
        ...style,
      }}
    />
  );
}
