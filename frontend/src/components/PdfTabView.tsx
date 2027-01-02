import { useTranslation } from 'react-i18next';
import { Download, ExternalLink, FileText } from 'lucide-react';

interface PdfTabViewProps {
  path: string;
}

export function PdfTabView({ path }: PdfTabViewProps) {
  const { t } = useTranslation();
  const title = path.split('/').pop() ?? path;
  const inlineUrl = `/api/attachment?path=${encodeURIComponent(path)}&inline=1`;
  const downloadUrl = `/api/attachment?path=${encodeURIComponent(path)}`;

  return (
    <div className="flex h-full w-full flex-col" style={{ background: 'var(--bg-base)' }}>
      <div
        className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2 text-xs"
        style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <FileText size={14} className="shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
            {title}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <a
            href={inlineUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <ExternalLink size={12} />
            <span>{t('pdfView.open')}</span>
          </a>
          <a
            href={downloadUrl}
            download={title}
            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <Download size={12} />
            <span>{t('pdfView.download')}</span>
          </a>
        </div>
      </div>
      <iframe
        title={title}
        src={inlineUrl}
        className="min-h-0 flex-1 w-full border-0"
      />
    </div>
  );
}
