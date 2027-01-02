import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlignLeft,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  List,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react';

interface PropertiesEditorProps {
  frontmatter: Record<string, unknown>;
  readOnly?: boolean;
  variant?: 'inspector' | 'inline';
  onSetProperty: (key: string, value: unknown) => void;
}

const STANDARD_KEYS = ['tags', 'aliases', 'status', 'date'] as const;
const STATUS_VALUES = ['draft', 'active', 'done', 'archived', 'paused'] as const;

function baseKey(key: string): string {
  return key.split('.').pop()?.toLowerCase() ?? key.toLowerCase();
}

function normalizeList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function isDateKey(key: string): boolean {
  const lower = baseKey(key);
  return (
    lower === 'date' ||
    lower === 'updated' ||
    lower === 'created' ||
    lower.endsWith('date') ||
    lower.endsWith('_at') ||
    lower === 'due' ||
    lower === 'deadline'
  );
}

function isDateValue(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(value.trim());
}

function isUrlValue(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\/\S+$/i.test(value.trim());
}

function defaultPropertyValue(key: string): unknown {
  const lower = baseKey(key);
  if (lower === 'tags' || lower === 'aliases') return [];
  if (lower === 'status') return 'draft';
  if (isDateKey(lower)) return new Date().toISOString().slice(0, 10);
  return '';
}

function PropertyTypeIcon({ propertyKey, value }: { propertyKey: string; value: unknown }) {
  const lower = baseKey(propertyKey);
  const cls = 'shrink-0 opacity-65';
  if (lower === 'tags' || lower === 'aliases' || Array.isArray(value)) {
    return <Tag size={13} className={cls} aria-hidden="true" />;
  }
  if (typeof value === 'boolean') {
    return <CheckSquare size={13} className={cls} aria-hidden="true" />;
  }
  if (isDateKey(propertyKey) || (typeof value === 'string' && isDateValue(value))) {
    return <Calendar size={13} className={cls} aria-hidden="true" />;
  }
  if (lower === 'status') {
    return <List size={13} className={cls} aria-hidden="true" />;
  }
  return <AlignLeft size={13} className={cls} aria-hidden="true" />;
}

