import type { ButtonHTMLAttributes } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  style,
  type = 'button',
  ...props
}: ButtonProps) {
  const sizeClass = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs';
  const variantClass =
    variant === 'primary'
      ? 'transition-opacity hover:opacity-90'
      : variant === 'ghost'
        ? 'transition-colors hover:bg-[var(--bg-hover)]'
        : 'border transition-colors hover:bg-[var(--bg-hover)]';

  const variantStyle =
    variant === 'primary'
      ? { background: 'var(--accent)', color: 'var(--accent-on, #FFFFFF)' }
      : variant === 'danger'
        ? { borderColor: 'var(--border)', color: 'var(--danger)' }
        : variant === 'ghost'
          ? { color: 'var(--text-muted)' }
          : { borderColor: 'var(--border)', color: 'var(--text-primary)' };

  return (
    <button
      {...props}
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium disabled:cursor-not-allowed disabled:opacity-50 ${sizeClass} ${variantClass} ${className}`}
      style={{ ...variantStyle, ...style }}
    />
  );
}
