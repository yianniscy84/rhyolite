import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2, X } from 'lucide-react';

interface PropertiesEditorProps {
  frontmatter: Record<string, unknown>;
  readOnly?: boolean;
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
  return lower === 'date' || lower.endsWith('date') || lower === 'due' || lower === 'deadline';
}

function isDateValue(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(value.trim());
}

function defaultPropertyValue(key: string): unknown {
  const lower = baseKey(key);
  if (lower === 'tags' || lower === 'aliases') return [];
  if (lower === 'status') return 'draft';
  if (isDateKey(lower)) return new Date().toISOString().slice(0, 10);
  return '';
}

function PropertyListEditor({
  name,
  items,
  readOnly,
  onChange,
}: {
  name: string;
  items: string[];
  readOnly: boolean;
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
  onChange,
}: {
  propertyKey: string;
  value: unknown;
  readOnly: boolean;
  onChange: (value: unknown) => void;
}) {
  const { t } = useTranslation();
  const lower = baseKey(propertyKey);
  const label = t('inspector.valueForKey', { key: propertyKey });

  if (lower === 'tags' || lower === 'aliases' || Array.isArray(value)) {
    return (
      <PropertyListEditor
        name={propertyKey}
        items={normalizeList(value)}
        readOnly={readOnly}
        onChange={onChange}
      />
    );
  }

  if (typeof value === 'boolean') {
    return (
      <input
        type="checkbox"
        aria-label={label}
        checked={value}
        disabled={readOnly}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[var(--accent)]"
      />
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
        className="w-full rounded-md border bg-transparent px-2 py-1 text-[11px] outline-none focus:border-[var(--accent)]"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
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
        className="w-full rounded-md border bg-transparent px-2 py-1 text-[11px] outline-none focus:border-[var(--accent)]"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
          background: 'var(--bg-elevated)',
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
  return (
    <input
      type="text"
      aria-label={label}
      value={textValue}
      disabled={readOnly}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-md border bg-transparent px-2 py-1 text-[11px] outline-none focus:border-[var(--accent)]"
      style={{
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-primary)',
      }}
    />
  );
}

export function PropertiesEditor({
  frontmatter,
  readOnly = false,
  onSetProperty,
}: PropertiesEditorProps) {
  const { t } = useTranslation();
  const [newKey, setNewKey] = useState('');
  const entries = Object.entries(frontmatter);
  const keysLower = new Set(entries.map(([key]) => key.toLowerCase()));
  const missingStandard = STANDARD_KEYS.filter((key) => !keysLower.has(key));

  const addCustomProperty = () => {
    const trimmed = newKey.trim();
    if (!trimmed || keysLower.has(trimmed.toLowerCase())) return;
    onSetProperty(trimmed, defaultPropertyValue(trimmed));
    setNewKey('');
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
                  className="min-w-0 truncate text-[11px] font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {key}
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
