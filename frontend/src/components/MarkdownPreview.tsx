import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react';
import type { NoteSummary } from '../types';
import { renderMarkdown } from '../utils/markdown';
import type { DiagramLightboxData } from './DiagramLightbox';

const MERMAID_TITLES: Array<[RegExp, string]> = [
  [/^\s*(flowchart|graph)\b/i, 'Flowchart'],
  [/^\s*sequenceDiagram\b/i, 'Sequence diagram'],
  [/^\s*classDiagram\b/i, 'Class diagram'],
  [/^\s*stateDiagram(-v2)?\b/i, 'State diagram'],
  [/^\s*erDiagram\b/i, 'ER diagram'],
  [/^\s*gantt\b/i, 'Gantt chart'],
  [/^\s*pie\b/i, 'Pie chart'],
  [/^\s*mindmap\b/i, 'Mindmap'],
  [/^\s*gitGraph\b/i, 'Git graph'],
  [/^\s*journey\b/i, 'User journey'],
  [/^\s*timeline\b/i, 'Timeline'],
  [/^\s*xychart(-beta)?\b/i, 'XY chart'],
];

function inferDiagramTitle(source: string): string {
  const firstLine = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('%%'));
  if (!firstLine) return 'Mermaid diagram';
  for (const [pattern, label] of MERMAID_TITLES) {
    if (pattern.test(firstLine)) return label;
  }
  return 'Mermaid diagram';
}

interface MarkdownPreviewProps {
  content: string;
  frontmatter: Record<string, unknown>;
  notes: NoteSummary[];
  notePath?: string;
  theme?: 'dark' | 'light';
  readOnly?: boolean;
  onOpenWikilink: (target: string, resolvedPath?: string, heading?: string) => void;
  onSelectTag: (tag: string) => void;
  onToggleTask: (taskIndex: number) => void;
  onOpenImage?: (src: string, alt: string) => void;
  onOpenDiagram?: (diagram: DiagramLightboxData) => void;
  onSortTable?: (tableIndex: number, colIndex: number) => void;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onScrollRatio?: (ratio: number) => void;
}

function renderPropertyValue(value: unknown, onSelectTag: (tag: string) => void) {
  if (typeof value === 'string' && /^https?:\/\//i.test(value.trim())) {
    return (
      <a
        href={value.trim()}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all hover:underline"
        style={{ color: 'var(--accent)' }}
      >
        {value.trim()}
      </a>
    );
  }
  if (Array.isArray(value)) {
    return (
      <div className="flex flex-wrap gap-1">
        {value.map((item, i) => (
          <span
            key={i}
            className="rounded-md px-1.5 py-0.5 text-[11px]"
            style={{ background: 'var(--accent-surface)', color: 'var(--accent-fg)' }}
          >
            {String(item)}
          </span>
        ))}
      </div>
    );
  }
  if (typeof value === 'boolean') {
    return (
      <span
        className="rounded-md px-1.5 py-0.5 text-[11px] font-medium"
        style={{
          background: value ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-elevated)',
          color: value ? 'var(--success)' : 'var(--text-muted)',
        }}
      >
        {String(value)}
      </span>
    );
  }
  void onSelectTag;
  if (value && typeof value === 'object') return JSON.stringify(value);
  return <span className="break-words">{String(value ?? '')}</span>;
}

const MAX_MERMAID_CACHE = 64;
const mermaidSvgCache = new Map<string, string>();

function getCachedMermaidSvg(key: string): string | undefined {
  const hit = mermaidSvgCache.get(key);
  if (hit !== undefined) {
    mermaidSvgCache.delete(key);
    mermaidSvgCache.set(key, hit);
  }
  return hit;
}

function setCachedMermaidSvg(key: string, svg: string): void {
  if (mermaidSvgCache.has(key)) mermaidSvgCache.delete(key);
  mermaidSvgCache.set(key, svg);
  if (mermaidSvgCache.size > MAX_MERMAID_CACHE) {
    const oldest = mermaidSvgCache.keys().next().value;
    if (oldest !== undefined) mermaidSvgCache.delete(oldest);
  }
}

