import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageDown, RefreshCw } from 'lucide-react';
import { api } from '../../api';
import type { ConvertibleImageItem } from '../../types';
import { formatBytes } from '../../utils/format';
import { convertImageToWebp } from '../../utils/imageCompress';
import { Button } from '../ui/button';
import { SettingsNotice } from './SettingsNotice';
import { SettingsSection } from './SettingsSection';

interface WebpConverterSectionProps {
  readOnly: boolean;
  onConverted?: () => void;
}

interface ItemStatus {
  state: 'converted' | 'skipped' | 'error';
  newSize?: number;
  message?: string;
}

export function WebpConverterSection({ readOnly, onConverted }: WebpConverterSectionProps) {
  const { t } = useTranslation();
  const [images, setImages] = useState<ConvertibleImageItem[] | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [statuses, setStatuses] = useState<Record<string, ItemStatus>>({});
  const [quality, setQuality] = useState(85);
  const [maxWidth, setMaxWidth] = useState(1920);
  const [scanning, setScanning] = useState(false);
  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const handleScan = async () => {
    setScanning(true);
    setNotice(null);
    setStatuses({});
    try {
      const res = await api.listConvertibleImages();
      setImages(res.images);
      const nextSel: Record<string, boolean> = {};
      for (const img of res.images) nextSel[img.path] = true;
      setSelected(nextSel);
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : t('settings.maintenance.actionError'),
        isError: true,
      });
    } finally {
      setScanning(false);
    }
  };

  const selectedImages = images ? images.filter((img) => selected[img.path]) : [];

  const handleConvert = async () => {
    if (readOnly || converting || selectedImages.length === 0) return;
    setConverting(true);
    setNotice(null);
    setProgress({ done: 0, total: selectedImages.length });

    let convertedCount = 0;
    let skippedCount = 0;
    let savedBytes = 0;
    let updatedNotesTotal = 0;
    const nextStatuses: Record<string, ItemStatus> = { ...statuses };

    for (let i = 0; i < selectedImages.length; i += 1) {
      const img = selectedImages[i];
      try {
        const res = await fetch(`/api/attachment?path=${encodeURIComponent(img.path)}`, {
          credentials: 'same-origin',
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const sourceBlob = await res.blob();
        const conv = await convertImageToWebp(sourceBlob, img.name, {
          quality: quality / 100,
          maxWidth,
        });
        if (conv.skipped) {
          skippedCount += 1;
          nextStatuses[img.path] = {
            state: 'skipped',
            newSize: conv.newSize,
          };
        } else {
          const replaced = await api.replaceImageWithWebp(img.path, conv.blob, conv.filename);
          convertedCount += 1;
          savedBytes += Math.max(0, img.size - replaced.new_size);
          updatedNotesTotal += replaced.updated_notes;
          nextStatuses[img.path] = {
            state: 'converted',
            newSize: replaced.new_size,
          };
        }
      } catch (err) {
        nextStatuses[img.path] = {
          state: 'error',
          message: err instanceof Error ? err.message : t('settings.maintenance.actionError'),
        };
      }
      setStatuses({ ...nextStatuses });
      setProgress({ done: i + 1, total: selectedImages.length });
    }

    setConverting(false);
    setProgress(null);
    setNotice({
      text: t('settings.maintenance.webp.summary', {
        converted: convertedCount,
        saved: formatBytes(savedBytes),
        skipped: skippedCount,
        notes: updatedNotesTotal,
      }),
    });
    if (convertedCount > 0) {
      onConverted?.();
      try {
        const refreshed = await api.listConvertibleImages();
        setImages(refreshed.images);
        const keepSel: Record<string, boolean> = {};
        for (const img of refreshed.images) keepSel[img.path] = false;
        setSelected(keepSel);
      } catch {
        // ignore refresh failure
      }
    }
  };

  const allSelected = images !== null && images.length > 0 && selectedImages.length === images.length;

  return (
    <SettingsSection
      title={t('settings.maintenance.webp.title')}
      description={t('settings.maintenance.webp.description')}
      Icon={ImageDown}
      action={
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="shrink-0"
          disabled={scanning || converting || readOnly}
          onClick={() => void handleScan()}
        >
          {scanning && <RefreshCw size={12} className="animate-spin" />}
          {scanning ? t('settings.maintenance.webp.scanning') : t('settings.maintenance.webp.scanButton')}
        </Button>
      }
    >
      <div className="space-y-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
            <span>{t('settings.maintenance.webp.quality', { value: quality })}</span>
            <input
              type="range"
              min={50}
              max={95}
              step={5}
              value={quality}
              disabled={readOnly || converting}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-24 accent-[var(--accent)]"
            />
          </label>
          <label className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
            <span>{t('settings.maintenance.webp.maxWidth')}</span>
            <select
              value={maxWidth}
              disabled={readOnly || converting}
              onChange={(e) => setMaxWidth(Number(e.target.value))}
              className="rounded-md border px-2 py-1 text-xs outline-none focus:border-[var(--accent)]"
              style={{
                background: 'var(--bg-sidebar)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <option value={1920}>1920 px</option>
              <option value={1600}>1600 px</option>
              <option value={1280}>1280 px</option>
              <option value={0}>{t('settings.maintenance.webp.originalWidth')}</option>
            </select>
          </label>
        </div>

        {notice && (
          <SettingsNotice variant={notice.isError ? 'error' : 'info'}>{notice.text}</SettingsNotice>
        )}

        {images !== null && (
          images.length === 0 ? (
            <p className="py-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('settings.maintenance.webp.empty')}
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <label className="flex cursor-pointer items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={allSelected}
                    disabled={converting}
                    onChange={(e) => {
                      const next: Record<string, boolean> = {};
                      for (const img of images) next[img.path] = e.target.checked;
                      setSelected(next);
                    }}
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                  />
                  <span>
                    {t('settings.maintenance.webp.selectAll', {
                      selected: selectedImages.length,
                      total: images.length,
                    })}
                  </span>
                </label>

                <Button
                  type="button"
                  size="sm"
                  disabled={readOnly || converting || selectedImages.length === 0}
                  onClick={() => void handleConvert()}
                >
                  {converting && <RefreshCw size={12} className="animate-spin" />}
                  {converting && progress
                    ? t('settings.maintenance.webp.converting', {
                        done: progress.done,
                        total: progress.total,
                      })
                    : t('settings.maintenance.webp.convertButton', {
                        count: selectedImages.length,
                      })}
                </Button>
              </div>

              <div
                className="max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-lg border"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {images.map((img) => {
                  const st = statuses[img.path];
                  return (
                    <label
                      key={img.path}
                      className="flex cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(selected[img.path])}
                          disabled={converting}
                          onChange={(e) =>
                            setSelected((prev) => ({ ...prev, [img.path]: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                        />
                        <span className="truncate font-mono" style={{ color: 'var(--text-primary)' }}>
                          {img.path}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                        <span>{t('settings.maintenance.webp.refs', { count: img.ref_count })}</span>
                        <span>{formatBytes(img.size)}</span>
                        {st?.state === 'skipped' && (
                          <span className="rounded px-1.5 py-0.5 text-[10px]" style={{ background: 'var(--bg-elevated)' }}>
                            {t('settings.maintenance.webp.skippedLarger')}
                          </span>
                        )}
                        {st?.state === 'converted' && st.newSize !== undefined && (
                          <span className="rounded px-1.5 py-0.5 text-[10px]" style={{ color: 'var(--accent)' }}>
                            → {formatBytes(st.newSize)}
                          </span>
                        )}
                        {st?.state === 'error' && (
                          <span className="rounded px-1.5 py-0.5 text-[10px]" style={{ color: 'var(--danger)' }}>
                            {t('settings.maintenance.webp.failed')}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )
        )}
      </div>
    </SettingsSection>
  );
}
