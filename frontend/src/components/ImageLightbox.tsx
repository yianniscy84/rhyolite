import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, ExternalLink, X } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface ImageLightboxProps {
  src: string;
  alt: string;
  onClose: () => void;
}

export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(true, dialogRef);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const fileName = alt.split('/').pop() || alt || 'Image';

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('lightbox.imagePreview', { name: fileName })}
    >
      <div
        className="mb-3 flex w-full max-w-5xl items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#16171f]/90 px-4 py-2 text-xs text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="min-w-0 truncate font-medium">{alt || fileName}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          <a
            href={src}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            title={t('lightbox.openOriginal')}
          >
            <ExternalLink size={13} />
            <span className="hidden sm:inline">{t('lightbox.open')}</span>
          </a>
          <a
            href={src}
            download={fileName}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            title={t('lightbox.download')}
          >
            <Download size={13} />
            <span className="hidden sm:inline">{t('lightbox.download')}</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            title={t('lightbox.closeEsc')}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <img
        src={src}
        alt={alt}
        className="max-h-[82vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
