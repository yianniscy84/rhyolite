import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface SettingsTabHeaderProps {
  Icon: LucideIcon;
  title: string;
  subtitle: string;
  badge?: ReactNode;
}

export function SettingsTabHeader({ Icon, title, subtitle, badge }: SettingsTabHeaderProps) {
  return (
    <div
      className="flex items-center gap-3 rounded-lg border p-3.5"
      style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
    >
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ background: 'var(--accent-surface)', color: 'var(--accent-fg)' }}
      >
        <Icon size={17} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {title}
          </h3>
          {badge !== undefined && badge !== null && (
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
              style={{ background: 'var(--bg-sidebar)', color: 'var(--text-muted)' }}
            >
              {badge}
            </span>
          )}
        </div>
        <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {subtitle}
        </p>
      </div>
    </div>
  );
}