function PropertyListEditor({
  name,
  items,
  readOnly,
  inline = false,
  onChange,
}: {
  name: string;
  items: string[];
  readOnly: boolean;
  inline?: boolean;
  onChange: (items: string[]) => void;
}) {
  const { t } = useTranslation();
  const [newItem, setNewItem] = useState('');

  const addItem = () => {
    const value = newItem.trim();
    if (!value) return;
    if (!items.some((item) => item.toLowerCase() === value.toLowerCase())) {
      onChange([...items, value]);
    }
    setNewItem('');
  };

  if (inline) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {items.map((item) => (
          <span
            key={item}
            className="inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
            style={{ background: 'var(--accent-surface)', color: 'var(--accent-fg)' }}
          >
            <span className="max-w-[12rem] truncate">{item}</span>
            {!readOnly && (
              <button
                type="button"
                aria-label={t('inspector.removeItem', { item })}
                onClick={() => onChange(items.filter((v) => v !== item))}
                className="rounded-full p-0.5 transition-opacity hover:opacity-75"
              >
                <X size={10} />
              </button>
            )}
          </span>
        ))}
        {!readOnly && (
          <input
            type="text"
            value={newItem}
            aria-label={t('inspector.addItemForKey', { key: name })}
            placeholder={`+ ${t('inspector.addItemForKey', { key: name })}`}
            onChange={(e) => setNewItem(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                addItem();
              }
            }}
            onBlur={addItem}
            className="min-w-[6rem] flex-1 rounded bg-transparent px-1.5 py-0.5 text-xs outline-none transition-colors focus:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-primary)' }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {items.map((item) => (
            <span
              key={item}
              className="inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
              style={{ background: 'var(--accent-surface)', color: 'var(--accent-fg)' }}
            >
              <span className="max-w-[9rem] truncate">{item}</span>
              {!readOnly && (
                <button
                  type="button"
                  aria-label={t('inspector.removeItem', { item })}
                  onClick={() => onChange(items.filter((v) => v !== item))}
                  className="rounded-full p-0.5 transition-opacity hover:opacity-75"
                >
                  <X size={10} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      {!readOnly && (
        <div className="flex items-center gap-1">
          <input
            type="text"
            value={newItem}
            aria-label={t('inspector.addItemForKey', { key: name })}
            placeholder={t('inspector.addItemForKey', { key: name })}
            onChange={(e) => setNewItem(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addItem();
              }
            }}
            className="min-w-0 flex-1 rounded-md border bg-transparent px-2 py-1 text-[11px] outline-none focus:border-[var(--accent)]"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="button"
            onClick={addItem}
            aria-label={t('inspector.addItemButton', { key: name })}
            className="rounded-md border p-1 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <Plus size={12} />
          </button>
        </div>
      )}
    </div>
  );
}

function PropertyValueEditor({
  propertyKey,
  value,
  readOnly,
  inline = false,
  onChange,
}: {
  propertyKey: string;
  value: unknown;
  readOnly: boolean;
  inline?: boolean;
  onChange: (value: unknown) => void;
}) {
  const { t } = useTranslation();
  const lower = baseKey(propertyKey);
  const label = t('inspector.valueForKey', { key: propertyKey });
  const inputCls = inline
    ? 'w-full rounded px-1.5 py-0.5 text-[13px] bg-transparent outline-none transition-colors hover:bg-[var(--bg-hover)] focus:bg-[var(--bg-elevated)] focus:ring-1 focus:ring-[var(--accent)]'
    : 'w-full rounded-md border bg-transparent px-2 py-1 text-[11px] outline-none focus:border-[var(--accent)]';
  const inputStyle = inline
    ? { color: 'var(--text-primary)' }
    : { borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' };

  if (lower === 'tags' || lower === 'aliases' || Array.isArray(value)) {
    return (
      <PropertyListEditor
        name={propertyKey}
        items={normalizeList(value)}
        readOnly={readOnly}
        inline={inline}
        onChange={onChange}
      />
    );
  }

  if (typeof value === 'boolean') {
    return (
      <div className="flex items-center px-1.5 py-0.5">
        <input
          type="checkbox"
          aria-label={label}
          checked={value}
          disabled={readOnly}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 cursor-pointer accent-[var(--accent)]"
        />
      </div>
    );
  }

  if (isDateKey(propertyKey) || (typeof value === 'string' && isDateValue(value))) {
    const dateValue = typeof value === 'string' ? value.slice(0, 10) : '';
    return (
      <input
        type="date"
        aria-label={label}
        value={/^\d{4}-\d{2}-\d{2}$/.test(dateValue) ? dateValue : ''}
        disabled={readOnly}
        onChange={(e) => onChange(e.target.value)}
        className={inline ? `${inputCls} w-auto` : inputCls}
        style={inputStyle}
      />
    );
  }

  if (lower === 'status') {
    const current = typeof value === 'string' ? value : value == null ? '' : String(value);
    const options = [...STATUS_VALUES];
    if (current && !options.includes(current as (typeof STATUS_VALUES)[number])) {
      options.push(current as (typeof STATUS_VALUES)[number]);
    }
    const labelFor = (status: string) => {
      switch (status) {
        case 'draft':
          return t('inspector.statusDraft');
        case 'active':
          return t('inspector.statusActive');
        case 'done':
          return t('inspector.statusDone');
        case 'archived':
          return t('inspector.statusArchived');
        case 'paused':
          return t('inspector.statusPaused');
        default:
          return status;
      }
    };
    return (
      <select
        aria-label={label}
        value={current}
        disabled={readOnly}
        onChange={(e) => onChange(e.target.value)}
        className={inline ? `${inputCls} w-auto cursor-pointer` : inputCls}
        style={{
          ...inputStyle,
          background: inline ? 'transparent' : 'var(--bg-elevated)',
        }}
      >
        <option value="">{t('inspector.selectPlaceholder')}</option>
        {options.map((status) => (
          <option key={status} value={status}>
            {labelFor(status)}
          </option>
        ))}
      </select>
    );
  }

  const textValue =
    value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value);
  const url = isUrlValue(value) ? value.trim() : null;

  return (
    <div className="flex items-center gap-1.5">
      <input
        type="text"
        aria-label={label}
        value={textValue}
        disabled={readOnly}
        onChange={(e) => onChange(e.target.value)}
        className={inputCls}
        style={{
          ...inputStyle,
          color: url ? 'var(--accent)' : 'var(--text-primary)',
        }}
      />
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          title={t('inspector.openLink')}
          aria-label={t('inspector.openLink')}
          className="shrink-0 rounded p-1 transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <ExternalLink size={12} />
        </a>
      )}
    </div>
  );
}

