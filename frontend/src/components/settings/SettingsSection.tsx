import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, type LucideIcon } from 'lucide-react';

interface SettingsSectionProps {
  title: string;
  description?: string;
  Icon?: LucideIcon;
  badge?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
}

export function SettingsSection({
  title,
  description,
  Icon,
  badge,
  action,
  children,
  className = '',
  collapsible = false,
  defaultOpen = true,
}: SettingsSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const showBody = Boolean(children) && (!collapsible || open);

  return (
    <section
      className={`rounded-lg border p-3.5 ${showBody ? 'space-y-3' : ''} ${className}`}
      style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
    >
      <div
        className={`flex flex-wrap justify-between gap-3 ${children ? 'items-start' : 'items-center'}`}
      >
        {collapsible ? (
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            className="min-w-0 flex-1 space-y-0.5 text-left outline-none"
          >
            <div
              className="flex items-center gap-1.5 font-medium"
              style={{ color: 'var(--text-primary)' }}
            >
              {open ? (
                <ChevronDown size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              ) : (
                <ChevronRight size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
              )}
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
              <p className="pl-5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {description}
              </p>
            )}
          </button>
        ) : (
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
        )}
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      {showBody && children}
    </section>
  );
}
