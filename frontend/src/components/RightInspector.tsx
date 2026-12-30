import { ArrowDownLeft, ArrowUpRight, Hash, SlidersHorizontal } from 'lucide-react';
import type { NoteDetail } from '../types';

interface RightInspectorProps {
  note: NoteDetail | null;
  onSelectNote: (path: string) => void;
  onOpenWikilink: (target: string, resolvedPath?: string) => void;
  onSelectTag: (tag: string) => void;
}

export function RightInspector({
  note,
  onSelectNote,
  onOpenWikilink,
  onSelectTag,
}: RightInspectorProps) {
  if (!note) {
    return (
      <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        Select a note to inspect backlinks, outgoing links, and properties.
      </div>
    );
  }

  const fmEntries = Object.entries(note.frontmatter ?? {});

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-3 text-xs">
      {/* Backlinks */}
      <section>
        <div
          className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          <span className="flex items-center gap-1.5">
            <ArrowDownLeft size={12} /> Backlinks
          </span>
          <span
            className="rounded-full px-1.5 py-0.5 text-[10px]"
            style={{ background: 'var(--bg-elevated)' }}
          >
            {note.backlinks.length}
          </span>
        </div>
        {note.backlinks.length === 0 ? (
          <p className="px-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            No notes link here yet.
          </p>
        ) : (
          <div className="space-y-1.5">
            {note.backlinks.map((bl) => (
              <button
                key={bl.source}
                type="button"
                onClick={() => onSelectNote(bl.source)}
                className="w-full rounded-md border p-2 text-left transition-colors hover:border-[var(--accent)]"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {bl.title}
                </div>
                {bl.snippet && (
                  <div
                    className="mt-1 line-clamp-2 text-[11px] leading-relaxed"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {bl.snippet}
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Outgoing Links */}
      <section>
        <div
          className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          <span className="flex items-center gap-1.5">
            <ArrowUpRight size={12} /> Outgoing Links
          </span>
          <span
            className="rounded-full px-1.5 py-0.5 text-[10px]"
            style={{ background: 'var(--bg-elevated)' }}
          >
            {note.outgoing.length}
          </span>
        </div>
        {note.outgoing.length === 0 ? (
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
        )}
      </section>

      {/* Tags */}
      {note.tags.length > 0 && (
        <section>
          <div
            className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            <Hash size={12} /> Tags
          </div>
          <div className="flex flex-wrap gap-1.5">
            {note.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onSelectTag(tag)}
                className="rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                #{tag}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Properties */}
      {fmEntries.length > 0 && (
        <section>
          <div
            className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            <SlidersHorizontal size={12} /> Properties
          </div>
          <div
            className="divide-y rounded-md border"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {fmEntries.map(([k, v]) => (
              <div key={k} className="flex items-start gap-2 px-2.5 py-1.5">
                <span className="w-24 shrink-0 truncate" style={{ color: 'var(--text-muted)' }}>
                  {k}
                </span>
                <span
                  className="min-w-0 flex-1 break-words"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {Array.isArray(v)
                    ? v.map(String).join(', ')
                    : typeof v === 'object' && v !== null
                      ? JSON.stringify(v)
                      : String(v ?? '')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
