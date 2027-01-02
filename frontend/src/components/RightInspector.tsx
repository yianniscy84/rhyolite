import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Hash,
  Link2,
  ListTree,
  SlidersHorizontal,
  Unlink,
} from 'lucide-react';
import type { NoteDetail } from '../types';
import { parseFrontmatter } from '../utils/frontmatter';
import { extractOutlineSections } from '../utils/outline';
import { PropertiesEditor } from './PropertiesEditor';

type InspectorTab = 'links' | 'outline' | 'info';

interface RightInspectorProps {
  note: NoteDetail | null;
  draft: string;
  readOnly?: boolean;
  outlineReorderEnabled?: boolean;
  onSelectNote: (path: string, line?: number) => void;
  onOpenWikilink: (target: string, resolvedPath?: string) => void;
  onSelectTag: (tag: string) => void;
  onLinkMention?: (sourcePath: string, title: string) => void;
  onJumpToHeading?: (headingText: string) => void;
  onReorderOutline?: (fromIndex: number, toIndex: number) => void;
  onSetProperty?: (key: string, value: unknown) => void;
}

export function RightInspector({
  note,
  draft,
  readOnly = false,
  outlineReorderEnabled = false,
  onSelectNote,
  onOpenWikilink,
  onSelectTag,
  onLinkMention,
  onJumpToHeading,
  onReorderOutline,
  onSetProperty,
}: RightInspectorProps) {
  const [tab, setTab] = useState<InspectorTab>('links');
  const [backlinksOpen, setBacklinksOpen] = useState(true);
  const [unlinkedOpen, setUnlinkedOpen] = useState(true);
  const [outgoingOpen, setOutgoingOpen] = useState(true);
  const [expandedBacklinks, setExpandedBacklinks] = useState<Record<string, boolean>>({});
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const outline = useMemo(() => extractOutlineSections(draft), [draft]);
  const draftFrontmatter = useMemo(() => parseFrontmatter(draft).data, [draft]);
  const canReorder = outlineReorderEnabled && !readOnly && Boolean(onReorderOutline);

  if (!note) {
    return (
      <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        Select a note to inspect links, outline, and properties.
      </div>
    );
  }

  const fmEntries = Object.entries(draftFrontmatter);
  const oldFmTags = new Set(
    Array.isArray(note.frontmatter?.tags)
      ? note.frontmatter.tags.map((t) => String(t).toLowerCase())
      : typeof note.frontmatter?.tags === 'string'
        ? note.frontmatter.tags.split(/[,\s]+/).filter(Boolean).map((t) => t.toLowerCase())
        : [],
  );
  const newFmTags = (Array.isArray(draftFrontmatter.tags)
    ? draftFrontmatter.tags
    : typeof draftFrontmatter.tags === 'string'
      ? draftFrontmatter.tags.split(/[,\s]+/)
      : []
  )
    .map((t) => String(t).replace(/^#/, '').trim())
    .filter(Boolean);
  const inlineTags = note.tags.filter((t) => !oldFmTags.has(t.toLowerCase()));
  const displayTags: string[] = [];
  const seenDisplayTags = new Set<string>();
  for (const tag of [...newFmTags, ...inlineTags]) {
    const lower = tag.toLowerCase();
    if (!seenDisplayTags.has(lower)) {
      seenDisplayTags.add(lower);
      displayTags.push(tag);
    }
  }
  const unlinked = note.unlinked_mentions ?? [];
  const linksCount = note.backlinks.length + unlinked.length + note.outgoing.length;
  const infoCount = fmEntries.length + displayTags.length;

  const tabs: Array<{ id: InspectorTab; label: string; count: number; Icon: typeof Link2 }> = [
    { id: 'links', label: 'Links', count: linksCount, Icon: Link2 },
    { id: 'outline', label: 'Outline', count: outline.length, Icon: ListTree },
    { id: 'info', label: 'Info', count: infoCount, Icon: SlidersHorizontal },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden text-xs">
      {/* Segmented tab bar (matches left sidebar) */}
      <div
        className="shrink-0 border-b px-2.5 py-2"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div
          className="grid grid-cols-3 gap-0.5 rounded-lg border p-0.5 text-[11px]"
          style={{
            background: 'var(--bg-base)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {tabs.map(({ id, label, count, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className="flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 font-medium transition-all"
                style={{
                  background: active ? 'var(--bg-sidebar)' : undefined,
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  boxShadow: active ? '0 1px 2px rgba(0, 0, 0, 0.08)' : undefined,
                }}
              >
                <Icon size={13} />
                <span className="flex items-center gap-1">
                  {label}
                  {count > 0 && <span className="text-[10px] opacity-60">{count}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active tab content */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-3.5">
        {tab === 'links' && (
          <>
            {/* Backlinks */}
            <section>
              <button
                type="button"
                onClick={() => setBacklinksOpen((v) => !v)}
                className="mb-2 flex w-full items-center justify-between rounded-md py-0.5 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:text-[var(--text-primary)]"
                style={{ color: 'var(--text-muted)' }}
                aria-expanded={backlinksOpen}
              >
                <span className="flex items-center gap-1.5">
                  {backlinksOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  <ArrowDownLeft size={12} /> Backlinks
                </span>
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px]"
                  style={{ background: 'var(--bg-elevated)' }}
                >
                  {note.backlinks.length}
                </span>
              </button>
              {backlinksOpen &&
                (note.backlinks.length === 0 ? (
                  <p className="px-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                    No notes link here yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {note.backlinks.map((bl) => {
                      const hasExtraContext = Boolean(bl.context && bl.context !== bl.snippet);
                      const isExpanded = Boolean(expandedBacklinks[bl.source]);
                      return (
                        <div
                          key={bl.source}
                          className="w-full rounded-lg border p-2.5 text-left transition-colors hover:border-[var(--accent)]"
                          style={{
                            background: 'var(--bg-elevated)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectNote(bl.source, bl.line)}
                              className="min-w-0 flex-1 truncate text-left font-medium hover:underline"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {bl.title}
                              {bl.line ? (
                                <span
                                  className="ml-1.5 text-[10px] font-normal"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  :{bl.line}
                                </span>
                              ) : null}
                            </button>
                            {hasExtraContext && (
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                aria-label={isExpanded ? 'Collapse context' : 'Expand context'}
                                onClick={() =>
                                  setExpandedBacklinks((prev) => ({
                                    ...prev,
                                    [bl.source]: !prev[bl.source],
                                  }))
                                }
                                className="shrink-0 rounded p-0.5 hover:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                              </button>
                            )}
                          </div>
                          {(bl.snippet || bl.context) && (
                            <button
                              type="button"
                              onClick={() => onSelectNote(bl.source, bl.line)}
                              className={`mt-1 block w-full text-left text-[11px] leading-relaxed ${
                                isExpanded ? 'whitespace-pre-line' : 'line-clamp-2'
                              }`}
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {isExpanded && bl.context ? bl.context : bl.snippet}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
            </section>

            {/* Unlinked Mentions */}
            {unlinked.length > 0 && (
              <section>
                <button
                  type="button"
                  onClick={() => setUnlinkedOpen((v) => !v)}
                  className="mb-2 flex w-full items-center justify-between rounded-md py-0.5 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:text-[var(--text-primary)]"
                  style={{ color: 'var(--text-muted)' }}
                  aria-expanded={unlinkedOpen}
                >
                  <span className="flex items-center gap-1.5">
                    {unlinkedOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    <Unlink size={12} /> Unlinked Mentions
                  </span>
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px]"
                    style={{ background: 'var(--bg-elevated)' }}
                  >
                    {unlinked.length}
                  </span>
                </button>
                {unlinkedOpen && (
                  <div className="space-y-1.5">
                    {unlinked.map((m) => (
                      <div
                        key={m.source}
                        className="rounded-lg border p-2.5"
                        style={{
                          background: 'var(--bg-elevated)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectNote(m.source)}
                            className="min-w-0 flex-1 truncate text-left font-medium hover:underline"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {m.title}
                          </button>
                          {!readOnly && onLinkMention && (
                            <button
                              type="button"
                              onClick={() => onLinkMention(m.source, note.title)}
                              title={`Wrap "${note.title}" in [[...]]`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-85"
                              style={{
                                background: 'var(--accent-surface)',
                                color: 'var(--accent-fg)',
                              }}
                            >
                              <Link2 size={10} /> Link
                            </button>
                          )}
                        </div>
                        {m.snippet && (
                          <div
                            className="mt-1 line-clamp-2 text-[11px] leading-relaxed"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {m.snippet}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Outgoing Links */}
            <section>
              <button
                type="button"
                onClick={() => setOutgoingOpen((v) => !v)}
                className="mb-2 flex w-full items-center justify-between rounded-md py-0.5 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:text-[var(--text-primary)]"
                style={{ color: 'var(--text-muted)' }}
                aria-expanded={outgoingOpen}
              >
                <span className="flex items-center gap-1.5">
                  {outgoingOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  <ArrowUpRight size={12} /> Outgoing Links
                </span>
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px]"
                  style={{ background: 'var(--bg-elevated)' }}
                >
                  {note.outgoing.length}
                </span>
              </button>
              {outgoingOpen &&
                (note.outgoing.length === 0 ? (
                  <p className="px-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                    No outgoing wikilinks.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {note.outgoing.map((out) => (
                      <button
                        key={out.target}
                        type="button"
                        onClick={() => onOpenWikilink(out.target, out.path ?? undefined)}
                        className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span
                          className="truncate"
                          style={{
                            color: out.exists ? 'var(--text-primary)' : 'var(--text-muted)',
                          }}
                        >
                          {out.target}
                        </span>
                        {!out.exists && (
                          <span
                            className="ml-2 shrink-0 rounded px-1 py-0.5 text-[10px]"
                            style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                          >
                            create
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                ))}
            </section>
          </>
        )}

        {tab === 'outline' && (
          <section>
            {outline.length === 0 ? (
              <p className="px-1 py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No H1 to H3 headings in this note.
              </p>
            ) : (
              <div className="space-y-0.5">
                {outline.map((item, idx) => {
                  const isDropTarget = canReorder && dropIndex === idx && dragIndex !== idx;
                  const isDragging = dragIndex === idx;
                  return (
                    <button
                      key={`${item.text}-${item.startLine}`}
                      type="button"
                      draggable={canReorder}
                      onDragStart={(e) => {
                        if (!canReorder) return;
                        setDragIndex(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                      }}
                      onDragOver={(e) => {
                        if (!canReorder || dragIndex === null) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dropIndex !== idx) setDropIndex(idx);
                      }}
                      onDragLeave={() => {
                        if (dropIndex === idx) setDropIndex(null);
                      }}
                      onDrop={(e) => {
                        if (!canReorder) return;
                        e.preventDefault();
                        const from =
                          dragIndex ?? Number(e.dataTransfer.getData('text/plain'));
                        setDragIndex(null);
                        setDropIndex(null);
                        if (!Number.isNaN(from) && from !== idx) {
                          onReorderOutline?.(from, idx);
                        }
                      }}
                      onDragEnd={() => {
                        setDragIndex(null);
                        setDropIndex(null);
                      }}
                      onClick={() => onJumpToHeading?.(item.text)}
                      className={`group flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)] ${
                        isDragging ? 'opacity-50' : ''
                      }`}
                      style={{
                        paddingLeft: 8 + (item.level - 1) * 14,
                        color: item.level === 1 ? 'var(--text-primary)' : 'var(--text-secondary)',
                        fontWeight: item.level === 1 ? 600 : item.level === 2 ? 500 : 400,
                        boxShadow: isDropTarget
                          ? dragIndex !== null && dragIndex < idx
                            ? 'inset 0 -2px 0 var(--accent)'
                            : 'inset 0 2px 0 var(--accent)'
                          : undefined,
                      }}
                    >
                      {canReorder && (
                        <GripVertical
                          size={12}
                          className="shrink-0 opacity-40 group-hover:opacity-80"
                          aria-hidden="true"
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate">{item.text}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === 'info' && (
          <>
            {/* Tags */}
            <section>
              <div
                className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                <Hash size={12} /> Tags
              </div>
              {displayTags.length === 0 ? (
                <p className="px-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  No tags in this note.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {displayTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onSelectTag(tag)}
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
                      style={{ background: 'var(--accent-surface)', color: 'var(--accent-fg)' }}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Properties */}
            <section>
              <div
                className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                <SlidersHorizontal size={12} /> Properties
              </div>
              <PropertiesEditor
                key={note.path}
                frontmatter={draftFrontmatter}
                readOnly={readOnly || !onSetProperty}
                onSetProperty={onSetProperty ?? (() => undefined)}
              />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