export function PropertiesEditor({
  frontmatter,
  readOnly = false,
  variant = 'inspector',
  onSetProperty,
}: PropertiesEditorProps) {
  const { t } = useTranslation();
  const [newKey, setNewKey] = useState('');
  const [addingOpen, setAddingOpen] = useState(false);
  const [inlineCollapsed, setInlineCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('rhyolite_properties_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const toggleInlineCollapsed = () => {
    setInlineCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('rhyolite_properties_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const entries = Object.entries(frontmatter);
  const keysLower = new Set(entries.map(([key]) => key.toLowerCase()));
  const missingStandard = STANDARD_KEYS.filter((key) => !keysLower.has(key));

  const addCustomProperty = () => {
    const trimmed = newKey.trim();
    if (!trimmed || keysLower.has(trimmed.toLowerCase())) return;
    onSetProperty(trimmed, defaultPropertyValue(trimmed));
    setNewKey('');
    setAddingOpen(false);
  };

  const labelForStandard = (key: (typeof STANDARD_KEYS)[number]) => {
    switch (key) {
      case 'tags':
        return t('inspector.tags');
      case 'aliases':
        return t('inspector.aliases');
      case 'status':
        return t('inspector.status');
      case 'date':
        return t('inspector.date');
    }
  };

  if (variant === 'inline') {
    return (
      <div className="mb-6">
        <button
          type="button"
          onClick={toggleInlineCollapsed}
          aria-expanded={!inlineCollapsed}
          className="mb-2 inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-xs font-semibold tracking-wide transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          {inlineCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          <span>{t('inspector.properties')}</span>
          {inlineCollapsed && (
            <span
              className="rounded-full px-1.5 py-0 text-[10px] font-medium"
              style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
            >
              {entries.length}
            </span>
          )}
        </button>

        {!inlineCollapsed && (
        <>
        <div className="space-y-0.5">
          {entries.map(([key, value]) => (
            <div
              key={key}
              className="group grid grid-cols-[minmax(115px,155px)_1fr_auto] items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-[var(--bg-elevated)]"
            >
              <div
                className="flex min-w-0 items-center gap-2 text-[13px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <PropertyTypeIcon propertyKey={key} value={value} />
                <span className="truncate">{key}</span>
              </div>
              <div className="min-w-0">
                <PropertyValueEditor
                  propertyKey={key}
                  value={value}
                  readOnly={readOnly}
                  inline
                  onChange={(next) => onSetProperty(key, next)}
                />
              </div>
              {!readOnly && (
                <button
                  type="button"
                  aria-label={t('inspector.removeProperty', { key })}
                  onClick={() => onSetProperty(key, undefined)}
                  className="rounded p-1 opacity-0 transition-opacity hover:bg-[var(--bg-hover)] group-hover:opacity-75 hover:!opacity-100"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          ))}
        </div>

        {!readOnly && (
          <div className="mt-1.5 px-1.5">
            {!addingOpen ? (
              <button
                type="button"
                onClick={() => setAddingOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Plus size={13} />
                <span>{t('inspector.addProperty')}</span>
              </button>
            ) : (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newKey}
                  aria-label={t('inspector.propertyKey')}
                  placeholder={t('inspector.propertyKey')}
                  onChange={(e) => setNewKey(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomProperty();
                    } else if (e.key === 'Escape') {
                      setAddingOpen(false);
                      setNewKey('');
                    }
                  }}
                  className="w-44 rounded-md border bg-transparent px-2 py-1 text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={addCustomProperty}
                  className="rounded-md border px-2 py-1 text-xs transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {t('inspector.add')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingOpen(false);
                    setNewKey('');
                  }}
                  className="rounded-md p-1 transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                  aria-label={t('common.cancel')}
                >
                  <X size={13} />
                </button>
                {missingStandard.length > 0 && (
                  <div className="flex w-full flex-wrap gap-1 pt-1">
                    {missingStandard.map((key) => {
                      const label = labelForStandard(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-label={t('inspector.addNamed', { key: label })}
                          onClick={() => {
                            onSetProperty(key, defaultPropertyValue(key));
                            setAddingOpen(false);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <Plus size={10} /> {label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {entries.length === 0 ? (
        <p className="px-1 text-xs" style={{ color: 'var(--text-muted)' }}>
          {t('inspector.noProperties')}
        </p>
      ) : (
        <div
          className="divide-y divide-[var(--border-subtle)] rounded-lg border"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {entries.map(([key, value]) => (
            <div key={key} className="px-2.5 py-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span
                  className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <PropertyTypeIcon propertyKey={key} value={value} />
                  <span className="truncate">{key}</span>
                </span>
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={t('inspector.removeProperty', { key })}
                    onClick={() => onSetProperty(key, undefined)}
                    className="rounded p-0.5 opacity-60 transition-opacity hover:opacity-100"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
              <div>
                <PropertyValueEditor
                  propertyKey={key}
                  value={value}
                  readOnly={readOnly}
                  onChange={(next) => onSetProperty(key, next)}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {!readOnly && (
        <div className="space-y-1.5">
          {missingStandard.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {missingStandard.map((key) => {
                const label = labelForStandard(key);
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={t('inspector.addNamed', { key: label })}
                    onClick={() => onSetProperty(key, defaultPropertyValue(key))}
                    className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Plus size={10} /> {label}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={newKey}
              aria-label={t('inspector.propertyKey')}
              placeholder={t('inspector.propertyKey')}
              onChange={(e) => setNewKey(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomProperty();
                }
              }}
              className="min-w-0 flex-1 rounded-md border bg-transparent px-2 py-1 text-[11px] outline-none focus:border-[var(--accent)]"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              onClick={addCustomProperty}
              className="rounded-md border px-2 py-1 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {t('inspector.add')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
