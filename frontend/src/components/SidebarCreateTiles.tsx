import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, FileCode2, FilePlus, FolderPlus } from 'lucide-react';
import type { TemplateItem } from '../types';

interface SidebarCreateTilesProps {
  readOnly?: boolean;
  templates: TemplateItem[];
  onCreateNote: () => void;
  onCreateFolder: () => void;
  onCreateFromTemplate: (template: TemplateItem) => void;
  onOpenDailyNote: () => void;
  onAction?: () => void;
}

const tileClass =
  'flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-md border px-2 py-2.5 text-center text-[11px] font-medium leading-tight transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';

const tileStyle = {
  background: 'var(--bg-sidebar)',
  borderColor: 'var(--border-subtle)',
  color: 'var(--text-secondary)',
};

export function SidebarCreateTiles({
  readOnly = false,
  templates,
  onCreateNote,
  onCreateFolder,
  onCreateFromTemplate,
  onOpenDailyNote,
  onAction,
}: SidebarCreateTilesProps) {
  const { t } = useTranslation();
  const [templatesOpen, setTemplatesOpen] = useState(false);

  const run = (action: () => void) => {
    onAction?.();
    action();
  };

  return (
    <div className="space-y-1.5">
      <div
        role="group"
        aria-label={t('app.create')}
        className={`grid gap-1 rounded-lg border p-1 ${readOnly ? 'grid-cols-1' : 'grid-cols-2'}`}
        style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
      >
        {!readOnly && (
          <>
            <button
              type="button"
              onClick={() => run(onCreateNote)}
              className={tileClass}
              style={tileStyle}
            >
              <FilePlus size={18} />
              <span>{t('app.newNote')}</span>
            </button>
            <button
              type="button"
              onClick={() => run(onCreateFolder)}
              className={tileClass}
              style={tileStyle}
            >
              <FolderPlus size={18} />
              <span>{t('app.newFolder')}</span>
            </button>
            <button
              type="button"
              aria-expanded={templatesOpen}
              onClick={() => setTemplatesOpen((v) => !v)}
              className={tileClass}
              style={tileStyle}
            >
              <FileCode2 size={18} />
              <span>{t('app.newNoteFromTemplate')}</span>
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => run(onOpenDailyNote)}
          className={tileClass}
          style={tileStyle}
        >
          <CalendarDays size={18} />
          <span>{t('app.todaysDailyNote')}</span>
        </button>
      </div>

      {!readOnly && templatesOpen && (
        <div
          role="group"
          aria-label={t('app.templates')}
          className="rounded-lg border p-1 text-xs"
          style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
        >
          <div
            className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('app.templates')}
          </div>
          {templates.length === 0 ? (
            <div className="px-2 py-2" style={{ color: 'var(--text-muted)' }}>
              {t('app.templatesEmpty')}
            </div>
          ) : (
            templates.map((tpl) => (
              <button
                key={tpl.path}
                type="button"
                onClick={() => {
                  onAction?.();
                  onCreateFromTemplate(tpl);
                }}
                className="flex w-full items-center rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                style={{ color: 'var(--text-primary)' }}
              >
                <span className="truncate">{tpl.title}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
