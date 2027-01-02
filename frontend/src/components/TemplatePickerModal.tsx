import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Search, X } from 'lucide-react';
import type { TemplateItem } from '../types';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { extractPromptVariables, renderTemplate } from '../utils/templates';

interface TemplatePickerModalProps {
  open: boolean;
  templates: TemplateItem[];
  noteTitle?: string;
  noteFolder?: string;
  onClose: () => void;
  onInsert: (renderedContent: string, templateName: string) => void;
}

export function TemplatePickerModal({
  open,
  templates,
  noteTitle = '',
  noteFolder = '',
  onClose,
  onInsert,
}: TemplatePickerModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  useFocusTrap(open, dialogRef);

  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [selected, setSelected] = useState<TemplateItem | null>(null);
  const [promptValues, setPromptValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    setSelected(null);
    setPromptValues({});
    const id = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (selected) setSelected(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, selected, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (tpl) =>
        tpl.name.toLowerCase().includes(q) || tpl.content.toLowerCase().includes(q),
    );
  }, [templates, query]);

  const promptFields = useMemo(
    () => (selected ? extractPromptVariables(selected.content) : []),
    [selected],
  );

  if (!open) return null;

  const chooseTemplate = (tpl: TemplateItem) => {
    const vars = extractPromptVariables(tpl.content);
    if (vars.length === 0) {
      const rendered = renderTemplate(tpl.content, {
        title: noteTitle,
        folder: noteFolder,
      });
      onInsert(rendered, tpl.name);
      onClose();
      return;
    }
    const init: Record<string, string> = {};
    for (const v of vars) init[v] = '';
    setPromptValues(init);
    setSelected(tpl);
  };

  const submitPrompts = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const rendered = renderTemplate(selected.content, {
      title: noteTitle,
      folder: noteFolder,
      prompts: promptValues,
    });
    onInsert(rendered, selected.name);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-20 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('templatePicker.title')}
        className="w-full max-w-md overflow-hidden rounded-2xl border shadow-2xl"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
        }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            <FileText size={15} style={{ color: 'var(--accent)' }} />
            <span>{selected ? selected.name : t('templatePicker.title')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-lg p-1 hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        {selected ? (
          <form onSubmit={submitPrompts} className="space-y-3 p-4">
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('templatePicker.fillVariables')}
            </p>
            {promptFields.map((field, idx) => (
              <label key={field} className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {field}
                </span>
                <input
                  type="text"
                  autoFocus={idx === 0}
                  value={promptValues[field] ?? ''}
                  onChange={(e) =>
                    setPromptValues((prev) => ({ ...prev, [field]: e.target.value }))
                  }
                  className="w-full rounded-lg border px-3 py-1.5 text-sm outline-none focus:border-[var(--accent)]"
                  style={{
                    background: 'var(--bg-base)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
            ))}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              >
                {t('templatePicker.back')}
              </button>
              <button
                type="submit"
                className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90"
                style={{ background: 'var(--accent)' }}
              >
                {t('templatePicker.insert')}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-3">
            <div
              className="mb-2 flex items-center gap-2 rounded-lg border px-2.5 py-1.5 focus-within:border-[var(--accent)]"
              style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}
            >
              <Search size={13} style={{ color: 'var(--text-muted)' }} />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveIdx((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveIdx((i) => Math.max(i - 1, 0));
                  } else if (e.key === 'Enter' && filtered[activeIdx]) {
                    e.preventDefault();
                    chooseTemplate(filtered[activeIdx]);
                  }
                }}
                placeholder={t('templatePicker.searchPlaceholder')}
                className="w-full bg-transparent text-xs outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>

            {filtered.length === 0 ? (
              <p className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                {t('templatePicker.empty')}
              </p>
            ) : (
              <div className="max-h-72 space-y-1 overflow-y-auto">
                {filtered.map((tpl, idx) => {
                  const isActive = idx === activeIdx;
                  const vars = extractPromptVariables(tpl.content);
                  return (
                    <button
                      key={tpl.path}
                      type="button"
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => chooseTemplate(tpl)}
                      className="flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors"
                      style={{
                        background: isActive ? 'var(--accent-surface)' : 'var(--bg-elevated)',
                        borderColor: isActive ? 'var(--accent)' : 'var(--border-subtle)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                          {tpl.name}
                        </div>
                        <div className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {tpl.content.split('\n').find((l) => l.trim())?.slice(0, 72) ?? ''}
                        </div>
                      </div>
                      {vars.length > 0 && (
                        <span
                          className="ml-2 shrink-0 rounded-full px-1.5 py-0.5 text-[10px]"
                          style={{ background: 'var(--bg-base)', color: 'var(--text-muted)' }}
                        >
                          {vars.length} {t('templatePicker.fieldsShort')}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
