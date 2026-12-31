import type { ReactNode } from 'react';
import { Switch } from './switch';

interface FieldProps {
  htmlFor?: string;
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}

export function Field({ htmlFor, label, hint, children, className = '' }: FieldProps) {
  return (
    <div className={className}>
      <label
        htmlFor={htmlFor}
        className="mb-1.5 block font-medium"
        style={{ color: 'var(--text-primary)' }}
      >
        {label}
      </label>
      {children}
      {hint && (
        <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {hint}
        </p>
      )}
    </div>
  );
}

interface SwitchRowProps {
  id?: string;
  label: ReactNode;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function SwitchRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
}: SwitchRowProps) {
  return (
    <div
      className={`flex items-center justify-between gap-4 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}
      onClick={(e) => {
        if (disabled) return;
        const target = e.target as HTMLElement;
        if (target.closest('button')) return;
        onCheckedChange(!checked);
      }}
    >
      <div className="min-w-0">
        <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
          {label}
        </div>
        {description && (
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {description}
          </div>
        )}
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-label={typeof label === 'string' ? label : undefined}
      />
    </div>
  );
}
