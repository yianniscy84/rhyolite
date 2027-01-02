import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, RotateCcw, X } from 'lucide-react';
import { SwitchRow } from '../graph/GraphControls';

interface CanvasSettingsDrawerProps {
  snapToGrid: boolean;
  setSnapToGrid: (value: boolean) => void;
  snapToObjects: boolean;
  setSnapToObjects: (value: boolean) => void;
  canvasLocked: boolean;
  setCanvasLocked: (value: boolean) => void;
  vaultReadOnly: boolean;
  nodeCount: number;
  edgeCount: number;
  zoom: number;
  onResetOptions: () => void;
  onClose: () => void;
}

export function CanvasSettingsDrawer({
  snapToGrid,
  setSnapToGrid,
  snapToObjects,
  setSnapToObjects,
  canvasLocked,
  setCanvasLocked,
  vaultReadOnly,
  nodeCount,
  edgeCount,
  zoom,
  onResetOptions,
  onClose,
}: CanvasSettingsDrawerProps) {
  const { t } = useTranslation();
  const [behaviorOpen, setBehaviorOpen] = useState(true);
  const [summaryOpen, setSummaryOpen] = useState(true);

  return (
    <div
      className="max-h-[calc(100vh-12rem)] w-64 overflow-y-auto rounded-xl border shadow-xl"
      style={{
        background: 'var(--bg-sidebar)',
        borderColor: 'var(--border)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Header (matches GraphFilterDrawer) */}
      <div
        className="flex items-center justify-between border-b px-3 py-2 text-xs font-semibold"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <span>{t('canvasView.options')}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onResetOptions}
            title={t('canvasView.resetOptions')}
            aria-label={t('canvasView.resetOptions')}
            className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <RotateCcw size={12} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('settings.close')}
            className="rounded p-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Behavior section */}
      <div className="border-b px-3 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button"
          onClick={() => setBehaviorOpen((v) => !v)}
          className="mb-1.5 flex w-full items-center gap-1 text-[11px] font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          {behaviorOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          {t('canvasView.behavior')}
        </button>
        {behaviorOpen && (
          <div className="space-y-1">
            <SwitchRow
              label={t('canvasView.snapToGrid')}
              checked={snapToGrid}
              onChange={setSnapToGrid}
            />
            <SwitchRow
              label={t('canvasView.snapToObjects')}
              checked={snapToObjects}
              onChange={setSnapToObjects}
            />
            <div className={vaultReadOnly ? 'pointer-events-none opacity-60' : undefined}>
              <SwitchRow
                label={t('canvasView.readOnly')}
                checked={vaultReadOnly || canvasLocked}
                onChange={setCanvasLocked}
              />
            </div>
          </div>
        )}
      </div>

      {/* Summary section */}
      <div className="px-3 py-2">
        <button
          type="button"
          onClick={() => setSummaryOpen((v) => !v)}
          className="mb-1.5 flex w-full items-center gap-1 text-[11px] font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          {summaryOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          {t('canvasView.summary')}
        </button>
        {summaryOpen && (
          <div className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            <div className="flex items-center justify-between">
              <span>{t('canvasView.nodes')}</span>
              <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {nodeCount}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>{t('canvasView.edges')}</span>
              <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {edgeCount}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>{t('canvasView.zoom')}</span>
              <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {Math.round(zoom * 100)}%
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
