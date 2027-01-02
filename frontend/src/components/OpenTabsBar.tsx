import { useTranslation } from 'react-i18next';
import { CalendarDays, FileText, LayoutDashboard, Network, X } from 'lucide-react';
import { isCanvasPath } from '../utils/canvas';
import { isCalendarTab, isGraphTab, isPdfPath } from '../utils/specialTabs';
import { TAB_DRAG_TYPE, reorderTabs } from '../utils/tabOrder';

interface OpenTabsBarProps {
  openTabs: string[];
  activeNotePath: string | null;
  activeCanvasPath?: string | null;
  activePdfPath?: string | null;
  showGraph: boolean;
  showCalendar: boolean;
  saveState: 'saved' | 'dirty' | 'saving' | 'error';
  onReorderTabs: (updater: (prev: string[]) => string[]) => void;
  onActivateTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onContextMenu: (menu: { x: number; y: number; path: string }) => void;
}

export function OpenTabsBar({
  openTabs,
  activeNotePath,
  activeCanvasPath = null,
  activePdfPath = null,
  showGraph,
  showCalendar,
  saveState,
  onReorderTabs,
  onActivateTab,
  onCloseTab,
  onContextMenu,
}: OpenTabsBarProps) {
  const { t } = useTranslation();

  if (openTabs.length === 0) return null;

  return (
    <div
      className="flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2 py-1"
      style={{
        background: 'var(--bg-base)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {openTabs.map((tabPath) => {
        const graphTab = isGraphTab(tabPath);
        const calendarTab = isCalendarTab(tabPath);
        const canvasTab = isCanvasPath(tabPath);
        const pdfTab = isPdfPath(tabPath);
        const title = graphTab
          ? t('header.graphView')
          : calendarTab
            ? t('header.calendar')
            : canvasTab
              ? (tabPath.split('/').pop()?.replace(/\.canvas$/i, '') ?? tabPath)
              : pdfTab
                ? (tabPath.split('/').pop() ?? tabPath)
                : (tabPath.split('/').pop()?.replace(/\.md$/i, '') ?? tabPath);
        const isActive = graphTab
          ? showGraph
          : calendarTab
            ? showCalendar
            : canvasTab
              ? !showGraph && !showCalendar && activeCanvasPath === tabPath
              : pdfTab
                ? !showGraph && !showCalendar && !activeCanvasPath && activePdfPath === tabPath
                : !showGraph &&
                  !showCalendar &&
                  !activeCanvasPath &&
                  !activePdfPath &&
                  activeNotePath === tabPath;
        const isUnsaved =
          !graphTab &&
          !calendarTab &&
          !canvasTab &&
          !pdfTab &&
          isActive &&
          (saveState === 'dirty' || saveState === 'saving');

        return (
          <div
            key={tabPath}
            draggable
            title={t('app.tabDragHint')}
            onDragStart={(e) => {
              e.dataTransfer.setData(TAB_DRAG_TYPE, tabPath);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (Array.from(e.dataTransfer.types ?? []).includes(TAB_DRAG_TYPE)) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
              }
            }}
            onDrop={(e) => {
              const dragged = e.dataTransfer.getData(TAB_DRAG_TYPE);
              if (!dragged) return;
              e.preventDefault();
              onReorderTabs((prev) => reorderTabs(prev, dragged, tabPath));
            }}
            data-tab-path={tabPath}
            data-unsaved={isUnsaved ? 'true' : undefined}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                onCloseTab(tabPath);
              }
            }}
            onClick={() => onActivateTab(tabPath)}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onContextMenu({ x: e.clientX, y: e.clientY, path: tabPath });
            }}
            className="group flex max-w-[180px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] transition-colors"
            style={{
              background: isActive ? 'var(--bg-sidebar)' : 'transparent',
              borderColor: isActive ? 'var(--border)' : 'transparent',
              color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            {graphTab && (
              <Network
                size={11}
                className="shrink-0"
                style={{ color: isActive ? 'var(--accent)' : undefined }}
              />
            )}
            {calendarTab && (
              <CalendarDays
                size={11}
                className="shrink-0"
                style={{ color: isActive ? 'var(--accent)' : undefined }}
              />
            )}
            {canvasTab && (
              <LayoutDashboard
                size={11}
                className="shrink-0"
                style={{ color: isActive ? 'var(--accent)' : undefined }}
              />
            )}
            {pdfTab && (
              <FileText
                size={11}
                className="shrink-0"
                style={{ color: isActive ? 'var(--accent)' : undefined }}
              />
            )}
            {isUnsaved && (
              <span
                data-testid="tab-unsaved-dot"
                title={t('header.unsaved')}
                aria-label={t('header.unsaved')}
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: 'var(--accent)' }}
              />
            )}
            <span className={`truncate ${isActive ? 'font-medium' : ''}`}>{title}</span>
            <button
              type="button"
              aria-label={t('app.closeTabAria', { title })}
              onClick={(e) => {
                e.stopPropagation();
                onCloseTab(tabPath);
              }}
              className="rounded p-0.5 opacity-60 hover:bg-[var(--bg-hover)] hover:opacity-100"
            >
              <X size={11} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
