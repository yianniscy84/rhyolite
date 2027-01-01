import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface SettingsSectionProps {
  title: string;
  description?: string;
  Icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}

export function SettingsSection({
  title,
  description,
  Icon,
  children,
  className = '',
}: SettingsSectionProps) {
  return (
    <section
      className={`space-y-3 rounded-lg border p-3.5 ${className}`}
      style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
    >
      <div className="space-y-0.5">
        <div
          className="flex items-center gap-1.5 font-medium"
          style={{ color: 'var(--text-primary)' }}
        >
          {Icon && <Icon size={13} style={{ color: 'var(--text-muted)' }} />}
          <span>{title}</span>
        </div>
        {description && (
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {description}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}
