import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export type SettingsNoticeVariant = 'error' | 'success' | 'warning' | 'info';

interface SettingsNoticeProps {
  variant: SettingsNoticeVariant;
  children: ReactNode;
  className?: string;
}

const VARIANT_CONFIG: Record<
  SettingsNoticeVariant,
  { color: string; Icon: typeof Info }
> = {
  error: { color: 'var(--danger)', Icon: AlertCircle },
  success: { color: 'var(--success)', Icon: CheckCircle2 },
  warning: { color: 'var(--warning)', Icon: AlertTriangle },
  info: { color: 'var(--accent)', Icon: Info },
};

export function SettingsNotice({ variant, children, className = '' }: SettingsNoticeProps) {
  const { color, Icon } = VARIANT_CONFIG[variant];
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] ${className}`}
      style={{
        borderColor: `color-mix(in srgb, ${color} 35%, transparent)`,
        background: `color-mix(in srgb, ${color} 10%, transparent)`,
        color: variant === 'warning' ? 'var(--text-primary)' : color,
      }}
    >
      <Icon size={13} className="mt-0.5 shrink-0" style={{ color }} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
