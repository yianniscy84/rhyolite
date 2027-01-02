import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface SettingsSectionProps {
  title: string;
  description?: string;
  Icon?: LucideIcon;
  badge?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
}

export function SettingsSection({
  title,
  description,
  Icon,
  badge,
  action,
  children,
  className = '',
}: SettingsSectionProps) {
  return (
    <section
      className={`space-y-3 rounded-lg border p-3.5 ${className}`}
      style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div
            className="flex items-center gap-1.5 font-medium"
            style={{ color: 'var(--text-primary)' }}
          >
            {Icon && <Icon size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />}
            <span>{title}</span>
            {badge !== undefined && badge !== null && (
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums"
                style={{ background: 'var(--bg-sidebar)', color: 'var(--text-muted)' }}
              >
                {badge}
              </span>
            )}
          </div>
          {description && (
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {description}
            </p>
          )}
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}
