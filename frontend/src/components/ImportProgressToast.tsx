import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

export interface ImportProgressRow {
  id: number;
  name: string;
  status: 'done' | 'error' | 'skipped' | 'uploading';
}

interface ImportProgressToastProps {
  rows: ImportProgressRow[];
  onDismiss: () => void;
}

export function ImportProgressToast({ rows, onDismiss }: ImportProgressToastProps) {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      data-testid="import-progress"
      className="fixed bottom-4 right-4 z-50 w-72 rounded-xl border p-2.5 text-xs shadow-xl"
      style={{
        background: 'var(--bg-sidebar)',
        borderColor: 'var(--border)',
        boxShadow: 'var(--shadow-modal)',
      }}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
          {t('externalImport.title')}
        </span>
        <button
          type="button"
          aria-label={t('externalImport.dismiss')}
          onClick={onDismiss}
          className="rounded p-0.5 transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <X size={12} />
        </button>
      </div>
      <div className="space-y-1">
        {rows.map((row) => (
          <div key={row.id} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate" style={{ color: 'var(--text-secondary)' }}>
              {row.name}
            </span>
            <span
              className="shrink-0 text-[11px]"
              style={{
                color:
                  row.status === 'done'
                    ? 'var(--accent)'
                    : row.status === 'uploading'
                      ? 'var(--text-muted)'
                      : 'var(--warning)',
              }}
            >
              {t(`externalImport.${row.status === 'error' ? 'failed' : row.status}`)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