export function MarkdownPreview({
  content,
  frontmatter,
  notes,
  notePath,
  theme = 'dark',
  readOnly = false,
  onOpenWikilink,
  onSelectTag,
  onToggleTask,
  onOpenImage,
  onOpenDiagram,
  onSortTable,
  scrollContainerRef,
  onScrollRatio,
}: MarkdownPreviewProps) {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const diagramMapRef = useRef<Map<string, DiagramLightboxData>>(new Map());
  const [propsOpen, setPropsOpen] = useState(false);
  const deferredContent = useDeferredValue(content);
  const noteFolder = notePath?.includes('/')
    ? notePath.slice(0, notePath.lastIndexOf('/'))
    : '';
  const html = useMemo(() => {
    try {
      return renderMarkdown(deferredContent, notes, noteFolder);
    } catch {
      const escaped = deferredContent
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return `<pre>${escaped}</pre>`;
    }
  }, [deferredContent, notes, noteFolder]);
  const fmEntries = Object.entries(frontmatter ?? {});

  // Lazy-load Mermaid and KaTeX only when the note contains diagrams or math
  useEffect(() => {
    const root = bodyRef.current;
    if (!root) return;
    let cancelled = false;
    diagramMapRef.current.clear();

    const mermaidBlocks = Array.from(
      root.querySelectorAll('pre > code.language-mermaid'),
    ) as HTMLElement[];

    if (mermaidBlocks.length > 0) {
      import('mermaid')
        .then(async ({ default: mermaid }) => {
          if (cancelled) return;
          mermaid.initialize({
            startOnLoad: false,
            theme: theme === 'dark' ? 'dark' : 'default',
            securityLevel: 'strict',
          });
          for (let i = 0; i < mermaidBlocks.length; i += 1) {
            if (cancelled) return;
            const codeEl = mermaidBlocks[i];
            const pre = codeEl.parentElement;
            if (!pre) continue;
            const source = codeEl.textContent ?? '';
            const cacheKey = `${theme}::${source}`;
            try {
              const id = `rhyolite-mermaid-${Date.now()}-${i}`;
              let sanitizedSvg = getCachedMermaidSvg(cacheKey);
              if (!sanitizedSvg) {
                const { svg } = await mermaid.render(id, source);
                if (cancelled) return;
                sanitizedSvg = DOMPurify.sanitize(svg, {
                  USE_PROFILES: { svg: true, svgFilters: true },
                });
                setCachedMermaidSvg(cacheKey, sanitizedSvg);
              }
              const title = inferDiagramTitle(source);
              diagramMapRef.current.set(id, { svg: sanitizedSvg, title, source });

              const wrapper = document.createElement('div');
              wrapper.className = 'mermaid-diagram my-4 flex justify-center overflow-x-auto rounded-lg border p-3';
              wrapper.style.borderColor = 'var(--border)';
              wrapper.style.background = 'var(--bg-elevated)';
              wrapper.dataset.mermaidId = id;
              wrapper.setAttribute('role', 'button');
              wrapper.setAttribute('tabindex', '0');
              wrapper.setAttribute('aria-label', `Expand ${title}`);
              wrapper.setAttribute('title', 'Click to expand and browse diagram');
              wrapper.innerHTML = sanitizedSvg;

              const expandBtn = document.createElement('button');
              expandBtn.type = 'button';
              expandBtn.className = 'mermaid-expand-btn';
              expandBtn.setAttribute('aria-label', `Expand ${title}`);
              expandBtn.setAttribute('title', 'Expand diagram');
              expandBtn.innerHTML =
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg><span>Expand</span>';
              wrapper.appendChild(expandBtn);

              pre.replaceWith(wrapper);
            } catch (err) {
              console.warn('Mermaid render failed:', err);
              if (!pre.dataset.mermaidError) {
                pre.dataset.mermaidError = '1';
                const errNote = document.createElement('div');
                errNote.className = 'mt-1 text-[11px]';
                errNote.style.color = 'var(--danger)';
                errNote.textContent = 'Mermaid diagram could not be rendered.';
                pre.after(errNote);
              }
            }
          }
        })
        .catch(() => {
          // Ignore lazy-load failure
        });
    }

    const rawText = root.textContent ?? '';
    if (rawText.includes('$')) {
      Promise.all([import('katex'), import('katex/dist/katex.min.css')])
        .then(([{ default: katex }]) => {
          if (cancelled) return;
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          const targets: Text[] = [];
          let current = walker.nextNode();
          while (current) {
            const parent = current.parentElement;
            if (
              parent &&
              !parent.closest('code, pre, script, style, .katex') &&
              current.nodeValue &&
              current.nodeValue.includes('$')
            ) {
              targets.push(current as Text);
            }
            current = walker.nextNode();
          }

          const mathRe = /(\$\$[\s\S]+?\$\$|\$(?!\s)([^$\n]+?)(?<!\s)\$)/g;
          for (const node of targets) {
            const text = node.nodeValue ?? '';
            if (!mathRe.test(text)) continue;
            mathRe.lastIndex = 0;
            const frag = document.createDocumentFragment();
            let lastIdx = 0;
            let match: RegExpExecArray | null;
            while ((match = mathRe.exec(text)) !== null) {
              if (match.index > lastIdx) {
                frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
              }
              const token = match[0];
              const isDisplay = token.startsWith('$$');
              const expr = isDisplay ? token.slice(2, -2).trim() : token.slice(1, -1).trim();
              const span = document.createElement(isDisplay ? 'div' : 'span');
              if (isDisplay) span.className = 'my-3 overflow-x-auto text-center';
              try {
                katex.render(expr, span, {
                  displayMode: isDisplay,
                  throwOnError: false,
                });
              } catch {
                span.textContent = token;
              }
              frag.appendChild(span);
              lastIdx = match.index + token.length;
            }
            if (lastIdx < text.length) {
              frag.appendChild(document.createTextNode(text.slice(lastIdx)));
            }
            node.replaceWith(frag);
          }
        })
        .catch(() => {
          // Ignore lazy-load failure
        });
    }

    return () => {
      cancelled = true;
    };
  }, [html, theme]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;

    const calloutToggle = target.closest('.callout-toggle') as HTMLButtonElement | null;
    if (calloutToggle) {
      e.preventDefault();
      const callout = calloutToggle.closest('.callout-collapsible') as HTMLElement | null;
      if (callout) {
        const nextCollapsed = callout.getAttribute('data-callout-collapsed') !== 'true';
        callout.setAttribute('data-callout-collapsed', nextCollapsed ? 'true' : 'false');
        calloutToggle.setAttribute('aria-expanded', nextCollapsed ? 'false' : 'true');
      }
      return;
    }

    const footnoteLink = target.closest(
      'a[data-footnote-ref], a[data-footnote-backref]',
    ) as HTMLAnchorElement | null;
    if (footnoteLink) {
      const targetId = footnoteLink.dataset.footnoteRef || footnoteLink.dataset.footnoteBackref;
      if (targetId && bodyRef.current) {
        e.preventDefault();
        const escaped =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(targetId)
            : targetId.replace(/["\\]/g, '\\$&');
        const dest = bodyRef.current.querySelector(`#${escaped}`) as HTMLElement | null;
        dest?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }

    const th = target.closest('th[data-col-index]') as HTMLElement | null;
    const tableEl = th?.closest('table[data-table-index]') as HTMLElement | null;
    if (th && tableEl && onSortTable && !readOnly) {
      const tableIndex = Number(tableEl.dataset.tableIndex);
      const colIndex = Number(th.dataset.colIndex);
      if (!Number.isNaN(tableIndex) && !Number.isNaN(colIndex)) {
        e.preventDefault();
        onSortTable(tableIndex, colIndex);
        return;
      }
    }

    const checkbox = target.closest(
      'input[type="checkbox"][data-task-index]',
    ) as HTMLInputElement | null;
    if (checkbox) {
      if (readOnly) {
        e.preventDefault();
        return;
      }
      const idx = Number(checkbox.dataset.taskIndex);
      if (!Number.isNaN(idx)) {
        onToggleTask(idx);
      }
      return;
    }

    const tagBtn = target.closest('[data-tag]') as HTMLElement | null;
    if (tagBtn?.dataset.tag) {
      e.preventDefault();
      onSelectTag(tagBtn.dataset.tag);
      return;
    }

    const link = target.closest('a[data-wikilink]') as HTMLAnchorElement | null;
    if (link?.dataset.wikilink !== undefined) {
      e.preventDefault();
      onOpenWikilink(
        link.dataset.wikilink,
        link.dataset.resolved || undefined,
        link.dataset.heading || undefined,
      );
      return;
    }

    const anchorLink = target.closest('a[href^="#"]') as HTMLAnchorElement | null;
    if (anchorLink && bodyRef.current) {
      const rawHash = anchorLink.getAttribute('href')?.slice(1) ?? '';
      if (rawHash) {
        e.preventDefault();
        const decoded = decodeURIComponent(rawHash).trim().toLowerCase();
        const slug = (s: string) =>
          s
            .trim()
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s-]/gu, '')
            .replace(/\s+/g, '-');
        const headings = Array.from(bodyRef.current.querySelectorAll('h1, h2, h3, h4, h5, h6'));
        const match = headings.find((h) => {
          const text = (h.textContent ?? '').trim().toLowerCase();
          return h.id.toLowerCase() === decoded || text === decoded || slug(text) === decoded;
        });
        match?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }

    const diagramEl = target.closest('[data-mermaid-id]') as HTMLElement | null;
    if (diagramEl?.dataset.mermaidId && onOpenDiagram) {
      const data = diagramMapRef.current.get(diagramEl.dataset.mermaidId);
      if (data) {
        e.preventDefault();
        onOpenDiagram(data);
        return;
      }
    }

    const img = target.closest('img') as HTMLImageElement | null;
    if (img && img.src && onOpenImage) {
      e.preventDefault();
      onOpenImage(img.currentSrc || img.src, img.alt || img.dataset.attachment || 'Image');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target as HTMLElement;
    const diagramEl = target.closest('[data-mermaid-id]') as HTMLElement | null;
    if (!diagramEl?.dataset.mermaidId || !onOpenDiagram) return;
    const data = diagramMapRef.current.get(diagramEl.dataset.mermaidId);
    if (data) {
      e.preventDefault();
      onOpenDiagram(data);
    }
  };

  return (
    <div
      ref={scrollContainerRef}
      className="h-full overflow-y-auto"
      onScroll={(e) => {
        if (!onScrollRatio) return;
        const el = e.currentTarget;
        const max = el.scrollHeight - el.clientHeight;
        if (max <= 0) return;
        onScrollRatio(el.scrollTop / max);
      }}
    >
      <div className="markdown-preview" onClick={handleClick} onKeyDown={handleKeyDown}>
        {fmEntries.length > 0 && (
          <div className="mb-5">
            <button
              type="button"
              onClick={() => setPropsOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
              aria-expanded={propsOpen}
            >
              {propsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <SlidersHorizontal size={11} />
              <span>
                {fmEntries.length} propert{fmEntries.length === 1 ? 'y' : 'ies'}
              </span>
            </button>

            {propsOpen && (
              <div
                className="mt-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[10px] border text-xs"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: 'var(--border)',
                }}
              >
                {fmEntries.map(([key, value]) => (
                  <div key={key} className="grid grid-cols-[140px_1fr] items-start gap-3 px-3.5 py-2">
                    <span className="truncate font-medium" style={{ color: 'var(--text-muted)' }}>
                      {key}
                    </span>
                    <div className="min-w-0" style={{ color: 'var(--text-primary)' }}>
                      {key.toLowerCase() === 'tags' && Array.isArray(value) ? (
                        <div className="flex flex-wrap gap-1.5">
                          {value.map((tag, idx) => {
                            const t = String(tag).replace(/^#/, '');
                            return (
                              <button
                                key={`${t}-${idx}`}
                                type="button"
                                onClick={() => onSelectTag(t)}
                                className="rounded-full px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
                                style={{
                                  background: 'var(--accent-surface)',
                                  color: 'var(--accent-fg)',
                                }}
                              >
                                #{t}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        renderPropertyValue(value, onSelectTag)
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {/* eslint-disable-next-line react/no-danger */}
        <div ref={bodyRef} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
